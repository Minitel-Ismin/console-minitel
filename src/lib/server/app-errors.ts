import { json } from '@sveltejs/kit';
import { AuthentikApiError } from '$lib/server/authentik';
import { PolicyError } from '$lib/server/policy';

export function applicationErrorResponse(err: unknown): Response {
	if (err instanceof PolicyError) {
		return json({ error: err.message }, { status: err.status });
	}
	if (err instanceof AuthentikApiError) {
		if (err.status === 404) return json({ error: 'Application ou liaison introuvable.' }, { status: 404 });
		if (err.status === 400) return json({ error: `Authentik a refusé : ${err.message}` }, { status: 400 });
		if (err.status === 403) {
			return json(
				{ error: 'Le compte de service de la console n’a pas la permission Authentik nécessaire.' },
				{ status: 502 }
			);
		}
		return json({ error: err.message }, { status: 502 });
	}
	return json({ error: 'Erreur lors de la mise à jour de l’application.' }, { status: 500 });
}

export async function readJson(request: Request): Promise<unknown | Response> {
	try {
		return await request.json();
	} catch {
		return json({ error: 'Corps JSON invalide.' }, { status: 400 });
	}
}
