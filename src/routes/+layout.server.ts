import type { LayoutServerLoad } from './$types';
import { getConfig } from '$lib/server/config';

export const load: LayoutServerLoad = async ({ locals }) => {
	const config = getConfig();
	return {
		actor: locals.actor!,
		publicConfig: {
			authentikPublicUrl: config.authentikPublicUrl,
			adminGroup: config.adminGroup,
			superadminGroup: config.superadminGroup,
			gamesAdminGroup: config.gamesAdminGroup
		}
	};
};
