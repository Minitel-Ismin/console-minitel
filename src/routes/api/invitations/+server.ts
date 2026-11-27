import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { deriveInvitationCategories } from '$lib/domain/access';
import { AuthentikApiError, getAuthentikClient } from '$lib/server/authentik';
import { PolicyError } from '$lib/server/policy';
import { createInvitationWithQr } from '$lib/server/service';
import { createInvitationSchema } from '$lib/server/validation';

export const GET: RequestHandler = async () => {
	const client = getAuthentikClient();
	const [invitations, flows, groups] = await Promise.all([
		client.listInvitations(),
		client.listInvitationFlows(),
		client.listGroups()
	]);
	const categories = deriveInvitationCategories(flows, groups);
	return json({ invitations, categories });
};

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

	const parsed = createInvitationSchema.safeParse(rawBody);
	if (!parsed.success) {
		return json(
			{ error: parsed.error.issues[0]?.message ?? 'Paramètres invalides.' },
			{ status: 400 }
		);
	}

	try {
		const result = await createInvitationWithQr(locals.actor, parsed.data);
		return json(result, { status: 201 });
	} catch (err) {
		if (err instanceof PolicyError) {
			return json({ error: err.message }, { status: err.status });
		}
		if (err instanceof AuthentikApiError) {
			return json({ error: err.message }, { status: 502 });
		}
		return json({ error: "Impossible de créer l'invitation." }, { status: 500 });
	}
};
