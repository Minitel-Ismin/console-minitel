import { describe, expect, it } from 'vitest';
import { consequence } from '../../src/lib/server/depannage';

describe('Dépannage : conséquences annoncées', () => {
	it('prévient pour Caddy et Authentik', () => {
		expect(consequence('sakura', 'caddy')).toMatch(/coupent/);
		expect(consequence('sakura', 'authentik-worker')).toMatch(/40 s/);
		expect(consequence('victoria', 'jellyfin')).toBe('jellyfin indisponible le temps du redémarrage.');
	});
});
