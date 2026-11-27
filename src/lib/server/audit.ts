import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { ActorRole, AuditLogEntry, AuthActor, PaginatedResult } from '$lib/types';
import { getConfig } from './config';

export interface AuditWriteInput {
	actor: AuthActor;
	action: string;
	targetType: string;
	targetId: string;
	targetLabel: string;
	details?: Record<string, unknown>;
	result: 'ok' | 'error' | 'denied';
	errorMessage?: string | null;
}

export interface AuditQueryOptions {
	actor?: string;
	action?: string;
	target?: string;
	result?: 'ok' | 'error' | 'denied' | '';
	from?: string;
	to?: string;
	page?: number;
	pageSize?: number;
}

interface RawAuditRow {
	id: number;
	actor_uid: string;
	actor_username: string;
	actor_name: string;
	actor_role: string;
	action: string;
	target_type: string;
	target_id: string;
	target_label: string;
	details_json: string;
	result: string;
	error_message: string | null;
	created_at: string;
}

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS audit_logs (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	actor_uid TEXT NOT NULL,
	actor_username TEXT NOT NULL,
	actor_name TEXT NOT NULL,
	actor_role TEXT NOT NULL,
	action TEXT NOT NULL,
	target_type TEXT NOT NULL,
	target_id TEXT NOT NULL,
	target_label TEXT NOT NULL,
	details_json TEXT NOT NULL DEFAULT '{}',
	result TEXT NOT NULL CHECK(result IN ('ok', 'error', 'denied')),
	error_message TEXT,
	created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_created_at ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit_logs(actor_username);
CREATE INDEX IF NOT EXISTS idx_audit_action ON audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_audit_target ON audit_logs(target_type, target_id);
`;

let dbInstance: DatabaseSync | null = null;
let dbPathCurrent = '';

function mapRow(row: RawAuditRow): AuditLogEntry {
	let details: Record<string, unknown> = {};
	try {
		const parsed = JSON.parse(row.details_json);
		if (parsed && typeof parsed === 'object') {
			details = parsed as Record<string, unknown>;
		}
	} catch {
		details = {};
	}

	return {
		id: Number(row.id),
		actor_uid: row.actor_uid,
		actor_username: row.actor_username,
		actor_name: row.actor_name,
		actor_role: (row.actor_role === 'superadmin' ? 'superadmin' : 'admin') as ActorRole,
		action: row.action,
		target_type: row.target_type,
		target_id: row.target_id,
		target_label: row.target_label,
		details,
		result: (row.result as 'ok' | 'error' | 'denied') || 'ok',
		error_message: row.error_message,
		created_at: row.created_at
	};
}

export function getAuditDb(explicitDataDir?: string): DatabaseSync {
	const dataDir = explicitDataDir ?? getConfig().dataDir;
	const dbPath = join(dataDir, 'console.db');

	if (dbInstance && dbPathCurrent === dbPath) {
		return dbInstance;
	}

	if (dbInstance) {
		try {
			dbInstance.close();
		} catch {
			// ignorer erreur de fermeture précédente
		}
		dbInstance = null;
	}

	mkdirSync(dataDir, { recursive: true });
	const db = new DatabaseSync(dbPath);
	db.exec('PRAGMA journal_mode = WAL;');
	db.exec('PRAGMA synchronous = NORMAL;');
	db.exec('PRAGMA busy_timeout = 5000;');
	db.exec(SCHEMA_SQL);

	dbInstance = db;
	dbPathCurrent = dbPath;
	return db;
}

export function closeAuditDb(): void {
	if (dbInstance) {
		try {
			dbInstance.close();
		} catch {
			// noop
		}
		dbInstance = null;
		dbPathCurrent = '';
	}
}

export function checkAuditDbHealth(): boolean {
	try {
		const db = getAuditDb();
		const row = db.prepare('SELECT 1 AS ok').get() as { ok?: number } | undefined;
		return row?.ok === 1;
	} catch {
		return false;
	}
}

export function recordAudit(input: AuditWriteInput): AuditLogEntry {
	const db = getAuditDb();
	const createdAt = new Date().toISOString();
	const detailsJson = JSON.stringify(input.details ?? {});

	const stmt = db.prepare(`
		INSERT INTO audit_logs (
			actor_uid,
			actor_username,
			actor_name,
			actor_role,
			action,
			target_type,
			target_id,
			target_label,
			details_json,
			result,
			error_message,
			created_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
	`);

	const info = stmt.run(
		input.actor.uid,
		input.actor.username,
		input.actor.name,
		input.actor.role,
		input.action,
		input.targetType,
		input.targetId,
		input.targetLabel,
		detailsJson,
		input.result,
		input.errorMessage ?? null,
		createdAt
	);

	return {
		id: Number(info.lastInsertRowid),
		actor_uid: input.actor.uid,
		actor_username: input.actor.username,
		actor_name: input.actor.name,
		actor_role: input.actor.role,
		action: input.action,
		target_type: input.targetType,
		target_id: input.targetId,
		target_label: input.targetLabel,
		details: input.details ?? {},
		result: input.result,
		error_message: input.errorMessage ?? null,
		created_at: createdAt
	};
}

function buildWhereClause(options: AuditQueryOptions): { whereSql: string; params: Array<string | number> } {
	const clauses: string[] = [];
	const params: Array<string | number> = [];

	if (options.actor?.trim()) {
		const pattern = `%${options.actor.trim().toLowerCase()}%`;
		clauses.push('(LOWER(actor_username) LIKE ? OR LOWER(actor_name) LIKE ?)');
		params.push(pattern, pattern);
	}

	if (options.action?.trim()) {
		clauses.push('action = ?');
		params.push(options.action.trim());
	}

	if (options.target?.trim()) {
		const pattern = `%${options.target.trim().toLowerCase()}%`;
		clauses.push('(LOWER(target_label) LIKE ? OR LOWER(target_id) LIKE ? OR LOWER(details_json) LIKE ?)');
		params.push(pattern, pattern, pattern);
	}

	if (options.result?.trim()) {
		clauses.push('result = ?');
		params.push(options.result.trim());
	}

	if (options.from?.trim()) {
		const fromDate = options.from.trim().length === 10 ? `${options.from.trim()}T00:00:00.000Z` : options.from.trim();
		clauses.push('created_at >= ?');
		params.push(fromDate);
	}

	if (options.to?.trim()) {
		const toDate = options.to.trim().length === 10 ? `${options.to.trim()}T23:59:59.999Z` : options.to.trim();
		clauses.push('created_at <= ?');
		params.push(toDate);
	}

	return {
		whereSql: clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '',
		params
	};
}

export function queryAuditLogs(options: AuditQueryOptions = {}): PaginatedResult<AuditLogEntry> {
	const db = getAuditDb();
	const page = Math.max(1, Math.floor(options.page ?? 1));
	const pageSize = Math.min(200, Math.max(1, Math.floor(options.pageSize ?? 50)));
	const offset = (page - 1) * pageSize;

	const { whereSql, params } = buildWhereClause(options);

	const countRow = db
		.prepare(`SELECT COUNT(*) AS count FROM audit_logs ${whereSql}`)
		.get(...params) as { count?: number } | undefined;
	const total = Number(countRow?.count ?? 0);

	const rows = db
		.prepare(
			`SELECT * FROM audit_logs ${whereSql} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`
		)
		.all(...params, pageSize, offset) as unknown as RawAuditRow[];

	return {
		items: rows.map(mapRow),
		total,
		page,
		pageSize,
		totalPages: Math.max(1, Math.ceil(total / pageSize))
	};
}

export function listAllAuditLogsForExport(options: AuditQueryOptions = {}, maxRows = 10_000): AuditLogEntry[] {
	const db = getAuditDb();
	const { whereSql, params } = buildWhereClause(options);
	const rows = db
		.prepare(`SELECT * FROM audit_logs ${whereSql} ORDER BY created_at DESC, id DESC LIMIT ?`)
		.all(...params, maxRows) as unknown as RawAuditRow[];
	return rows.map(mapRow);
}

export function listAuditForUser(userPk: number, limit = 50): AuditLogEntry[] {
	const db = getAuditDb();
	const pkStr = String(userPk);
	const rows = db
		.prepare(
			`SELECT * FROM audit_logs
			 WHERE (target_type = 'user' AND target_id = ?)
			    OR (target_type = 'bulk' AND details_json LIKE ?)
			 ORDER BY created_at DESC, id DESC
			 LIMIT ?`
		)
		.all(pkStr, `%${pkStr}%`, limit) as unknown as RawAuditRow[];
	return rows.map(mapRow);
}

export function listRecentAudit(limit = 10): AuditLogEntry[] {
	const db = getAuditDb();
	const rows = db
		.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC, id DESC LIMIT ?')
		.all(limit) as unknown as RawAuditRow[];
	return rows.map(mapRow);
}

export function listDistinctAuditActions(): string[] {
	const db = getAuditDb();
	const rows = db
		.prepare('SELECT DISTINCT action FROM audit_logs ORDER BY action ASC')
		.all() as Array<{ action: string }>;
	return rows.map((r) => r.action);
}
