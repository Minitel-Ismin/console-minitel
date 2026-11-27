import { describe, expect, it } from 'vitest';
import {
	computeApplicationSummaries,
	computeEffectiveAccess,
	deriveAssociationGroups,
	deriveInvitationCategories,
	filterVisibleGroups
} from '../../src/lib/domain/access';
import type {
	AuthentikApplication,
	AuthentikFlow,
	AuthentikGroup,
	AuthentikPolicyBinding,
	AuthentikUser
} from '../../src/lib/types';

const groups: AuthentikGroup[] = [
	{ pk: 'g-etu', name: 'etudiants', is_superuser: false },
	{ pk: 'g-cot', name: 'cotisants', is_superuser: false },
	{ pk: 'g-bda', name: 'BDA', is_superuser: false },
	{ pk: 'g-minitel', name: 'MINITEL', is_superuser: false },
	{ pk: 'g-sol', name: 'SolidarIsmin', is_superuser: false },
	{ pk: 'g-jeux', name: 'admins-jeux', is_superuser: false },
	{ pk: 'g-infra', name: 'admins-infra', is_superuser: true },
	{ pk: 'g-ak', name: 'authentik Admins', is_superuser: true }
];

const flows: AuthentikFlow[] = [
	{ pk: 'f-etu', slug: 'minitel-invitation-etudiant', name: 'Invit Etudiant', title: 'Étudiant', designation: 'enrollment' },
	{ pk: 'f-cot', slug: 'minitel-invitation-cotisant', name: 'Invit Cotisant', title: 'Cotisant', designation: 'enrollment' },
	{ pk: 'f-bda', slug: 'minitel-invitation-bda', name: 'Invit BDA', title: 'BDA', designation: 'enrollment' },
	{ pk: 'f-minitel', slug: 'minitel-invitation-minitel', name: 'Invit MINITEL', title: 'MINITEL', designation: 'enrollment' },
	{ pk: 'f-sol', slug: 'minitel-invitation-solidarismin', name: 'Invit SolidarIsmin', title: 'SolidarIsmin', designation: 'enrollment' }
];

const apps: AuthentikApplication[] = [
	{ pk: 'a-nc', name: 'Nextcloud', slug: 'nextcloud', policy_engine_mode: 'any' },
	{ pk: 'a-immich', name: 'Immich', slug: 'immich', policy_engine_mode: 'any' },
	{ pk: 'a-pelican', name: 'Pelican', slug: 'pelican', policy_engine_mode: 'any' },
	{ pk: 'a-coolify', name: 'Coolify', slug: 'coolify', policy_engine_mode: 'any' },
	{ pk: 'a-public', name: 'PixelWar', slug: 'pixelwar', policy_engine_mode: 'any' }
];

const bindings = new Map<string, AuthentikPolicyBinding[]>([
	[
		'a-nc',
		[
			{
				pk: 'b1',
				target: 'a-nc',
				policy: null,
				group: 'g-etu',
				user: null,
				group_obj: { pk: 'g-etu', name: 'etudiants' },
				negate: false,
				enabled: true,
				order: 0
			},
			{
				pk: 'b2',
				target: 'a-nc',
				policy: null,
				group: 'g-bda',
				user: null,
				group_obj: { pk: 'g-bda', name: 'BDA' },
				negate: false,
				enabled: true,
				order: 1
			}
		]
	],
	[
		'a-immich',
		[
			{
				pk: 'b3',
				target: 'a-immich',
				policy: null,
				group: 'g-bda',
				user: null,
				group_obj: { pk: 'g-bda', name: 'BDA' },
				negate: false,
				enabled: true,
				order: 0
			}
		]
	],
	[
		'a-pelican',
		[
			{
				pk: 'b4',
				target: 'a-pelican',
				policy: null,
				group: 'g-jeux',
				user: null,
				group_obj: { pk: 'g-jeux', name: 'admins-jeux' },
				negate: false,
				enabled: true,
				order: 0
			}
		]
	],
	[
		'a-coolify',
		[
			{
				pk: 'b5',
				target: 'a-coolify',
				policy: null,
				group: 'g-infra',
				user: null,
				group_obj: { pk: 'g-infra', name: 'admins-infra' },
				negate: false,
				enabled: true,
				order: 0
			}
		]
	],
	['a-public', []]
]);

describe('Catégories dynamiques et calcul des accès effectifs', () => {
	it('filtre les groupes internes commençant par "authentik "', () => {
		const visible = filterVisibleGroups(groups);
		expect(visible.some((g) => g.name === 'authentik Admins')).toBe(false);
		expect(visible.length).toBe(groups.length - 1);
	});

	it('déduit dynamiquement les catégories et associations depuis les flux minitel-invitation-*', () => {
		const categories = deriveInvitationCategories(flows, groups);
		expect(categories.map((c) => c.slug)).toEqual([
			'etudiant',
			'cotisant',
			'bda',
			'minitel',
			'solidarismin'
		]);
		const solCat = categories.find((c) => c.slug === 'solidarismin');
		expect(solCat?.groupName).toBe('SolidarIsmin');
		expect(solCat?.kind).toBe('association');

		const assos = deriveAssociationGroups(flows, groups);
		expect(assos.map((g) => g.name)).toEqual(['BDA', 'MINITEL', 'SolidarIsmin']);
	});

	it('calcule les accès effectifs et le groupe d’origine pour un étudiant BDA', () => {
		const bdaStudent: AuthentikUser = {
			pk: 10,
			uid: 'u-10',
			username: 'camille',
			name: 'Camille',
			email: 'camille@etu.emse.fr',
			is_active: true,
			is_superuser: false,
			type: 'internal',
			path: 'users/etudiants',
			groups: ['g-etu', 'g-bda'],
			groups_obj: [
				{ pk: 'g-etu', name: 'etudiants', is_superuser: false },
				{ pk: 'g-bda', name: 'BDA', is_superuser: false }
			],
			last_login: null,
			date_joined: '2026-09-01T10:00:00Z',
			attributes: {}
		};

		const access = computeEffectiveAccess(bdaStudent, apps, bindings);
		expect(access.map((a) => a.app.slug)).toEqual(['immich', 'nextcloud', 'pixelwar']);

		const immich = access.find((a) => a.app.slug === 'immich');
		expect(immich?.viaGroups).toEqual(['BDA']);
		expect(immich?.hasAccess).toBe(true);

		const nc = access.find((a) => a.app.slug === 'nextcloud');
		expect(nc?.viaGroups).toEqual(['etudiants', 'BDA']);
	});

	it('donne accès à toutes les applis aux super-utilisateurs / admins-infra', () => {
		const infraUser: AuthentikUser = {
			pk: 1,
			uid: 'u-1',
			username: 'root',
			name: 'Root Infra',
			email: 'root@minitel.dev',
			is_active: true,
			is_superuser: true,
			type: 'internal',
			path: 'users/etudiants',
			groups: ['g-infra'],
			groups_obj: [{ pk: 'g-infra', name: 'admins-infra', is_superuser: true }],
			last_login: null,
			date_joined: '2026-09-01T10:00:00Z',
			attributes: {}
		};

		const access = computeEffectiveAccess(infraUser, apps, bindings);
		expect(access.length).toBe(apps.length);
		const pelican = access.find((a) => a.app.slug === 'pelican');
		expect(pelican?.viaGroups).toEqual(['admins-infra (super-utilisateur)']);
	});

	it('marque les accès comme suspendus pour un compte désactivé', () => {
		const disabledUser: AuthentikUser = {
			pk: 11,
			uid: 'u-11',
			username: 'old',
			name: 'Ancien',
			email: 'old@etu.emse.fr',
			is_active: false,
			is_superuser: false,
			type: 'internal',
			path: 'users/etudiants',
			groups: ['g-bda'],
			groups_obj: [{ pk: 'g-bda', name: 'BDA', is_superuser: false }],
			last_login: null,
			date_joined: '2024-09-01T10:00:00Z',
			attributes: {}
		};

		const access = computeEffectiveAccess(disabledUser, apps, bindings);
		const immich = access.find((a) => a.app.slug === 'immich');
		expect(immich?.hasAccess).toBe(false);
		expect(immich?.suspended).toBe(true);
		expect(immich?.viaGroups).toEqual(['BDA']);

		const summaries = computeApplicationSummaries(apps, bindings, [disabledUser]);
		const immichSummary = summaries.find((s) => s.app.slug === 'immich');
		expect(immichSummary?.authorizedCount).toBe(1);
		expect(immichSummary?.activeAuthorizedCount).toBe(0);
	});
});
