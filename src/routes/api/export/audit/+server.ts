import type { RequestHandler } from './$types';
import { formatAuditAction, formatDateTimeFr, toCsv } from '$lib/domain/format';
import { formatDateYYYYMMDDParis } from '$lib/domain/invitations';
import { listAllAuditLogsForExport } from '$lib/server/audit';

export const GET: RequestHandler = async ({ url }) => {
	const resultParam = url.searchParams.get('result') ?? '';
	const result =
		resultParam === 'ok' || resultParam === 'error' || resultParam === 'denied' ? resultParam : '';

	const rows = await listAllAuditLogsForExport({
		actor: url.searchParams.get('actor') ?? undefined,
		action: url.searchParams.get('action') ?? undefined,
		target: url.searchParams.get('target') ?? undefined,
		result,
		from: url.searchParams.get('from') ?? undefined,
		to: url.searchParams.get('to') ?? undefined
	});

	const csv = toCsv(
		['Date', 'Auteur', 'Identifiant auteur', 'Rôle', 'Action', 'Cible', 'Résultat', 'Détails', 'Erreur'],
		rows.map((entry) => [
			formatDateTimeFr(entry.created_at),
			entry.actor_name,
			entry.actor_username,
			entry.actor_role === 'superadmin' ? 'Super-admin' : 'Admin MINITEL',
			formatAuditAction(entry.action),
			entry.target_label,
			entry.result === 'ok' ? 'Succès' : entry.result === 'denied' ? 'Refusé' : 'Erreur',
			JSON.stringify(entry.details),
			entry.error_message ?? ''
		])
	);

	const filename = `minitel-journal-${formatDateYYYYMMDDParis()}.csv`;
	return new Response(csv, {
		headers: {
			'content-type': 'text/csv; charset=utf-8',
			'content-disposition': `attachment; filename="${filename}"`,
			'cache-control': 'no-store'
		}
	});
};
