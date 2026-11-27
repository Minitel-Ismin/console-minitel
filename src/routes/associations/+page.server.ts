import type { PageServerLoad } from './$types';
import { deriveInvitationCategories, filterVisibleGroups } from '$lib/domain/access';
import { getAuthentikClient } from '$lib/server/authentik';
import { getConfig } from '$lib/server/config';
import { isProtectedUser, isSameAccount } from '$lib/server/policy';

interface GroupMemberSummary {
	pk: number;
	uid: string;
	username: string;
	name: string;
	promo: string;
	is_active: boolean;
	canRemove: boolean;
	lockReason?: string;
}

export const load: PageServerLoad = async ({ locals }) => {
	const actor = locals.actor!;
	const config = getConfig();
	const client = getAuthentikClient();

	const [users, groups, flows] = await Promise.all([
		client.listInternalUsers(),
		client.listGroups(),
		client.listInvitationFlows()
	]);

	const categories = deriveInvitationCategories(flows, groups);
	const visibleGroups = filterVisibleGroups(groups);
	const groupByName = new Map(visibleGroups.map((g) => [g.name, g]));

	const membersByGroupName = new Map<string, GroupMemberSummary[]>();
	for (const g of visibleGroups) {
		membersByGroupName.set(g.name, []);
	}

	for (const user of users) {
		const targetProtected = isProtectedUser(user, config);
		const isSelf = isSameAccount(actor, user);
		for (const gRef of user.groups_obj ?? []) {
			const bucket = membersByGroupName.get(gRef.name);
			if (!bucket) continue;

			const selfLocked =
				isSelf && (gRef.name === config.adminGroup || gRef.name === config.superadminGroup);
			const restrictedProtected = targetProtected && actor.role !== 'superadmin';

			bucket.push({
				pk: user.pk,
				uid: user.uid,
				username: user.username,
				name: user.name || user.username,
				promo: typeof user.attributes?.promo === 'string' ? user.attributes.promo : '',
				is_active: user.is_active,
				canRemove: !selfLocked && !restrictedProtected,
				lockReason: selfLocked
					? 'Anti-verrouillage : vous ne pouvez pas vous retirer vous-même'
					: restrictedProtected
						? 'Compte super-utilisateur protégé'
						: undefined
			});
		}
	}

	for (const list of membersByGroupName.values()) {
		list.sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }));
	}

	const associations = categories
		.filter((c) => c.kind === 'association' && c.groupName && groupByName.has(c.groupName))
		.map((c) => {
			const grp = groupByName.get(c.groupName!)!;
			const members = membersByGroupName.get(grp.name) ?? [];
			return {
				pk: grp.pk,
				name: grp.name,
				categorySlug: c.slug,
				members
			};
		})
		.sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }));

	const statusGroups = ['etudiants', 'cotisants']
		.map((name) => groupByName.get(name))
		.filter((g): g is NonNullable<typeof g> => Boolean(g))
		.map((grp) => ({
			pk: grp.pk,
			name: grp.name,
			categorySlug: grp.name === 'etudiants' ? 'etudiant' : 'cotisant',
			memberCount: (membersByGroupName.get(grp.name) ?? []).length
		}));

	const adminGroups =
		actor.role === 'superadmin'
			? visibleGroups
					.filter(
						(g) =>
							g.is_superuser ||
							g.name === config.superadminGroup ||
							g.name === config.gamesAdminGroup
					)
					.map((grp) => ({
						pk: grp.pk,
						name: grp.name,
						members: membersByGroupName.get(grp.name) ?? []
					}))
					.sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }))
			: [];

	return {
		associations,
		statusGroups,
		adminGroups
	};
};
