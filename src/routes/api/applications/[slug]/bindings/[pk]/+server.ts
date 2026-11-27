import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import {
	removeApplicationGroupBinding,
	updateApplicationGroupBinding
} from '$lib/server/service';
import { appBindingPatchSchema, isValidAppSlug, isValidBindingPk } from '$lib/server/validation';
import { applicationErrorResponse, readJson } from '$lib/server/app-errors';

function invalid(params: { slug: string; pk: string }): Response | null {
	if (!isValidAppSlug(params.slug)) return json({ error: 'Application invalide.' }, { status: 400 });
	if (!isValidBindingPk(params.pk)) return json({ error: 'Liaison invalide.' }, { status: 400 });
	return null;
}

export const PATCH: RequestHandler = async ({ params, request, locals }) => {
	if (!locals.actor) return json({ error: 'Non authentifié.' }, { status: 401 });
	const bad = invalid(params);
	if (bad) return bad;
	const body = await readJson(request);
	if (body instanceof Response) return body;
	const parsed = appBindingPatchSchema.safeParse(body);
	if (!parsed.success) {
		return json({ error: parsed.error.issues[0]?.message ?? 'Données invalides.' }, { status: 400 });
	}
	try {
		const binding = await updateApplicationGroupBinding(locals.actor, params.slug, params.pk, parsed.data);
		return json({ binding });
	} catch (err) {
		return applicationErrorResponse(err);
	}
};

export const DELETE: RequestHandler = async ({ params, locals }) => {
	if (!locals.actor) return json({ error: 'Non authentifié.' }, { status: 401 });
	const bad = invalid(params);
	if (bad) return bad;
	try {
		await removeApplicationGroupBinding(locals.actor, params.slug, params.pk);
		return json({ ok: true });
	} catch (err) {
		return applicationErrorResponse(err);
	}
};
