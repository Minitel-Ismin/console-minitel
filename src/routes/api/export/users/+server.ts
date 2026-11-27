import type { RequestHandler } from './$types';
import { deriveAssociationGroups, filterVisibleGroups } from '$lib/domain/access';
import { formatDateTimeFr, toCsv } from '$lib/domain/format';
import { formatDateYYYYMMDDParis } from '$lib/domain/invitations';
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
	const promo = url.searchParams.get('promo') ?? '';
	const cursus = url.searchParams.get('cursus') ?? '';
	const statusParam = url.searchParams.get('status') ?? 'all';
	const status = statusParam === 'active' || statusParam === 'inactive' ? statusParam : 'all';
	const noAsso = url.searchParams.get('noAsso') === '1' || url.searchParams.get('noAsso') === 'true';
	const nonCotisant =
		url.searchParams.get('nonCotisant') === '1' || url.searchParams.get('nonCotisant') === 'true';

	const filtered = filterAndSearchUsers(
		users,
		{ search, groups: filterGroups, promo, cursus, status, noAsso, nonCotisant },
		associationNames
	);

	const csv = toCsv(
		[
			'Nom',
			'Identifiant',
			'E-mail',
			'Promo',
			'Cursus',
			'Groupes',
			'État',
			'Inscription',
			'Dernière connexion'
		],
		filtered.map((u) => [
			u.name || '',
			u.username,
			u.email || '',
			typeof u.attributes?.promo === 'string' ? u.attributes.promo : '',
			typeof u.attributes?.cursus === 'string' ? u.attributes.cursus : '',
			filterVisibleGroups(u.groups_obj ?? [])
				.map((g) => g.name)
				.join(', '),
			u.is_active ? 'Actif' : 'Désactivé',
			formatDateTimeFr(u.date_joined),
			formatDateTimeFr(u.last_login)
		])
	);

	const filename = `minitel-comptes-${formatDateYYYYMMDDParis()}.csv`;
	return new Response(csv, {
		headers: {
			'content-type': 'text/csv; charset=utf-8',
			'content-disposition': `attachment; filename="${filename}"`,
			'cache-control': 'no-store'
		}
	});
};
