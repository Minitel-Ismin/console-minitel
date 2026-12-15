import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { AuthentikApiError } from '$lib/server/authentik';
import { PolicyError } from '$lib/server/policy';
import { deleteInvitationById } from '$lib/server/service';

export const DELETE: RequestHandler = async ({ params, locals }) => {
	if (!locals.actor) {
		return json({ error: 'Non authentifié.' }, { status: 401 });
	}
	if (!params.id?.trim()) {
		return json({ error: "Identifiant d'invitation manquant." }, { status: 400 });
	}

	try {
		await deleteInvitationById(locals.actor, params.id);
		return json({ deleted: true });
	} catch (err) {
		if (err instanceof PolicyError) {
			return json({ error: err.message }, { status: err.status });
		}
		if (err instanceof AuthentikApiError) {
			return json({ error: err.message }, { status: err.status === 404 ? 404 : 502 });
		}
		return json({ error: "Impossible de supprimer l'invitation." }, { status: 500 });
	}
};
