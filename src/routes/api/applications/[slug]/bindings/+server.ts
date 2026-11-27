import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { addApplicationGroupBinding } from '$lib/server/service';
import { appBindingCreateSchema, isValidAppSlug } from '$lib/server/validation';
import { applicationErrorResponse, readJson } from '$lib/server/app-errors';

export const POST: RequestHandler = async ({ params, request, locals }) => {
	if (!locals.actor) return json({ error: 'Non authentifié.' }, { status: 401 });
	if (!isValidAppSlug(params.slug)) return json({ error: 'Application invalide.' }, { status: 400 });
	const body = await readJson(request);
	if (body instanceof Response) return body;
	const parsed = appBindingCreateSchema.safeParse(body);
	if (!parsed.success) {
		return json({ error: parsed.error.issues[0]?.message ?? 'Données invalides.' }, { status: 400 });
	}
	try {
		const binding = await addApplicationGroupBinding(locals.actor, params.slug, parsed.data);
		return json({ binding }, { status: 201 });
	} catch (err) {
		return applicationErrorResponse(err);
	}
};
