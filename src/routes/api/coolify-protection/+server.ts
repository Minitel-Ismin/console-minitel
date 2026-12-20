import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { protectCoolifyApp } from '$lib/server/service';
import { coolifyProtectSchema } from '$lib/server/validation';
import { applicationErrorResponse, readJson } from '$lib/server/app-errors';

/** Protège par Authentik une appli de Coolify (<appli>.<asso>.<domaine>). */
export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.actor) return json({ error: 'Non authentifié.' }, { status: 401 });
	const body = await readJson(request);
	if (body instanceof Response) return body;
	const parsed = coolifyProtectSchema.safeParse(body);
	if (!parsed.success) {
		return json({ error: parsed.error.issues[0]?.message ?? 'Données invalides.' }, { status: 400 });
	}
	try {
		const application = await protectCoolifyApp(locals.actor, parsed.data);
		return json({ application }, { status: 201 });
	} catch (err) {
		return applicationErrorResponse(err);
	}
};
