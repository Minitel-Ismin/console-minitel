import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { deriveAssociationGroups } from '$lib/domain/access';
import { filterAndSearchUsers } from '$lib/domain/search';
import { getAuthentikClient } from '$lib/server/authentik';

export const GET: RequestHandler = async ({ url }) => {
	const client = getAuthentikClient();
	const [users, groups, flows] = await Promise.all([
		client.listInternalUsers(),
		client.listGroups(),
		client.listInvitationFlows()
	]);

	const associationGroups = deriveAssociationGroups(flows, groups);
	const associationNames = new Set(associationGroups.map((g) => g.name));

	const search = url.searchParams.get('q') ?? url.searchParams.get('search') ?? '';
	const filterGroups = url.searchParams.getAll('group').filter(Boolean);
	const excludeGroup = url.searchParams.get('excludeGroup')?.trim() ?? '';
	const promo = url.searchParams.get('promo') ?? '';
	const cursus = url.searchParams.get('cursus') ?? '';
	const statusParam = url.searchParams.get('status') ?? 'all';
	const status = statusParam === 'active' || statusParam === 'inactive' ? statusParam : 'all';
	const noAsso = url.searchParams.get('noAsso') === '1' || url.searchParams.get('noAsso') === 'true';
	const nonCotisant =
		url.searchParams.get('nonCotisant') === '1' || url.searchParams.get('nonCotisant') === 'true';

	let matched = filterAndSearchUsers(
		users,
		{
			search,
			groups: filterGroups,
			promo,
			cursus,
			status,
			noAsso,
			nonCotisant
		},
		associationNames
	);

	if (excludeGroup) {
		matched = matched.filter(
			(u) => !(u.groups_obj ?? []).some((g) => g.name === excludeGroup || g.pk === excludeGroup)
		);
	}

	const page = Math.max(1, Number.parseInt(url.searchParams.get('page') ?? '1', 10) || 1);
	const pageSize = Math.min(
		100,
		Math.max(1, Number.parseInt(url.searchParams.get('pageSize') ?? '50', 10) || 50)
	);
	const total = matched.length;
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	const safePage = Math.min(page, totalPages);
	const start = (safePage - 1) * pageSize;
	const items = matched.slice(start, start + pageSize);

	return json({
		items,
		total,
		page: safePage,
		pageSize,
		totalPages
	});
};
