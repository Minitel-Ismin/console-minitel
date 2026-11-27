import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { AuthentikApiError, getAuthentikClient } from '$lib/server/authentik';
import { PolicyError } from '$lib/server/policy';
import { updateUserAccount } from '$lib/server/service';
import { parsePositiveIntId, userPatchSchema } from '$lib/server/validation';

export const GET: RequestHandler = async ({ params }) => {
	const userPk = parsePositiveIntId(params.id);
	if (!userPk) {
		return json({ error: 'Identifiant utilisateur invalide.' }, { status: 400 });
	}
	try {
		const user = await getAuthentikClient().getUser(userPk);
		return json({ user });
	} catch (err) {
		if (err instanceof AuthentikApiError) {
			return json({ error: err.message }, { status: err.status === 404 ? 404 : 502 });
		}
		return json({ error: 'Erreur interne.' }, { status: 500 });
	}
};

export const PATCH: RequestHandler = async ({ params, request, locals }) => {
	if (!locals.actor) {
		return json({ error: 'Non authentifié.' }, { status: 401 });
	}

	const userPk = parsePositiveIntId(params.id);
	if (!userPk) {
		return json({ error: 'Identifiant utilisateur invalide.' }, { status: 400 });
	}

	let rawBody: unknown;
	try {
		rawBody = await request.json();
	} catch {
		return json({ error: 'Corps JSON invalide.' }, { status: 400 });
	}

	const parsed = userPatchSchema.safeParse(rawBody);
	if (!parsed.success) {
		return json(
			{ error: parsed.error.issues[0]?.message ?? 'Données invalides.' },
			{ status: 400 }
		);
	}

	try {
		const user = await updateUserAccount(locals.actor, userPk, parsed.data);
		return json({ user });
	} catch (err) {
		if (err instanceof PolicyError) {
			return json({ error: err.message }, { status: err.status });
		}
		if (err instanceof AuthentikApiError) {
			return json({ error: err.message }, { status: err.status === 404 ? 404 : 502 });
		}
		return json({ error: 'Erreur lors de la mise à jour du compte.' }, { status: 500 });
	}
};
