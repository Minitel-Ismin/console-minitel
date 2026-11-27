import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { AuthentikApiError } from '$lib/server/authentik';
import { PolicyError } from '$lib/server/policy';
import { modifyGroupMembership } from '$lib/server/service';
import { groupMemberMutationSchema } from '$lib/server/validation';

async function handleMutation(
	groupPk: string,
	request: Request,
	locals: App.Locals,
	operation: 'add' | 'remove'
) {
	if (!locals.actor) {
		return json({ error: 'Non authentifié.' }, { status: 401 });
	}
	if (!groupPk?.trim()) {
		return json({ error: 'Identifiant de groupe manquant.' }, { status: 400 });
	}

	let rawBody: unknown;
	try {
		rawBody = await request.json();
	} catch {
		return json({ error: 'Corps JSON invalide.' }, { status: 400 });
	}

	const parsed = groupMemberMutationSchema.safeParse(rawBody);
	if (!parsed.success) {
		return json(
			{ error: parsed.error.issues[0]?.message ?? 'Données invalides.' },
			{ status: 400 }
		);
	}

	try {
		const result = await modifyGroupMembership(
			locals.actor,
			parsed.data.userPk,
			groupPk,
			operation
		);
		return json(result);
	} catch (err) {
		if (err instanceof PolicyError) {
			return json({ error: err.message }, { status: err.status });
		}
		if (err instanceof AuthentikApiError) {
			return json({ error: err.message }, { status: err.status === 404 ? 404 : 502 });
		}
		return json({ error: 'Erreur lors de la mise à jour du groupe.' }, { status: 500 });
	}
}

export const POST: RequestHandler = async ({ params, request, locals }) =>
	handleMutation(params.id, request, locals, 'add');

export const DELETE: RequestHandler = async ({ params, request, locals }) =>
	handleMutation(params.id, request, locals, 'remove');
