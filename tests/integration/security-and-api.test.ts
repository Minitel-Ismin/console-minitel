import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { RequestEvent } from '@sveltejs/kit';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { handle } from '../../src/hooks.server';
import { closeAuditDb, queryAuditLogs } from '../../src/lib/server/audit';
import { getAuthentikClient, resetAuthentikClientForTests } from '../../src/lib/server/authentik';
import { GET as healthGet } from '../../src/routes/health/+server';
import { GET as usersGet } from '../../src/routes/api/users/+server';
import { PATCH as userPatch } from '../../src/routes/api/users/[id]/+server';
import { POST as userRecoveryPost } from '../../src/routes/api/users/[id]/recovery/+server';
import { POST as usersBulkPost } from '../../src/routes/api/users/bulk/+server';
import {
	DELETE as groupMemberDelete,
	POST as groupMemberPost
} from '../../src/routes/api/groups/[id]/members/+server';
import {
	GET as invitationsGet,
	POST as invitationsPost
} from '../../src/routes/api/invitations/+server';
import { DELETE as invitationDelete } from '../../src/routes/api/invitations/[id]/+server';
import { POST as invitationsCleanupPost } from '../../src/routes/api/invitations/cleanup/+server';
import { GET as exportUsersGet } from '../../src/routes/api/export/users/+server';
import { GET as exportAuditGet } from '../../src/routes/api/export/audit/+server';
import {
	startFakeAuthentikServer,
	type FakeAuthentikInstance
} from '../helpers/fake-authentik';

let fakeAuthentik: FakeAuthentikInstance;
let tempDataDir: string;

// Secret posé par Caddy (audit S-7) : chaque requête « légitime » le porte.
const PROXY_SECRET = 'secret-de-test-du-proxy-0123456789abcdef';

const ADMIN_HEADERS = {
	'X-Minitel-Proxy': PROXY_SECRET,
	'X-Authentik-Uid': 'uid-lucas-minitel',
	'X-Authentik-Username': 'lucas.minitel',
	'X-Authentik-Name': 'Lucas Bernard',
	'X-Authentik-Email': 'lucas.bernard@etu.emse.fr',
	'X-Authentik-Groups': 'etudiants|cotisants|MINITEL|BDA'
};

const SUPERADMIN_HEADERS = {
	'X-Minitel-Proxy': PROXY_SECRET,
	'X-Authentik-Uid': 'uid-alice-infra',
	'X-Authentik-Username': 'alice.infra',
	'X-Authentik-Name': 'Alice Mercier',
	'X-Authentik-Email': 'alice.mercier@etu.emse.fr',
	'X-Authentik-Groups': 'etudiants|cotisants|MINITEL|admins-infra'
};

const STUDENT_HEADERS = {
	'X-Minitel-Proxy': PROXY_SECRET,
	'X-Authentik-Uid': 'uid-camille-bda',
	'X-Authentik-Username': 'camille.chateau',
	'X-Authentik-Name': 'Camille Château',
	'X-Authentik-Email': 'camille.chateau@etu.emse.fr',
	'X-Authentik-Groups': 'etudiants|cotisants|BDA'
};

async function invokeThroughHook(
	urlStr: string,
	init: { method?: string; headers?: Record<string, string>; body?: unknown; params?: Record<string, string> },
	handler: (event: RequestEvent) => Promise<Response> | Response
): Promise<Response> {
	const headers = new Headers(init.headers ?? {});
	let bodyStr: string | undefined;
	if (init.body !== undefined) {
		headers.set('content-type', 'application/json');
		bodyStr = JSON.stringify(init.body);
	}
	const url = new URL(urlStr, 'https://console.minitel.minitel.dev');
	// Le navigateur envoie Origin sur toute requête qui modifie (contrôle CSRF du hook).
	if (!headers.has('origin') && (init.method ?? 'GET') !== 'GET') headers.set('origin', url.origin);
	const request = new Request(url.toString(), {
		method: init.method ?? 'GET',
		headers,
		body: bodyStr
	});

	const event = {
		request,
		url,
		params: init.params ?? {},
		locals: { actor: null, authStatus: 'unauthenticated' as const }
	} as unknown as RequestEvent;

	return handle({
		event,
		resolve: async (ev) => handler(ev)
	});
}

describe('Intégration complète contre faux Authentik (pagination, règles §3, audit SQLite)', () => {
	beforeAll(async () => {
		tempDataDir = mkdtempSync(join(tmpdir(), 'console-minitel-test-'));
		// Forcer maxPageSize=3 pour vérifier la pagination Authentik sur toutes les routes !
		fakeAuthentik = await startFakeAuthentikServer({ maxPageSize: 3 });

		process.env.NODE_ENV = 'production';
		process.env.AUTHENTIK_URL = fakeAuthentik.url;
		process.env.AUTHENTIK_PUBLIC_URL = 'https://auth.minitel.dev';
		process.env.AUTHENTIK_TOKEN = fakeAuthentik.token;
		process.env.ADMIN_GROUP = 'MINITEL';
		process.env.SUPERADMIN_GROUP = 'admins-infra';
		process.env.GAMES_ADMIN_GROUP = 'admins-jeux';
		process.env.DATA_DIR = tempDataDir;
		process.env.CACHE_TTL_MS = '60000';
		process.env.ORIGIN = 'https://console.minitel.minitel.dev';
		process.env.PROXY_SECRET = PROXY_SECRET;
		resetAuthentikClientForTests();
	});

	beforeEach(() => {
		fakeAuthentik.state.failRecoveryEmail = false;
	});

	afterAll(async () => {
		await closeAuditDb();
		await fakeAuthentik.close();
		rmSync(tempDataDir, { recursive: true, force: true });
	});

	it('autorise /health sans en-tête Authentik', async () => {
		const res = await invokeThroughHook('/health', {}, (e) => healthGet(e as never));
		expect(res.status).toBe(200);
		const body = await res.json();
		expect(body.status).toBe('ok');
		expect(body.db).toBe('ok');
	});

	it('renvoie 401 sans en-tête X-Authentik-Uid (API et page HTML)', async () => {
		const apiRes = await invokeThroughHook('/api/users', {}, (e) => usersGet(e as never));
		expect(apiRes.status).toBe(401);

		const htmlRes = await invokeThroughHook('/', {}, () => new Response('should not reach'));
		expect(htmlRes.status).toBe(401);
		expect(await htmlRes.text()).toContain('401');
	});

	it('renvoie 403 pour un visiteur authentifié sans groupe MINITEL ni admins-infra', async () => {
		const apiRes = await invokeThroughHook(
			'/api/users',
			{ headers: STUDENT_HEADERS },
			(e) => usersGet(e as never)
		);
		expect(apiRes.status).toBe(403);

		const htmlRes = await invokeThroughHook(
			'/',
			{ headers: STUDENT_HEADERS },
			() => new Response('should not reach')
		);
		expect(htmlRes.status).toBe(403);
		expect(await htmlRes.text()).toContain('403');
	});

	it('pagine automatiquement Authentik et exclut les comptes de service et AnonymousUser', async () => {
		const res = await invokeThroughHook(
			'/api/users?pageSize=50',
			{ headers: ADMIN_HEADERS },
			(e) => usersGet(e as never)
		);
		expect(res.status).toBe(200);
		const body = await res.json();
		// 9 vrais comptes internes dans createSeedData (pk 1..9), excluant pk 99 (service_account) et pk 100 (AnonymousUser)
		expect(body.total).toBe(9);
		expect(body.items.some((u: { username: string }) => u.username === 'console-minitel')).toBe(false);
		expect(body.items.some((u: { username: string }) => u.username === 'AnonymousUser')).toBe(false);
	});

	it('empêche un admin MINITEL de modifier, désactiver ou toucher aux groupes d’un super-admin ou membre d’admins-infra', async () => {
		// 1. Modifier la fiche d'Alice (is_superuser + admins-infra)
		const patchSuper = await invokeThroughHook(
			'/api/users/1',
			{
				method: 'PATCH',
				headers: ADMIN_HEADERS,
				params: { id: '1' },
				body: { name: 'Piratée' }
			},
			(e) => userPatch(e as never)
		);
		expect(patchSuper.status).toBe(403);
		expect(fakeAuthentik.state.users.find((u) => u.pk === 1)?.name).toBe('Alice Mercier');

		// 2. Désactiver Bob (membre d'admins-infra même si is_superuser=false)
		const deactivateInfraMember = await invokeThroughHook(
			'/api/users/8',
			{
				method: 'PATCH',
				headers: ADMIN_HEADERS,
				params: { id: '8' },
				body: { is_active: false }
			},
			(e) => userPatch(e as never)
		);
		expect(deactivateInfraMember.status).toBe(403);
		expect(fakeAuthentik.state.users.find((u) => u.pk === 8)?.is_active).toBe(true);

		// 3. Ajouter/retirer un groupe normal (BDA) sur un membre d'admins-infra
		const addGroupToInfra = await invokeThroughHook(
			'/api/groups/grp-bda/members',
			{
				method: 'POST',
				headers: ADMIN_HEADERS,
				params: { id: 'grp-bda' },
				body: { userPk: 8 }
			},
			(e) => groupMemberPost(e as never)
		);
		expect(addGroupToInfra.status).toBe(403);

		// 4. Réinitialiser le mot de passe d'un super-admin
		const recoverInfra = await invokeThroughHook(
			'/api/users/1/recovery',
			{ method: 'POST', headers: ADMIN_HEADERS, params: { id: '1' } },
			(e) => userRecoveryPost(e as never)
		);
		expect(recoverInfra.status).toBe(403);

		// Vérifier que les tentatives refusées sont journalisées en "denied"
		const deniedLogs = await queryAuditLogs({ result: 'denied' });
		expect(deniedLogs.total).toBeGreaterThanOrEqual(4);
	});

	it('empêche un admin MINITEL de gérer admins-infra, admins-jeux et les groupes internes authentik', async () => {
		const addAdminsJeux = await invokeThroughHook(
			'/api/groups/grp-admins-jeux/members',
			{
				method: 'POST',
				headers: ADMIN_HEADERS,
				params: { id: 'grp-admins-jeux' },
				body: { userPk: 5 }
			},
			(e) => groupMemberPost(e as never)
		);
		expect(addAdminsJeux.status).toBe(403);

		const addAdminsInfra = await invokeThroughHook(
			'/api/groups/grp-admins-infra/members',
			{
				method: 'POST',
				headers: ADMIN_HEADERS,
				params: { id: 'grp-admins-infra' },
				body: { userPk: 5 }
			},
			(e) => groupMemberPost(e as never)
		);
		expect(addAdminsInfra.status).toBe(403);

		const addInternalGroup = await invokeThroughHook(
			'/api/groups/grp-ak-admins/members',
			{
				method: 'POST',
				headers: SUPERADMIN_HEADERS,
				params: { id: 'grp-ak-admins' },
				body: { userPk: 5 }
			},
			(e) => groupMemberPost(e as never)
		);
		expect(addInternalGroup.status).toBe(403);
	});

	it('empêche quiconque de se retirer soi-même de MINITEL ou admins-infra, ou de se désactiver', async () => {
		// Admin MINITEL essaie de se retirer lui-même de MINITEL
		const selfRemoveMinitel = await invokeThroughHook(
			'/api/groups/grp-minitel/members',
			{
				method: 'DELETE',
				headers: ADMIN_HEADERS,
				params: { id: 'grp-minitel' },
				body: { userPk: 2 }
			},
			(e) => groupMemberDelete(e as never)
		);
		expect(selfRemoveMinitel.status).toBe(403);
		expect(fakeAuthentik.state.users.find((u) => u.pk === 2)?.groups).toContain('grp-minitel');

		// Super-admin essaie de se retirer soi-même d'admins-infra
		const selfRemoveInfra = await invokeThroughHook(
			'/api/groups/grp-admins-infra/members',
			{
				method: 'DELETE',
				headers: SUPERADMIN_HEADERS,
				params: { id: 'grp-admins-infra' },
				body: { userPk: 1 }
			},
			(e) => groupMemberDelete(e as never)
		);
		expect(selfRemoveInfra.status).toBe(403);
		expect(fakeAuthentik.state.users.find((u) => u.pk === 1)?.groups).toContain('grp-admins-infra');

		// Super-admin essaie de se désactiver lui-même
		const selfDeactivate = await invokeThroughHook(
			'/api/users/1',
			{
				method: 'PATCH',
				headers: SUPERADMIN_HEADERS,
				params: { id: '1' },
				body: { is_active: false }
			},
			(e) => userPatch(e as never)
		);
		expect(selfDeactivate.status).toBe(403);
		expect(fakeAuthentik.state.users.find((u) => u.pk === 1)?.is_active).toBe(true);
	});

	it('autorise un super-admin à gérer admins-jeux et un autre membre d’admins-infra, avec trace d’audit', async () => {
		const res = await invokeThroughHook(
			'/api/groups/grp-admins-jeux/members',
			{
				method: 'POST',
				headers: SUPERADMIN_HEADERS,
				params: { id: 'grp-admins-jeux' },
				body: { userPk: 5 }
			},
			(e) => groupMemberPost(e as never)
		);
		expect(res.status).toBe(200);
		expect(fakeAuthentik.state.users.find((u) => u.pk === 5)?.groups).toContain('grp-admins-jeux');

		const logs = await queryAuditLogs({ actor: 'alice.infra', action: 'group.add_user', result: 'ok' });
		expect(logs.total).toBeGreaterThanOrEqual(1);
		expect(logs.items[0].details.groupName).toBe('admins-jeux');
	});

	it('valide les actions groupées et invalide le cache après écriture', async () => {
		// Un admin MINITEL tente une action groupée incluant un super-admin (pk 1) -> refusé atomiquement avant toute écriture !
		const rejectedBulk = await invokeThroughHook(
			'/api/users/bulk',
			{
				method: 'POST',
				headers: ADMIN_HEADERS,
				body: { userPks: [4, 1], operation: 'add_group', groupPk: 'grp-bda' }
			},
			(e) => usersBulkPost(e as never)
		);
		expect(rejectedBulk.status).toBe(403);
		expect(fakeAuthentik.state.users.find((u) => u.pk === 4)?.groups).not.toContain('grp-bda');

		// Action groupée légitime sur 2 étudiants normaux
		const okBulk = await invokeThroughHook(
			'/api/users/bulk',
			{
				method: 'POST',
				headers: ADMIN_HEADERS,
				body: { userPks: [4, 5], operation: 'add_group', groupPk: 'grp-cotisants' }
			},
			(e) => usersBulkPost(e as never)
		);
		expect(okBulk.status).toBe(200);
		expect((await okBulk.json()).processed).toBe(2);

		// Le cache doit être invalidé : GET /api/users?group=cotisants inclut immédiatement pk 4 et 5
		const checkRes = await invokeThroughHook(
			'/api/users?group=cotisants',
			{ headers: ADMIN_HEADERS },
			(e) => usersGet(e as never)
		);
		const pks = (await checkRes.json()).items.map((u: { pk: number }) => u.pk);
		expect(pks).toContain(4);
		expect(pks).toContain(5);
	});

	it('envoie un e-mail de récupération puis bascule sur le lien manuel si l’étape e-mail échoue', async () => {
		// Cas 1 : étape e-mail opérationnelle (compte ordinaire : hugo.morel est passé
		// dans admins-jeux au test précédent, donc refusé à un admin, audit E-16)
		const emailRes = await invokeThroughHook(
			'/api/users/4/recovery',
			{ method: 'POST', headers: ADMIN_HEADERS, params: { id: '4' } },
			(e) => userRecoveryPost(e as never)
		);
		expect(emailRes.status).toBe(200);
		expect(await emailRes.json()).toEqual({ mode: 'email' });

		// Cas 2 : l'API recovery_email renvoie une erreur. Un admin MINITEL n'obtient
		// PAS de lien à copier (audit E-16) : e-mail seulement.
		fakeAuthentik.state.failRecoveryEmail = true;
		getAuthentikClient().invalidateCache('all');
		const refusedRes = await invokeThroughHook(
			'/api/users/4/recovery',
			{ method: 'POST', headers: ADMIN_HEADERS, params: { id: '4' } },
			(e) => userRecoveryPost(e as never)
		);
		expect(refusedRes.status).not.toBe(200);
		expect(JSON.stringify(await refusedRes.json())).not.toContain('itoken=');

		// Cas 3 : un super-admin obtient le repli sur recovery/
		const fallbackRes = await invokeThroughHook(
			'/api/users/4/recovery',
			{ method: 'POST', headers: SUPERADMIN_HEADERS, params: { id: '4' } },
			(e) => userRecoveryPost(e as never)
		);
		expect(fallbackRes.status).toBe(200);
		const fallbackBody = await fallbackRes.json();
		expect(fallbackBody.mode).toBe('link');
		expect(fallbackBody.link).toContain('https://auth.minitel.dev/if/flow/default-recovery-flow/?itoken=');

		// Vérifier que le jeton secret n'est JAMAIS stocké dans le journal d'audit
		const recLogs = await queryAuditLogs({ action: 'user.recovery_link' });
		expect(recLogs.total).toBe(1);
		expect(JSON.stringify(recLogs.items[0])).not.toContain('itoken=');
	});

	it('crée une invitation avec lien + QR SVG, supprime une invitation et nettoie les expirées', async () => {
		const createRes = await invokeThroughHook(
			'/api/invitations',
			{
				method: 'POST',
				headers: ADMIN_HEADERS,
				body: { categorySlug: 'bda', singleUse: true, preset: '7d' }
			},
			(e) => invitationsPost(e as never)
		);
		expect(createRes.status).toBe(201);
		const created = await createRes.json();
		expect(created.invitation.name).toMatch(/^bda-\d{8}-[a-z0-9]{4}$/);
		expect(created.link).toBe(
			`https://auth.minitel.dev/if/flow/minitel-invitation-bda/?itoken=${created.invitation.pk}`
		);
		expect(created.qrSvg).toContain('<svg');

		// Nettoyage des invitations expirées (seed contient inv-expired-etu-0002)
		const cleanupRes = await invokeThroughHook(
			'/api/invitations/cleanup',
			{ method: 'POST', headers: ADMIN_HEADERS },
			(e) => invitationsCleanupPost(e as never)
		);
		expect(cleanupRes.status).toBe(200);
		expect((await cleanupRes.json()).deletedCount).toBe(1);

		// Suppression de l'invitation tout juste créée
		const delRes = await invokeThroughHook(
			`/api/invitations/${created.invitation.pk}`,
			{ method: 'DELETE', headers: ADMIN_HEADERS, params: { id: created.invitation.pk } },
			(e) => invitationDelete(e as never)
		);
		expect(delRes.status).toBe(200);

		const listRes = await invokeThroughHook(
			'/api/invitations',
			{ headers: ADMIN_HEADERS },
			(e) => invitationsGet(e as never)
		);
		const listBody = await listRes.json();
		expect(listBody.invitations.length).toBe(1);
	});

	it('exporte les comptes filtrés et le journal d’audit en CSV UTF-8 BOM', async () => {
		const usersCsvRes = await invokeThroughHook(
			'/api/export/users?group=BDA',
			{ headers: ADMIN_HEADERS },
			(e) => exportUsersGet(e as never)
		);
		expect(usersCsvRes.status).toBe(200);
		expect(usersCsvRes.headers.get('content-type')).toContain('text/csv');
		const usersBytes = new Uint8Array(await usersCsvRes.arrayBuffer());
		// UTF-8 BOM (EF BB BF) sur le fil (Response.text() le retire selon la spec Fetch)
		expect(Array.from(usersBytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
		const usersCsv = new TextDecoder('utf-8', { ignoreBOM: true }).decode(usersBytes);
		expect(usersCsv).toContain('Camille Château');
		expect(usersCsv).not.toContain('Pierre Laurent');

		const auditCsvRes = await invokeThroughHook(
			'/api/export/audit',
			{ headers: ADMIN_HEADERS },
			(e) => exportAuditGet(e as never)
		);
		expect(auditCsvRes.status).toBe(200);
		const auditBytes = new Uint8Array(await auditCsvRes.arrayBuffer());
		expect(Array.from(auditBytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
		const auditCsv = new TextDecoder('utf-8', { ignoreBOM: true }).decode(auditBytes);
		expect(auditCsv).toContain('alice.infra');
	});

	it('ignore les en-têtes X-Authentik-* sans le secret du proxy (S-7)', async () => {
		const { 'X-Minitel-Proxy': _secret, ...sansSecret } = SUPERADMIN_HEADERS;
		void _secret;
		const res = await invokeThroughHook('/api/users', { headers: sansSecret }, (e) => usersGet(e as never));
		expect(res.status).toBe(401);
		const faux = await invokeThroughHook(
			'/api/users',
			{ headers: { ...sansSecret, 'X-Minitel-Proxy': 'mauvais-secret-mauvais-secret-mauvais' } },
			(e) => usersGet(e as never)
		);
		expect(faux.status).toBe(401);
	});

	it('refuse une origine qui n’est pas ORIGIN', async () => {
		const res = await invokeThroughHook(
			'/api/invitations/cleanup',
			{ method: 'POST', headers: { ...ADMIN_HEADERS, origin: 'https://pixelwar.bda.minitel.dev' } },
			(e) => invitationsCleanupPost(e as never)
		);
		expect(res.status).toBe(403);
	});

	it('interdit à un admin MINITEL de supprimer une invitation à usages multiples', async () => {
		const res = await invokeThroughHook(
			'/api/invitations/inv-active-bda-0001',
			{ method: 'DELETE', headers: ADMIN_HEADERS, params: { id: 'inv-active-bda-0001' } },
			(e) => invitationDelete(e as never)
		);
		expect(res.status).toBe(403);
		expect(fakeAuthentik.state.invitations.some((i) => i.pk === 'inv-active-bda-0001')).toBe(true);
	});

	it('refuse la suppression d’une invitation hors des flux MINITEL', async () => {
		fakeAuthentik.state.invitations.push({
			pk: 'inv-autre-flux',
			name: 'autre',
			expires: null,
			single_use: true,
			flow: 'flow-autre',
			flow_obj: { pk: 'flow-autre', slug: 'default-enrollment-flow', name: 'autre' },
			created_by: null
		});
		const res = await invokeThroughHook(
			'/api/invitations/inv-autre-flux',
			{ method: 'DELETE', headers: SUPERADMIN_HEADERS, params: { id: 'inv-autre-flux' } },
			(e) => invitationDelete(e as never)
		);
		expect(res.status).toBe(403);
	});

	it('applique tout de suite le retrait du groupe MINITEL', async () => {
		const lucas = fakeAuthentik.state.users.find((u) => u.username === 'lucas.minitel');
		expect(lucas).toBeDefined();
		const avant = lucas!.groups_obj;
		lucas!.groups_obj = avant.filter((g) => g.name !== 'MINITEL');
		try {
			const res = await invokeThroughHook(
				'/api/invitations/cleanup',
				{ method: 'POST', headers: ADMIN_HEADERS },
				(e) => invitationsCleanupPost(e as never)
			);
			expect(res.status).toBe(403);
		} finally {
			lucas!.groups_obj = avant;
		}
	});
});
