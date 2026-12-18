import type { PageServerLoad } from './$types';
import { computeApplicationSummaries, isInternalAuthentikGroup } from '$lib/domain/access';
import { getAuthentikClient } from '$lib/server/authentik';
import { getConfig } from '$lib/server/config';
import { canActorManageApplication, canActorManageGroup } from '$lib/server/policy';

export const load: PageServerLoad = async ({ locals }) => {
	const config = getConfig();
	const client = getAuthentikClient();

	// Liaisons demandées en même temps que le reste (elles n'en dépendent pas).
	const [applications, groups, users] = await Promise.all([
		client.listApplications(),
		client.listGroups(),
		client.listInternalUsers(),
		client.listAllBindings()
	]);

	const bindingsByAppPk = await client.listAllApplicationBindings(applications);
	const groupsByPk = new Map(groups.map((g) => [g.pk, g]));

	const summaries = computeApplicationSummaries(
		applications,
		bindingsByAppPk,
		users,
		groupsByPk,
		config.superadminGroup
	).map((s) => ({ ...s, canManage: canActorManageApplication(locals.actor!, s.app) }));

	const bindableGroups = groups
		.filter((g) => !isInternalAuthentikGroup(g.name) && g.name !== 'console-minitel-service')
		.map((g) => ({ pk: g.pk, name: g.name, allowed: canActorManageGroup(locals.actor!, g, config) }))
		.sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }));

	const sections = [
		...new Set(applications.map((a) => a.group?.trim()).filter((g): g is string => Boolean(g)))
	].sort((a, b) => a.localeCompare(b, 'fr'));

	return { summaries, bindableGroups, sections };
};
