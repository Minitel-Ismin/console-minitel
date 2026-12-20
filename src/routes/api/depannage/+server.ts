import { json } from '@sveltejs/kit';
import { z } from 'zod';
import type { RequestHandler } from './$types';
import { recordAudit } from '$lib/server/audit';
import { DepannageError, redemarrerService } from '$lib/server/depannage';
import { readJson } from '$lib/server/app-errors';

const schema = z.object({
	hote: z.string().regex(/^[a-z0-9-]{1,32}$/),
	service: z.string().regex(/^[a-z0-9@._-]{1,80}$/)
});

/** Redémarre un service de la liste fermée d'une machine (admins-infra). */
export const POST: RequestHandler = async ({ request, locals }) => {
	const actor = locals.actor;
	if (!actor) return json({ error: 'Non authentifié.' }, { status: 401 });
	const body = await readJson(request);
	if (body instanceof Response) return body;
	const parsed = schema.safeParse(body);
	if (!parsed.success) return json({ error: 'Machine ou service invalide.' }, { status: 400 });
	const { hote, service } = parsed.data;
	const base = {
		actor,
		action: 'depannage.restart',
		targetType: 'service',
		targetId: `${hote}/${service}`,
		targetLabel: `${service} sur ${hote}`,
		details: { hote, service }
	};
	if (actor.role !== 'superadmin') {
		await recordAudit({ ...base, result: 'denied', errorMessage: 'Réservé aux super-administrateurs' });
		return json({ error: 'Dépannage réservé aux super-administrateurs (admins-infra).' }, { status: 403 });
	}
	const qui = /^[A-Za-z0-9._-]{1,64}$/.test(actor.username) ? actor.username : 'console';
	try {
		await redemarrerService(hote, service, qui);
		await recordAudit({ ...base, result: 'ok' });
		return json({ ok: true });
	} catch (err) {
		const message = err instanceof DepannageError ? err.message : 'Erreur du dépannage.';
		await recordAudit({ ...base, result: 'error', errorMessage: message });
		return json({ error: message }, { status: err instanceof DepannageError ? err.status : 500 });
	}
};
