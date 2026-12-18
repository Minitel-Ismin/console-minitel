import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthentikClient } from '../../src/lib/server/authentik';
import { getConfig } from '../../src/lib/server/config';

const config = getConfig({
	AUTHENTIK_URL: 'https://auth.example',
	AUTHENTIK_TOKEN: 'jeton',
	CACHE_TTL_MS: '60000'
} as NodeJS.ProcessEnv);

/** Faux Authentik : groupes nommés d'après le numéro de l'appel. */
function fauxAuthentik() {
	let appels = 0;
	let liberer: (() => void) | null = null;
	let bloquer = false;
	const fetchImpl = (async () => {
		const n = ++appels;
		if (bloquer) await new Promise<void>((r) => (liberer = r));
		return new Response(
			JSON.stringify({ pagination: { next: 0 }, results: [{ pk: `g${n}`, name: `appel ${n}` }] }),
			{ status: 200 }
		);
	}) as typeof fetch;
	return {
		fetchImpl,
		appels: () => appels,
		bloquer: (b: boolean) => (bloquer = b),
		liberer: () => liberer?.()
	};
}

const noms = (gs: Array<{ name: string }>) => gs.map((g) => g.name);

describe('cache du client Authentik', () => {
	afterEach(() => vi.useRealTimers());

	it('sert la liste périmée tout de suite et la rafraîchit en arrière-plan', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		const f = fauxAuthentik();
		const client = new AuthentikClient(config, f.fetchImpl);
		expect(noms(await client.listGroups())).toEqual(['appel 1']);

		vi.setSystemTime(Date.now() + 2 * 60_000); // périmée, mais de moins de 15 min
		f.bloquer(true);
		expect(noms(await client.listGroups())).toEqual(['appel 1']); // sans attendre
		expect(f.appels()).toBe(2); // rafraîchissement lancé
		expect(noms(await client.listGroups())).toEqual(['appel 1']); // un seul en cours
		expect(f.appels()).toBe(2);
		f.liberer();
		await vi.waitFor(async () => expect(noms(await client.listGroups())).toEqual(['appel 2']));
	});

	it('attend des données neuves au-delà de 15 minutes', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		const f = fauxAuthentik();
		const client = new AuthentikClient(config, f.fetchImpl);
		await client.listGroups();
		vi.setSystemTime(Date.now() + 60_000 + 15 * 60_000 + 1);
		expect(noms(await client.listGroups())).toEqual(['appel 2']);
	});

	it('après une modification par la console, attend des données neuves', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		const f = fauxAuthentik();
		const client = new AuthentikClient(config, f.fetchImpl);
		await client.listGroups();
		vi.setSystemTime(Date.now() + 2 * 60_000);
		f.bloquer(true);
		await client.listGroups(); // rafraîchissement (appel 2) bloqué en cours
		client.invalidateCache('groups');
		f.bloquer(false);
		expect(noms(await client.listGroups())).toEqual(['appel 3']);
		f.liberer(); // l'ancien rafraîchissement finit : il ne doit rien écraser
		await new Promise((r) => setTimeout(r, 0));
		expect(noms(await client.listGroups())).toEqual(['appel 3']);
	});

	it('partage une requête entre appels simultanés', async () => {
		const f = fauxAuthentik();
		const client = new AuthentikClient(config, f.fetchImpl);
		const [a, b] = await Promise.all([client.listGroups(), client.listGroups()]);
		expect(noms(a)).toEqual(['appel 1']);
		expect(noms(b)).toEqual(['appel 1']);
		expect(f.appels()).toBe(1);
	});
});
