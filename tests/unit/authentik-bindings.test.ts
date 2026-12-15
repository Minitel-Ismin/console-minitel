import { describe, expect, it } from 'vitest';
import { AuthentikApiError, AuthentikClient } from '../../src/lib/server/authentik';
import { getConfig } from '../../src/lib/server/config';

const config = getConfig({ AUTHENTIK_URL: 'https://auth.example', AUTHENTIK_TOKEN: 'jeton' } as NodeJS.ProcessEnv);

describe('Liaisons d’application (bug PATCH d’Authentik 2026.8)', () => {
	it('renvoie target et le groupe avec la modification', async () => {
		let corps: Record<string, unknown> = {};
		const fetchImpl = (async (_url: string, init?: RequestInit) => {
			corps = JSON.parse(String(init?.body));
			return new Response(JSON.stringify({ pk: 'b1' }), { status: 200 });
		}) as typeof fetch;
		const client = new AuthentikClient(config, fetchImpl);
		await client.updatePolicyBinding(
			{ pk: 'b1', target: 'app-1', group: 'grp-bda', user: null, policy: null },
			{ enabled: false }
		);
		expect(corps).toEqual({ target: 'app-1', group: 'grp-bda', enabled: false });
	});

	it('n’affiche jamais une page HTML d’erreur d’Authentik', async () => {
		const fetchImpl = (async () =>
			new Response('<!DOCTYPE html><html lang="en">…</html>', { status: 500 })) as typeof fetch;
		const client = new AuthentikClient(config, fetchImpl);
		const err = await client
			.updatePolicyBinding({ pk: 'b1', target: 'app-1', group: 'g', user: null, policy: null }, { enabled: true })
			.catch((e: unknown) => e);
		expect(err).toBeInstanceOf(AuthentikApiError);
		expect((err as Error).message).toBe('Erreur Authentik HTTP 500');
	});
});
