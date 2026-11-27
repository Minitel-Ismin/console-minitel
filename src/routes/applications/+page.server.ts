import type { PageServerLoad } from './$types';
import { computeApplicationSummaries } from '$lib/domain/access';
import { getAuthentikClient } from '$lib/server/authentik';
import { getConfig } from '$lib/server/config';

export const load: PageServerLoad = async () => {
	const config = getConfig();
	const client = getAuthentikClient();

	const [applications, groups, users] = await Promise.all([
		client.listApplications(),
		client.listGroups(),
		client.listInternalUsers()
	]);

	const bindingsByAppPk = await client.listAllApplicationBindings(applications);
	const groupsByPk = new Map(groups.map((g) => [g.pk, g]));

	const summaries = computeApplicationSummaries(
		applications,
		bindingsByAppPk,
		users,
		groupsByPk,
		config.superadminGroup
	);

	return {
		summaries
	};
};
