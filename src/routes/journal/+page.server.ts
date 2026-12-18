import type { PageServerLoad } from './$types';
import { AUDIT_ACTION_LABELS } from '$lib/domain/format';
import { listDistinctAuditActions, queryAuditLogs } from '$lib/server/audit';

export const load: PageServerLoad = async ({ url }) => {
	const actor = url.searchParams.get('actor') ?? '';
	const action = url.searchParams.get('action') ?? '';
	const target = url.searchParams.get('target') ?? '';
	const resultParam = url.searchParams.get('result') ?? '';
	const result =
		resultParam === 'ok' || resultParam === 'error' || resultParam === 'denied' ? resultParam : '';
	const from = url.searchParams.get('from') ?? '';
	const to = url.searchParams.get('to') ?? '';
	const page = Math.max(1, Number.parseInt(url.searchParams.get('page') ?? '1', 10) || 1);

	const data = await queryAuditLogs({
		actor,
		action,
		target,
		result,
		from,
		to,
		page,
		pageSize: 50
	});

	const distinctActions = Array.from(
		new Set([...Object.keys(AUDIT_ACTION_LABELS), ...(await listDistinctAuditActions())])
	).sort();

	return {
		...data,
		availableActions: distinctActions,
		filters: {
			actor,
			action,
			target,
			result,
			from,
			to
		}
	};
};
