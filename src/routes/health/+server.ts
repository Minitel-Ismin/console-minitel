import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { checkAuditDbHealth } from '$lib/server/audit';

export const GET: RequestHandler = async () => {
	const dbOk = await checkAuditDbHealth();
	return json(
		{
			status: dbOk ? 'ok' : 'degraded',
			db: dbOk ? 'ok' : 'error',
			timestamp: new Date().toISOString()
		},
		{
			status: dbOk ? 200 : 503,
			headers: { 'cache-control': 'no-store' }
		}
	);
};
