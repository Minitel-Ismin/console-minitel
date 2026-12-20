import { describe, expect, it } from 'vitest';
import { parseCoolifyAppHost, protectCoolifyApp } from '../../src/lib/server/service';
import { AuthentikClient } from '../../src/lib/server/authentik';
import { getConfig } from '../../src/lib/server/config';
import type { AuthActor } from '../../src/lib/types';

const config = getConfig({
	AUTHENTIK_URL: 'https://auth.minitel.dev',
	AUTHENTIK_TOKEN: 'jeton',
	ADMIN_GROUP: 'MINITEL',
	SUPERADMIN_GROUP: 'admins-infra'
} as NodeJS.ProcessEnv);

describe('Nom d’une appli de Coolify', () => {
	it('accepte <appli>.<asso>.<domaine>, en minuscules', () => {
		expect(parseCoolifyAppHost('https://Paperless.BDA.minitel.dev/', 'minitel.dev')).toEqual({
			host: 'paperless.bda.minitel.dev',
			appli: 'paperless',
			asso: 'bda'
		});
	});
	it('refuse les autres formes', () => {
		for (const n of ['cloud.minitel.dev', 'a.b.c.minitel.dev', '-x.bda.minitel.dev', 'x.bda.exemple.fr', 'x_y.bda.minitel.dev']) {
			expect(parseCoolifyAppHost(n, 'minitel.dev')).toBeNull();
		}
	});
});

describe('Protéger une appli de Coolify', () => {
	const actor = { uid: 'u1', username: 'akuma', email: '', name: 'Akuma', groups: ['MINITEL'], role: 'admin' } as AuthActor;

	function faux(appels: string[], existants: string[] = []) {
		return (async (url: string, init?: RequestInit) => {
			const u = new URL(url);
			const m = init?.method ?? 'GET';
			appels.push(`${m} ${u.pathname}`);
			const ok = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
			if (u.pathname.endsWith('/core/groups/g-bda/')) return ok({ pk: 'g-bda', name: 'BDA', is_superuser: false });
			if (u.pathname.endsWith('/providers/proxy/') && m === 'GET')
				return ok({ pagination: { next: 0 }, results: existants.map((h, i) => ({ pk: i + 1, external_host: h })) });
			if (u.pathname.endsWith('/flows/instances/'))
				return ok({ pagination: { next: 0 }, results: [{ pk: `f-${u.searchParams.get('slug')}`, slug: u.searchParams.get('slug') }] });
			if (u.pathname.endsWith('/providers/proxy/')) return ok({ pk: 42 }, 201);
			if (u.pathname.endsWith('/core/applications/')) return ok({ pk: 'app-1', slug: 'coolify-x-bda', name: 'x (bda)' }, 201);
			if (u.pathname.endsWith('/policies/bindings/')) return ok({ pk: 'b1' }, 201);
			if (u.pathname.endsWith('/outposts/instances/') && m === 'GET')
				return ok({ pagination: { next: 0 }, results: [{ pk: 'o1', managed: 'goauthentik.io/outposts/embedded', providers: [1] }] });
			if (u.pathname.endsWith('/outposts/instances/o1/')) {
				expect(JSON.parse(String(init?.body))).toEqual({ providers: [1, 42] });
				return ok({});
			}
			return ok({}, 404);
		}) as typeof fetch;
	}

	it('crée fournisseur, application et groupes, puis l’avant-poste en dernier', async () => {
		const appels: string[] = [];
		const client = new AuthentikClient({ ...config, cacheTtlMs: 0 }, faux(appels));
		await protectCoolifyApp(actor, { host: 'x.bda.minitel.dev', groupPks: ['g-bda'] }, { client, config }).catch(
			(e) => {
				// L'audit écrit sur disque peut manquer en test : seule compte l'ordre des appels.
				if (!String(e).includes('audit')) throw e;
			}
		);
		const ecritures = appels.filter((a) => !a.startsWith('GET'));
		expect(ecritures).toEqual([
			'POST /api/v3/providers/proxy/',
			'POST /api/v3/core/applications/',
			'POST /api/v3/policies/bindings/',
			'PATCH /api/v3/outposts/instances/o1/'
		]);
	});

	it('refuse un nom déjà protégé', async () => {
		const appels: string[] = [];
		const client = new AuthentikClient({ ...config, cacheTtlMs: 0 }, faux(appels, ['https://x.bda.minitel.dev']));
		await expect(
			protectCoolifyApp(actor, { host: 'x.bda.minitel.dev', groupPks: ['g-bda'] }, { client, config })
		).rejects.toThrow(/déjà protégé/);
		expect(appels.filter((a) => !a.startsWith('GET'))).toEqual([]);
	});
});
