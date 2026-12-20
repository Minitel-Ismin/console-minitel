import { describe, expect, it } from 'vitest';
import {
	PolicyError,
	assertCanChangeAppGroupBinding,
	canActorManageApplication
} from '../../src/lib/server/policy';
import { applicationPatchSchema } from '../../src/lib/server/validation';
import type { AuthActor } from '../../src/lib/types';

const config = { adminGroup: 'MINITEL', superadminGroup: 'admins-infra', gamesAdminGroup: 'admins-jeux' };
const actor = (role: AuthActor['role']): AuthActor => ({
	uid: role,
	username: role,
	email: '',
	name: role,
	groups: [],
	role
});
const admin = actor('admin');
const superadmin = actor('superadmin');
const jellyfin = { slug: 'jellyfin', name: 'Jellyfin' };
const consoleApp = { slug: 'console', name: 'Console MINITEL' };
const bda = { name: 'BDA', is_superuser: false };

describe('réglages des applications', () => {
	it('réserve Console et Coolify aux super-administrateurs', () => {
		expect(canActorManageApplication(admin, jellyfin)).toBe(true);
		expect(canActorManageApplication(admin, consoleApp)).toBe(false);
		expect(canActorManageApplication(admin, { slug: 'coolify' })).toBe(false);
		expect(canActorManageApplication(superadmin, consoleApp)).toBe(true);
	});

	it('laisse un admin lier un groupe d’asso, pas admins-infra', () => {
		expect(() => assertCanChangeAppGroupBinding(admin, jellyfin, bda, 'add', {}, config)).not.toThrow();
		expect(() =>
			assertCanChangeAppGroupBinding(admin, jellyfin, { name: 'admins-infra', is_superuser: false }, 'add', {}, config)
		).toThrow(PolicyError);
		expect(() =>
			assertCanChangeAppGroupBinding(superadmin, jellyfin, { name: 'admins-infra', is_superuser: false }, 'add', {}, config)
		).not.toThrow();
	});

	it('refuse les groupes internes Authentik', () => {
		expect(() =>
			assertCanChangeAppGroupBinding(superadmin, jellyfin, { name: 'authentik Admins', is_superuser: false }, 'add', {}, config)
		).toThrow(PolicyError);
	});

	it('empêche de se couper l’accès à la console', () => {
		const minitel = { name: 'MINITEL', is_superuser: false };
		for (const [change, next] of [
			['remove', {}],
			['update', { enabled: false }],
			['update', { negate: true }]
		] as const) {
			expect(() => assertCanChangeAppGroupBinding(superadmin, consoleApp, minitel, change, next, config)).toThrow(
				PolicyError
			);
		}
		expect(() =>
			assertCanChangeAppGroupBinding(superadmin, consoleApp, minitel, 'update', { enabled: true }, config)
		).not.toThrow();
	});

	it('valide les réglages d’affichage', () => {
		expect(applicationPatchSchema.safeParse({ meta_launch_url: 'javascript:alert(1)' }).success).toBe(false);
		expect(applicationPatchSchema.safeParse({ meta_launch_url: '' }).success).toBe(true);
		expect(applicationPatchSchema.safeParse({ meta_hide: true, name: 'Jellyfin' }).success).toBe(true);
		expect(applicationPatchSchema.safeParse({ provider: 3 }).success).toBe(false);
		expect(applicationPatchSchema.safeParse({}).success).toBe(false);
	});
});

import { isProtectedApplication as estReservee } from '../../src/lib/server/policy';

describe('Applis de Coolify protégées depuis la console', () => {
	it('réglables par les admins, sauf le panneau Coolify lui-même', () => {
		expect(estReservee({ slug: 'coolify-paperless-bda' })).toBe(false);
		expect(estReservee({ slug: 'coolify' })).toBe(true);
	});
});
