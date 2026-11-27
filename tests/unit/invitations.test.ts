import { describe, expect, it } from 'vitest';
import {
	buildInvitationLink,
	computeExpirationIso,
	formatDateYYYYMMDDParis,
	generateInvitationName,
	isInvitationExpired
} from '../../src/lib/domain/invitations';

describe('Invitations (noms, liens, expiration)', () => {
	it('formate la date AAAAMMJJ selon le fuseau Europe/Paris', () => {
		// 23h30 UTC le 31 octobre = 00h30 le 1er novembre à Paris (CET +1)
		const utcLate = new Date('2026-10-31T23:30:00.000Z');
		expect(formatDateYYYYMMDDParis(utcLate)).toBe('20261101');
	});

	it('génère un nom conforme <categorie>-<aaaammjj>-<4 caractères>', () => {
		const fixedNow = new Date('2026-11-27T12:00:00.000Z');
		const deterministicBytes = () => new Uint8Array([0, 1, 2, 3]); // a, b, c, d
		const name = generateInvitationName('BDA', fixedNow, deterministicBytes);
		expect(name).toBe('bda-20261127-abcd');
		expect(name).toMatch(/^[a-z0-9-]+-\d{8}-[a-z0-9]{4}$/);
	});

	it('construit le lien Authentik exact avec ?itoken=<pk>', () => {
		const link = buildInvitationLink(
			'https://auth.minitel.dev/',
			'minitel-invitation-bda',
			'9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d'
		);
		expect(link).toBe(
			'https://auth.minitel.dev/if/flow/minitel-invitation-bda/?itoken=9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d'
		);
	});

	it('calcule les expirations prédéfinies et refuse toute expiration passée ou absente', () => {
		const now = new Date('2026-11-27T12:00:00.000Z');
		expect(computeExpirationIso('24h', undefined, now)).toBe('2026-11-28T12:00:00.000Z');
		expect(computeExpirationIso('3d', undefined, now)).toBe('2026-11-30T12:00:00.000Z');
		expect(computeExpirationIso('7d', undefined, now)).toBe('2026-12-04T12:00:00.000Z');
		expect(computeExpirationIso('30d', undefined, now)).toBe('2026-12-27T12:00:00.000Z');
		expect(computeExpirationIso('custom', '2026-12-15T18:00:00.000Z', now)).toBe(
			'2026-12-15T18:00:00.000Z'
		);

		expect(() => computeExpirationIso('custom', '', now)).toThrow();
		expect(() => computeExpirationIso('custom', '2026-11-20T12:00:00.000Z', now)).toThrow();
	});

	it('détecte les invitations expirées', () => {
		const now = new Date('2026-11-27T12:00:00.000Z');
		expect(isInvitationExpired({ expires: '2026-11-27T11:59:59Z' }, now)).toBe(true);
		expect(isInvitationExpired({ expires: '2026-11-27T12:00:01Z' }, now)).toBe(false);
	});
});
