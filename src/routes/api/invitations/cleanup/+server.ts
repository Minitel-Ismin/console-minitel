import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { AuthentikApiError } from '$lib/server/authentik';
import { cleanupExpiredInvitations } from '$lib/server/service';

export const POST: RequestHandler = async ({ locals }) => {
	if (!locals.actor) {
		return json({ error: 'Non authentifié.' }, { status: 401 });
	}

	try {
		const result = await cleanupExpiredInvitations(locals.actor);
		return json(result);
	} catch (err) {
		if (err instanceof AuthentikApiError) {
			return json({ error: err.message }, { status: 502 });
		}
		return json({ error: 'Erreur lors du nettoyage des invitations expirées.' }, { status: 500 });
	}
};
