import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { AuthentikApiError } from '$lib/server/authentik';
import { PolicyError } from '$lib/server/policy';
import { executeBulkAction } from '$lib/server/service';
import { bulkActionSchema } from '$lib/server/validation';

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.actor) {
		return json({ error: 'Non authentifié.' }, { status: 401 });
	}

	let rawBody: unknown;
	try {
		rawBody = await request.json();
	} catch {
		return json({ error: 'Corps JSON invalide.' }, { status: 400 });
	}

	const parsed = bulkActionSchema.safeParse(rawBody);
	if (!parsed.success) {
		return json(
			{ error: parsed.error.issues[0]?.message ?? 'Paramètres invalides.' },
			{ status: 400 }
		);
	}

	try {
		const result = await executeBulkAction(locals.actor, parsed.data);
		return json(result);
	} catch (err) {
		if (err instanceof PolicyError) {
			return json({ error: err.message }, { status: err.status });
		}
		if (err instanceof AuthentikApiError) {
			return json({ error: err.message }, { status: err.status === 404 ? 404 : 502 });
		}
		return json({ error: "Erreur lors de l'action groupée." }, { status: 500 });
	}
};
