import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import pg from 'pg';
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

/*
 * Deux moteurs pour le même journal :
 * - PostgreSQL quand DATABASE_URL (ou DATABASE_URL_FILE, chemin d'un fichier
 *   qui la contient) est défini : base « console » du PostgreSQL répliqué du
 *   cœur, partagée par les copies de Sakura et d'Odyssée (décision du 18/12/2026) ;
 * - SQLite sinon (DATA_DIR/console.db) : développement et tests.
 * Les requêtes s'écrivent une fois, avec des « ? » que le moteur PostgreSQL
 * numérote ($1, $2…). Les dates restent du texte ISO 8601 (UTC) dans les deux
 * moteurs, pour un tri et des filtres identiques.
 */
const COLONNES = `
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
	created_at TEXT NOT NULL`;

const INDEX_SQL = `
CREATE INDEX IF NOT EXISTS idx_audit_created_at ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit_logs(actor_username);
CREATE INDEX IF NOT EXISTS idx_audit_action ON audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_audit_target ON audit_logs(target_type, target_id);
`;

const SCHEMA_SQLITE = `
CREATE TABLE IF NOT EXISTS audit_logs (
	id INTEGER PRIMARY KEY AUTOINCREMENT,${COLONNES}
);
${INDEX_SQL}`;

const SCHEMA_POSTGRES = `
CREATE TABLE IF NOT EXISTS audit_logs (
	id BIGSERIAL PRIMARY KEY,${COLONNES}
);
${INDEX_SQL}`;

/** Clé du verrou consultatif qui sérialise la création du schéma entre copies. */
const VERROU_SCHEMA = 7_400_217;

type Param = string | number | null;

interface AuditBackend {
	readonly kind: 'sqlite' | 'postgresql';
	all<T>(sql: string, params?: Param[]): Promise<T[]>;
	close(): Promise<void>;
}

/** « ? » → « $1, $2… » (aucune requête du journal n'a de « ? » littéral). */
export function numeroterParametres(sql: string): string {
	let n = 0;
	return sql.replace(/\?/g, () => `$${++n}`);
}

/** URL de la base PostgreSQL, ou null pour SQLite. */
export function resolveDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string | null {
	const direct = env.DATABASE_URL?.trim();
	if (direct) return direct;
	const fichier = env.DATABASE_URL_FILE?.trim();
	if (fichier) {
		const contenu = readFileSync(fichier, 'utf8').trim();
		if (!contenu) throw new Error(`DATABASE_URL_FILE : fichier vide (${fichier}).`);
		return contenu;
	}
	return null;
}

function sqliteBackend(dataDir: string): AuditBackend {
	mkdirSync(dataDir, { recursive: true });
	const db = new DatabaseSync(join(dataDir, 'console.db'));
	db.exec('PRAGMA journal_mode = WAL;');
	db.exec('PRAGMA synchronous = NORMAL;');
	db.exec('PRAGMA busy_timeout = 5000;');
	db.exec(SCHEMA_SQLITE);
	return {
		kind: 'sqlite',
		async all<T>(sql: string, params: Param[] = []) {
			return db.prepare(sql).all(...params) as unknown as T[];
		},
		async close() {
			db.close();
		}
	};
}

function postgresBackend(url: string): AuditBackend {
	const pool = new pg.Pool({
		connectionString: url,
		max: 5,
		connectionTimeoutMillis: 5_000,
		idleTimeoutMillis: 30_000
	});
	// Une connexion perdue (bascule de Patroni) ne doit pas arrêter le processus.
	pool.on('error', () => {});
	let schema: Promise<void> | null = null;
	const assurerSchema = () => {
		schema ??= (async () => {
			const client = await pool.connect();
			try {
				await client.query('BEGIN');
				await client.query('SELECT pg_advisory_xact_lock($1)', [VERROU_SCHEMA]);
				await client.query(SCHEMA_POSTGRES);
				await client.query('COMMIT');
			} catch (e) {
				await client.query('ROLLBACK').catch(() => {});
				throw e;
			} finally {
				client.release();
			}
		})().catch((e) => {
			schema = null;
			throw e;
		});
		return schema;
	};
	return {
		kind: 'postgresql',
		async all<T>(sql: string, params: Param[] = []) {
			await assurerSchema();
			const res = await pool.query(numeroterParametres(sql), params);
			return res.rows as T[];
		},
		async close() {
			await pool.end();
		}
	};
}

let backend: AuditBackend | null = null;
let backendKey = '';

function getBackend(explicitDataDir?: string): AuditBackend {
	const url = resolveDatabaseUrl();
	const dataDir = explicitDataDir ?? getConfig().dataDir;
	const key = url ? `pg:${url}` : `sqlite:${dataDir}`;
	if (backend && backendKey === key) return backend;
	if (backend) {
		void backend.close().catch(() => {});
		backend = null;
	}
	backend = url ? postgresBackend(url) : sqliteBackend(dataDir);
	backendKey = key;
	return backend;
}

/** Moteur en service (pour les journaux de démarrage et les tests). */
export function auditBackendKind(): 'sqlite' | 'postgresql' {
	return getBackend().kind;
}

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

export async function closeAuditDb(): Promise<void> {
	if (backend) {
		const b = backend;
		backend = null;
		backendKey = '';
		await b.close().catch(() => {});
	}
}

export async function checkAuditDbHealth(): Promise<boolean> {
	try {
		const rows = await getBackend().all<{ ok: number | string }>('SELECT 1 AS ok');
		return Number(rows[0]?.ok) === 1;
	} catch {
		return false;
	}
}

export async function recordAudit(input: AuditWriteInput): Promise<AuditLogEntry> {
	const createdAt = new Date().toISOString();
	const detailsJson = JSON.stringify(input.details ?? {});

	const rows = await getBackend().all<{ id: number | string }>(
		`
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
		RETURNING id
	`,
		[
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
		]
	);

	return {
		id: Number(rows[0]?.id),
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

export async function queryAuditLogs(
	options: AuditQueryOptions = {}
): Promise<PaginatedResult<AuditLogEntry>> {
	const db = getBackend();
	const page = Math.max(1, Math.floor(options.page ?? 1));
	const pageSize = Math.min(200, Math.max(1, Math.floor(options.pageSize ?? 50)));
	const offset = (page - 1) * pageSize;

	const { whereSql, params } = buildWhereClause(options);

	const countRows = await db.all<{ count: number | string }>(
		`SELECT COUNT(*) AS count FROM audit_logs ${whereSql}`,
		params
	);
	const total = Number(countRows[0]?.count ?? 0);

	const rows = await db.all<RawAuditRow>(
		`SELECT * FROM audit_logs ${whereSql} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
		[...params, pageSize, offset]
	);

	return {
		items: rows.map(mapRow),
		total,
		page,
		pageSize,
		totalPages: Math.max(1, Math.ceil(total / pageSize))
	};
}

export async function listAllAuditLogsForExport(
	options: AuditQueryOptions = {},
	maxRows = 10_000
): Promise<AuditLogEntry[]> {
	const { whereSql, params } = buildWhereClause(options);
	const rows = await getBackend().all<RawAuditRow>(
		`SELECT * FROM audit_logs ${whereSql} ORDER BY created_at DESC, id DESC LIMIT ?`,
		[...params, maxRows]
	);
	return rows.map(mapRow);
}

export async function listAuditForUser(userPk: number, limit = 50): Promise<AuditLogEntry[]> {
	const pkStr = String(userPk);
	const rows = await getBackend().all<RawAuditRow>(
		`SELECT * FROM audit_logs
		 WHERE (target_type = 'user' AND target_id = ?)
		    OR (target_type = 'bulk' AND details_json LIKE ?)
		 ORDER BY created_at DESC, id DESC
		 LIMIT ?`,
		[pkStr, `%${pkStr}%`, limit]
	);
	return rows.map(mapRow);
}

export async function listRecentAudit(limit = 10): Promise<AuditLogEntry[]> {
	const rows = await getBackend().all<RawAuditRow>(
		'SELECT * FROM audit_logs ORDER BY created_at DESC, id DESC LIMIT ?',
		[limit]
	);
	return rows.map(mapRow);
}

export async function listDistinctAuditActions(): Promise<string[]> {
	const rows = await getBackend().all<{ action: string }>(
		'SELECT DISTINCT action FROM audit_logs ORDER BY action ASC'
	);
	return rows.map((r) => r.action);
}
