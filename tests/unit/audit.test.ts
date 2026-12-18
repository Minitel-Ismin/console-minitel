import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
	auditBackendKind,
	checkAuditDbHealth,
	closeAuditDb,
	listAllAuditLogsForExport,
	listAuditForUser,
	listDistinctAuditActions,
	listRecentAudit,
	numeroterParametres,
	queryAuditLogs,
	recordAudit,
	resolveDatabaseUrl
} from '../../src/lib/server/audit';
import type { AuthActor } from '../../src/lib/types';

describe('numeroterParametres', () => {
	it('numérote les « ? » pour PostgreSQL', () => {
		expect(numeroterParametres('a = ? AND (b LIKE ? OR c LIKE ?) LIMIT ?')).toBe(
			'a = $1 AND (b LIKE $2 OR c LIKE $3) LIMIT $4'
		);
		expect(numeroterParametres('SELECT 1')).toBe('SELECT 1');
	});
});

describe('resolveDatabaseUrl', () => {
	it('préfère DATABASE_URL, lit DATABASE_URL_FILE, sinon SQLite', () => {
		const dir = mkdtempSync(join(tmpdir(), 'console-url-'));
		const f = join(dir, 'url');
		writeFileSync(f, 'postgres://u:p@h:5/d\n');
		expect(resolveDatabaseUrl({ DATABASE_URL: 'postgres://x' })).toBe('postgres://x');
		expect(resolveDatabaseUrl({ DATABASE_URL_FILE: f })).toBe('postgres://u:p@h:5/d');
		expect(resolveDatabaseUrl({})).toBeNull();
		writeFileSync(f, '  \n');
		expect(() => resolveDatabaseUrl({ DATABASE_URL_FILE: f })).toThrow(/vide/);
		rmSync(dir, { recursive: true, force: true });
	});
});

const alice: AuthActor = {
	uid: 'u-alice',
	username: 'alice.infra',
	email: 'alice@example.test',
	name: 'Alice',
	role: 'superadmin',
	groups: []
};

// Même scénario sur chaque moteur. PostgreSQL : TEST_DATABASE_URL (base jetable,
// la table audit_logs y est vidée).
const moteurs: Array<{ nom: string; url: string | null }> = [{ nom: 'sqlite', url: null }];
if (process.env.TEST_DATABASE_URL) moteurs.push({ nom: 'postgresql', url: process.env.TEST_DATABASE_URL });

for (const moteur of moteurs) {
	describe(`journal d'audit (${moteur.nom})`, () => {
		let dataDir = '';
		const env = { DATA_DIR: process.env.DATA_DIR, DATABASE_URL: process.env.DATABASE_URL };

		beforeAll(async () => {
			dataDir = mkdtempSync(join(tmpdir(), 'console-audit-'));
			process.env.DATA_DIR = dataDir;
			if (moteur.url) process.env.DATABASE_URL = moteur.url;
			else delete process.env.DATABASE_URL;
			await closeAuditDb();
			if (moteur.url) {
				const pg = (await import('pg')).default;
				const c = new pg.Client({ connectionString: moteur.url });
				await c.connect();
				await c.query('DROP TABLE IF EXISTS audit_logs');
				await c.end();
			}
		});

		afterAll(async () => {
			await closeAuditDb();
			process.env.DATA_DIR = env.DATA_DIR;
			if (env.DATABASE_URL === undefined) delete process.env.DATABASE_URL;
			else process.env.DATABASE_URL = env.DATABASE_URL;
			rmSync(dataDir, { recursive: true, force: true });
		});

		it('écrit, relit, filtre et pagine', async () => {
			expect(auditBackendKind()).toBe(moteur.nom);
			expect(await checkAuditDbHealth()).toBe(true);

			const premier = await recordAudit({
				actor: alice,
				action: 'user.update',
				targetType: 'user',
				targetId: '42',
				targetLabel: 'Bob',
				details: { champ: 'nom' },
				result: 'ok'
			});
			expect(premier.id).toBeGreaterThan(0);
			await recordAudit({
				actor: alice,
				action: 'group.add_user',
				targetType: 'bulk',
				targetId: 'lot',
				targetLabel: 'Ajout en masse',
				details: { users: [42, 43] },
				result: 'denied',
				errorMessage: 'refus'
			});
			for (let i = 0; i < 3; i++) {
				await recordAudit({
					actor: alice,
					action: 'invitation.create',
					targetType: 'invitation',
					targetId: `inv-${i}`,
					targetLabel: `Invitation ${i}`,
					result: 'error'
				});
			}

			const tout = await queryAuditLogs({ pageSize: 2 });
			expect(tout.total).toBe(5);
			expect(tout.totalPages).toBe(3);
			expect(tout.items).toHaveLength(2);

			const refus = await queryAuditLogs({ result: 'denied' });
			expect(refus.total).toBe(1);
			expect(refus.items[0].error_message).toBe('refus');
			expect(refus.items[0].details).toEqual({ users: [42, 43] });

			expect((await queryAuditLogs({ actor: 'ALICE' })).total).toBe(5);
			expect((await queryAuditLogs({ target: 'invitation 1' })).total).toBe(1);
			expect((await queryAuditLogs({ action: 'user.update' })).items[0].id).toBe(premier.id);
			expect((await queryAuditLogs({ from: '2000-01-01', to: '2999-12-31' })).total).toBe(5);
			expect((await queryAuditLogs({ from: '2999-01-01' })).total).toBe(0);

			const pourBob = await listAuditForUser(42);
			expect(pourBob.map((e) => e.action).sort()).toEqual(['group.add_user', 'user.update']);
			expect(await listRecentAudit(2)).toHaveLength(2);
			expect(await listAllAuditLogsForExport({ result: 'error' })).toHaveLength(3);
			expect(await listDistinctAuditActions()).toEqual([
				'group.add_user',
				'invitation.create',
				'user.update'
			]);
		});
	});
}
