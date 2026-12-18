import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import {
	categorizeGroup,
	computeEffectiveAccess,
	deriveAssociationGroups,
	filterVisibleGroups
} from '$lib/domain/access';
import { listAuditForUser } from '$lib/server/audit';
import { AuthentikApiError, getAuthentikClient } from '$lib/server/authentik';
import { getConfig } from '$lib/server/config';
import { isProtectedUser, isSameAccount } from '$lib/server/policy';
import { parsePositiveIntId } from '$lib/server/validation';

export const load: PageServerLoad = async ({ params, locals }) => {
	const actor = locals.actor!;
	const config = getConfig();
	const userPk = parsePositiveIntId(params.id);
	if (!userPk) {
		throw error(400, 'Identifiant de compte invalide.');
	}

	const client = getAuthentikClient();
	let user;
	try {
		user = await client.getUser(userPk);
	} catch (err) {
		if (err instanceof AuthentikApiError && err.status === 404) {
			throw error(404, 'Compte introuvable dans Authentik.');
		}
		throw error(502, 'Impossible de charger ce compte depuis Authentik.');
	}

	const [groups, flows, applications] = await Promise.all([
		client.listGroups(),
		client.listInvitationFlows(),
		client.listApplications(),
		client.listAllBindings()
	]);
	const bindingsByAppPk = await client.listAllApplicationBindings(applications);
	const groupsByPk = new Map(groups.map((g) => [g.pk, g]));

	const associationGroups = deriveAssociationGroups(flows, groups);
	const associationNames = new Set(associationGroups.map((g) => g.name));
	const visibleGroups = filterVisibleGroups(groups);

	const userGroupPks = new Set(user.groups ?? []);
	const userGroupNames = new Set((user.groups_obj ?? []).map((g) => g.name));
	const isSelf = isSameAccount(actor, user);
	const targetProtected = isProtectedUser(user, config);
	const canEdit = actor.role === 'superadmin' || !targetProtected;

	const groupItems = visibleGroups
		.map((g) => {
			const category = categorizeGroup(g, associationNames, config);
			const isMember = userGroupPks.has(g.pk) || userGroupNames.has(g.name);
			const selfLocked =
				isSelf &&
				isMember &&
				(g.name === config.adminGroup || g.name === config.superadminGroup);
			return {
				pk: g.pk,
				name: g.name,
				is_superuser: g.is_superuser,
				category,
				isMember,
				selfLocked
			};
		})
		.filter((g) => g.category !== 'admin' || actor.role === 'superadmin')
		.sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }));

	const effectiveAccess = computeEffectiveAccess(
		user,
		applications,
		bindingsByAppPk,
		groupsByPk,
		config.superadminGroup
	);

	const auditHistory = await listAuditForUser(user.pk, 50);

	return {
		user,
		isSelf,
		targetProtected,
		canEdit,
		groupsBySection: {
			status: groupItems.filter((g) => g.category === 'status'),
			associations: groupItems.filter((g) => g.category === 'association'),
			admin: groupItems.filter((g) => g.category === 'admin'),
			other: groupItems.filter((g) => g.category === 'other')
		},
		effectiveAccess,
		auditHistory
	};
};
