import { describe, expect, it } from 'vitest';
import {
	PolicyError,
	assertCanChangeAppGroupBinding,
	assertCanCreateInvitation,
	assertCanTriggerRecovery,
	assertSafeLaunchUrl,
	canActorManageApplication,
	isRestrictedAdminGroup
} from '../../src/lib/server/policy';
import type { AuthActor, AuthentikUser } from '../../src/lib/types';

// Audit 2026-12, E-16 : règles de la console pour un admin MINITEL (non super-admin).
const config = { adminGroup: 'MINITEL', superadminGroup: 'admins-infra', gamesAdminGroup: 'admins-jeux' };
const actor = (role: AuthActor['role']): AuthActor => ({ uid: role, username: role, email: '', name: role, groups: [], role });
const admin = actor('admin');
const superadmin = actor('superadmin');
const bda = { name: 'BDA', is_superuser: false };
const user = (groups: string[], type = 'internal'): AuthentikUser =>
	({
		pk: 9,
		uid: 'u9',
		username: 'u9',
		name: 'U',
		email: 'u@x',
		is_active: true,
		is_superuser: false,
		type,
		groups_obj: groups.map((name) => ({ pk: name, name, is_superuser: false }))
	}) as unknown as AuthentikUser;

describe('liste blanche des applications', () => {
	it('réserve Pelican, IA, ComfyUI, *arr et Coolify aux super-admins', () => {
		for (const slug of ['pelican', 'ia', 'comfyui', 'qbittorrent', 'prowlarr', 'coolify', 'console', 'ldap', 'inconnue']) {
			expect(canActorManageApplication(admin, { slug })).toBe(false);
			expect(canActorManageApplication(superadmin, { slug })).toBe(true);
		}
		for (const slug of ['nextcloud', 'jellyfin', 'wiki', 'pixelwar']) {
			expect(canActorManageApplication(admin, { slug })).toBe(true);
		}
	});
});

describe('liaisons', () => {
	const app = { slug: 'jellyfin', name: 'Jellyfin' };
	it('interdit negate et le retrait de la dernière liaison à un admin', () => {
		expect(() => assertCanChangeAppGroupBinding(admin, app, bda, 'add', { negate: true }, config)).toThrow(PolicyError);
		expect(() => assertCanChangeAppGroupBinding(admin, app, bda, 'remove', {}, config, 1)).toThrow(PolicyError);
		expect(() => assertCanChangeAppGroupBinding(admin, app, bda, 'update', { enabled: false }, config, 1)).toThrow(PolicyError);
		expect(() => assertCanChangeAppGroupBinding(admin, app, bda, 'remove', {}, config, 2)).not.toThrow();
		expect(() => assertCanChangeAppGroupBinding(superadmin, app, bda, 'remove', {}, config, 1)).not.toThrow();
	});
	it('range admin-torrent parmi les groupes restreints', () => {
		expect(isRestrictedAdminGroup({ name: 'admin-torrent', is_superuser: false }, config)).toBe(true);
	});
});

describe('récupération de compte', () => {
	it('refuse les comptes privilégiés et de service à un admin', () => {
		for (const g of ['admins-jeux', 'admin-torrent', 'MINITEL']) {
			expect(() => assertCanTriggerRecovery(admin, user([g]), config)).toThrow(PolicyError);
		}
		expect(() => assertCanTriggerRecovery(admin, user(['etudiants'], 'service_account'), config)).toThrow(PolicyError);
		expect(() => assertCanTriggerRecovery(admin, user(['etudiants', 'BDA']), config)).not.toThrow();
		expect(() => assertCanTriggerRecovery(superadmin, user(['admins-jeux']), config)).not.toThrow();
	});
});

describe('invitations', () => {
	const in7 = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
	const in30 = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();
	it('impose usage unique et 7 jours au plus à un admin', () => {
		expect(() => assertCanCreateInvitation(admin, { singleUse: true, preset: '7d', expiresIso: in7 })).not.toThrow();
		expect(() => assertCanCreateInvitation(admin, { singleUse: false, preset: '7d', expiresIso: in7 })).toThrow(PolicyError);
		expect(() => assertCanCreateInvitation(admin, { singleUse: true, preset: '30d', expiresIso: in30 })).toThrow(PolicyError);
		expect(() => assertCanCreateInvitation(superadmin, { singleUse: false, preset: '30d', expiresIso: in30 })).not.toThrow();
	});
});

describe('adresse de lancement', () => {
	it('n’accepte que https://…minitel.dev', () => {
		expect(() => assertSafeLaunchUrl('https://cloud.minitel.dev/')).not.toThrow();
		expect(() => assertSafeLaunchUrl('')).not.toThrow();
		for (const bad of ['javascript:alert(1)', 'http://cloud.minitel.dev', 'https://evil.example', 'https://minitel.dev.evil.example']) {
			expect(() => assertSafeLaunchUrl(bad)).toThrow(PolicyError);
		}
	});
});
