import type { PageServerLoad } from './$types';
import { deriveAssociationGroups, filterVisibleGroups } from '$lib/domain/access';
import { filterAndSearchUsers } from '$lib/domain/search';
import { getAuthentikClient } from '$lib/server/authentik';
import { getConfig } from '$lib/server/config';
import { canActorManageGroup, isProtectedUser } from '$lib/server/policy';

const PAGE_SIZE = 50;

export const load: PageServerLoad = async ({ url, locals }) => {
	const actor = locals.actor!;
	const config = getConfig();
	const client = getAuthentikClient();

	const [users, groups, flows] = await Promise.all([
		client.listInternalUsers(),
		client.listGroups(),
		client.listInvitationFlows()
	]);

	const visibleGroups = filterVisibleGroups(groups).sort((a, b) =>
		a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' })
	);
	const associationGroups = deriveAssociationGroups(flows, groups);
	const associationNames = new Set(associationGroups.map((g) => g.name));

	const search = url.searchParams.get('q') ?? '';
	const selectedGroups = url.searchParams.getAll('group').filter(Boolean);
	const promo = url.searchParams.get('promo') ?? '';
	const cursus = url.searchParams.get('cursus') ?? '';
	const statusParam = url.searchParams.get('status') ?? 'all';
	const status = statusParam === 'active' || statusParam === 'inactive' ? statusParam : 'all';
	const noAsso = url.searchParams.get('noAsso') === '1';
	const nonCotisant = url.searchParams.get('nonCotisant') === '1';

	const matched = filterAndSearchUsers(
		users,
		{ search, groups: selectedGroups, promo, cursus, status, noAsso, nonCotisant },
		associationNames
	);

	const pageNum = Math.max(1, Number.parseInt(url.searchParams.get('page') ?? '1', 10) || 1);
	const total = matched.length;
	const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
	const safePage = Math.min(pageNum, totalPages);
	const start = (safePage - 1) * PAGE_SIZE;

	const items = matched.slice(start, start + PAGE_SIZE).map((user) => ({
		...user,
		visibleGroups: filterVisibleGroups(user.groups_obj ?? []),
		isProtected: isProtectedUser(user, config),
		canBulkSelect: actor.role === 'superadmin' || !isProtectedUser(user, config)
	}));

	const promos = Array.from(
		new Set(
			users
				.map((u) => (typeof u.attributes?.promo === 'string' ? u.attributes.promo.trim() : ''))
				.filter(Boolean)
		)
	).sort((a, b) => b.localeCompare(a, 'fr'));

	const manageableGroups = visibleGroups.filter((g) => canActorManageGroup(actor, g, config));
	const cotisantsGroup = visibleGroups.find((g) => g.name === 'cotisants') ?? null;

	return {
		items,
		total,
		totalAllUsers: users.length,
		page: safePage,
		pageSize: PAGE_SIZE,
		totalPages,
		promos,
		filterableGroups: visibleGroups.map((g) => ({ pk: g.pk, name: g.name })),
		manageableGroups: manageableGroups.map((g) => ({ pk: g.pk, name: g.name })),
		cotisantsGroupPk: cotisantsGroup?.pk ?? null,
		filters: {
			search,
			groups: selectedGroups,
			promo,
			cursus,
			status,
			noAsso,
			nonCotisant
		},
		focusSearch: url.searchParams.get('focus') === '1'
	};
};
