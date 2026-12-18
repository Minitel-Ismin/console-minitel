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

describe('Liaisons de toutes les applications (page Applications)', () => {
	const liaison = (pk: string, target: string) => ({ pk, target, group: null, user: null, policy: null });

	it('une seule requête pour toutes les liaisons, rangées par application', async () => {
		const urls: string[] = [];
		const fetchImpl = (async (url: string) => {
			urls.push(String(url));
			return new Response(
				JSON.stringify({
					pagination: { next: 0 },
					results: [liaison('b1', 'app-1'), liaison('b2', 'app-1'), liaison('b3', 'app-2'), liaison('b4', 'flux-x')]
				}),
				{ status: 200 }
			);
		}) as typeof fetch;
		const client = new AuthentikClient(config, fetchImpl);
		const apps = ['app-1', 'app-2', 'app-3'].map((pk) => ({ pk }) as never);
		const parApp = await client.listAllApplicationBindings(apps);

		expect(urls).toHaveLength(1);
		expect(new URL(urls[0]).searchParams.has('target')).toBe(false);
		expect(parApp.get('app-1')?.map((b) => b.pk)).toEqual(['b1', 'b2']);
		expect(parApp.get('app-2')?.map((b) => b.pk)).toEqual(['b3']);
		expect(parApp.get('app-3')).toEqual([]);
		expect(parApp.has('flux-x')).toBe(false);

		// Les liaisons d'une application sont ensuite servies par le cache.
		expect((await client.listPolicyBindingsForTarget('app-2')).map((b) => b.pk)).toEqual(['b3']);
		expect(urls).toHaveLength(1);
	});
});
