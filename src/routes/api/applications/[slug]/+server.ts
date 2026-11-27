import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { updateApplicationSettings } from '$lib/server/service';
import { applicationPatchSchema, isValidAppSlug } from '$lib/server/validation';
import { applicationErrorResponse, readJson } from '$lib/server/app-errors';

export const PATCH: RequestHandler = async ({ params, request, locals }) => {
	if (!locals.actor) return json({ error: 'Non authentifié.' }, { status: 401 });
	if (!isValidAppSlug(params.slug)) return json({ error: 'Application invalide.' }, { status: 400 });
	const body = await readJson(request);
	if (body instanceof Response) return body;
	const parsed = applicationPatchSchema.safeParse(body);
	if (!parsed.success) {
		return json({ error: parsed.error.issues[0]?.message ?? 'Données invalides.' }, { status: 400 });
	}
	try {
		const app = await updateApplicationSettings(locals.actor, params.slug, parsed.data);
		return json({ app });
	} catch (err) {
		return applicationErrorResponse(err);
	}
};
