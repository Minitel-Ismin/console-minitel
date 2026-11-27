import { describe, expect, it } from 'vitest';
import {
	deriveActorRole,
	parseAuthentikGroups,
	resolveActorFromHeaders
} from '../../src/lib/server/auth';
import { getConfig } from '../../src/lib/server/config';

const prodConfig = getConfig({
	NODE_ENV: 'production',
	ADMIN_GROUP: 'MINITEL',
	SUPERADMIN_GROUP: 'admins-infra',
	DEV_FAKE_USER: 'superadmin' // doit être ignoré en production !
});

const devConfig = getConfig({
	NODE_ENV: 'development',
	ADMIN_GROUP: 'MINITEL',
	SUPERADMIN_GROUP: 'admins-infra',
	DEV_FAKE_USER: 'admin'
});

describe('Authentification par en-têtes X-Authentik-* et calcul du rôle', () => {
	it('découpe correctement les groupes séparés par |', () => {
		expect(parseAuthentikGroups('etudiants|cotisants|MINITEL|')).toEqual([
			'etudiants',
			'cotisants',
			'MINITEL'
		]);
		expect(parseAuthentikGroups(null)).toEqual([]);
	});

	it('déduit le rôle admin, superadmin ou null selon les groupes', () => {
		expect(deriveActorRole(['etudiants', 'BDA'], prodConfig)).toBeNull();
		expect(deriveActorRole(['etudiants', 'MINITEL'], prodConfig)).toBe('admin');
		expect(deriveActorRole(['admins-infra'], prodConfig)).toBe('superadmin');
		expect(deriveActorRole(['MINITEL', 'admins-infra'], prodConfig)).toBe('superadmin');
	});

	it('retourne unauthenticated (401) sans en-tête X-Authentik-Uid en production', () => {
		const res = resolveActorFromHeaders(new Headers(), prodConfig);
		expect(res.status).toBe('unauthenticated');
		expect(res.actor).toBeNull();
		expect(prodConfig.devFakeUser).toBeNull();
	});

	it('retourne forbidden (403) pour un visiteur authentifié sans groupe d’administration', () => {
		const headers = new Headers({
			'X-Authentik-Uid': 'uid-student',
			'X-Authentik-Username': 'eleve1',
			'X-Authentik-Name': 'Élève Lambda',
			'X-Authentik-Email': 'eleve1@etu.emse.fr',
			'X-Authentik-Groups': 'etudiants|cotisants|BDA'
		});
		const res = resolveActorFromHeaders(headers, prodConfig);
		expect(res.status).toBe('forbidden');
		expect(res.actor).toBeNull();
	});

	it('autorise un membre de MINITEL comme admin et admins-infra comme superadmin', () => {
		const adminRes = resolveActorFromHeaders(
			new Headers({
				'X-Authentik-Uid': 'uid-admin',
				'X-Authentik-Username': 'lucas.m',
				'X-Authentik-Name': 'Lucas Minitel',
				'X-Authentik-Email': 'lucas@etu.emse.fr',
				'X-Authentik-Groups': 'etudiants|MINITEL'
			}),
			prodConfig
		);
		expect(adminRes.status).toBe('ok');
		expect(adminRes.actor?.role).toBe('admin');
		expect(adminRes.actor?.username).toBe('lucas.m');

		const superRes = resolveActorFromHeaders(
			new Headers({
				'X-Authentik-Uid': 'uid-infra',
				'X-Authentik-Username': 'alice.infra',
				'X-Authentik-Groups': 'etudiants|MINITEL|admins-infra'
			}),
			prodConfig
		);
		expect(superRes.status).toBe('ok');
		expect(superRes.actor?.role).toBe('superadmin');
	});

	it('active DEV_FAKE_USER uniquement hors production et uniquement si les en-têtes Authentik sont absents', () => {
		const simulated = resolveActorFromHeaders(new Headers(), devConfig);
		expect(simulated.status).toBe('ok');
		expect(simulated.actor?.role).toBe('admin');
		expect(simulated.actor?.isDevSimulated).toBe(true);

		// Des en-têtes explicites prennent toujours le dessus même en dev
		const explicitForbidden = resolveActorFromHeaders(
			new Headers({
				'X-Authentik-Uid': 'real-student',
				'X-Authentik-Groups': 'etudiants'
			}),
			devConfig
		);
		expect(explicitForbidden.status).toBe('forbidden');
	});
});
