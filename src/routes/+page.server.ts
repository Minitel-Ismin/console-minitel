import type { PageServerLoad } from './$types';
import { deriveAssociationGroups } from '$lib/domain/access';
import { isInvitationExpired } from '$lib/domain/invitations';
import { listRecentAudit } from '$lib/server/audit';
import { getAuthentikClient } from '$lib/server/authentik';

export const load: PageServerLoad = async () => {
	const client = getAuthentikClient();
	const [users, groups, flows, invitations] = await Promise.all([
		client.listInternalUsers(),
		client.listGroups(),
		client.listInvitationFlows(),
		client.listInvitations()
	]);

	const associationGroups = deriveAssociationGroups(flows, groups);
	const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;

	let activeCount = 0;
	let studentsCount = 0;
	let cotisantsCount = 0;
	let joinedLast7Days = 0;

	const assoCounts = new Map<string, number>();
	for (const g of associationGroups) {
		assoCounts.set(g.name, 0);
	}

	for (const user of users) {
		if (user.is_active) activeCount++;
		const groupNames = new Set((user.groups_obj ?? []).map((g) => g.name));
		if (groupNames.has('etudiants')) studentsCount++;
		if (groupNames.has('cotisants')) cotisantsCount++;

		for (const asso of associationGroups) {
			if (groupNames.has(asso.name)) {
				assoCounts.set(asso.name, (assoCounts.get(asso.name) ?? 0) + 1);
			}
		}

		const joinedMs = Date.parse(user.date_joined);
		if (!Number.isNaN(joinedMs) && joinedMs >= sevenDaysAgoMs) {
			joinedLast7Days++;
		}
	}

	const activeInvitationsCount = invitations.filter((inv) => !isInvitationExpired(inv)).length;

	const recentUsers = [...users]
		.sort((a, b) => Date.parse(b.date_joined) - Date.parse(a.date_joined))
		.slice(0, 10);

	const recentAudit = await listRecentAudit(10);

	const associations = associationGroups.map((g) => ({
		pk: g.pk,
		name: g.name,
		memberCount: assoCounts.get(g.name) ?? 0
	}));

	return {
		stats: {
			totalUsers: users.length,
			activeUsers: activeCount,
			inactiveUsers: users.length - activeCount,
			students: studentsCount,
			cotisants: cotisantsCount,
			joinedLast7Days,
			activeInvitations: activeInvitationsCount
		},
		associations,
		recentUsers,
		recentAudit
	};
};
