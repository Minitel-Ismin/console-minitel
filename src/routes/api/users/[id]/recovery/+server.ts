import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { AuthentikApiError } from '$lib/server/authentik';
import { PolicyError } from '$lib/server/policy';
import { triggerRecoveryForUser } from '$lib/server/service';
import { parsePositiveIntId } from '$lib/server/validation';

export const POST: RequestHandler = async ({ params, locals }) => {
	if (!locals.actor) {
		return json({ error: 'Non authentifié.' }, { status: 401 });
	}

	const userPk = parsePositiveIntId(params.id);
	if (!userPk) {
		return json({ error: 'Identifiant utilisateur invalide.' }, { status: 400 });
	}

	try {
		const result = await triggerRecoveryForUser(locals.actor, userPk);
		return json(result);
	} catch (err) {
		if (err instanceof PolicyError) {
			return json({ error: err.message }, { status: err.status });
		}
		if (err instanceof AuthentikApiError) {
			return json({ error: err.message }, { status: err.status === 404 ? 404 : 502 });
		}
		return json(
			{ error: 'Impossible de lancer la réinitialisation du mot de passe.' },
			{ status: 500 }
		);
	}
};
