import type { AuthentikInvitation, InvitationCategory } from '$lib/types';
import { INVITATION_FLOW_PREFIX } from '$lib/types';

const SLUG_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

/**
 * Formate une date en `AAAAMMJJ` dans le fuseau horaire `Europe/Paris`.
 */
export function formatDateYYYYMMDDParis(date: Date = new Date()): string {
	const parts = new Intl.DateTimeFormat('en-CA', {
		timeZone: 'Europe/Paris',
		year: 'numeric',
		month: '2-digit',
		day: '2-digit'
	}).formatToParts(date);

	const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
	const month = parts.find((p) => p.type === 'month')?.value ?? '01';
	const day = parts.find((p) => p.type === 'day')?.value ?? '01';
	return `${year}${month}${day}`;
}

/**
 * Génère un suffixe aléatoire de `length` caractères [a-z0-9].
 */
export function randomSlugSuffix(length = 4, randomBytes?: (n: number) => Uint8Array): string {
	const bytes = randomBytes
		? randomBytes(length)
		: crypto.getRandomValues(new Uint8Array(length));
	let out = '';
	for (let i = 0; i < length; i++) {
		out += SLUG_ALPHABET[bytes[i] % SLUG_ALPHABET.length];
	}
	return out;
}

/**
 * Génère le nom normalisé d'une invitation : `<categorie>-<aaaammjj>-<4 caractères>`.
 */
export function generateInvitationName(
	categorySlug: string,
	now: Date = new Date(),
	randomBytes?: (n: number) => Uint8Array
): string {
	const cleanCategory = categorySlug
		.normalize('NFD')
		.replace(/\p{Diacritic}/gu, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '');

	const datePart = formatDateYYYYMMDDParis(now);
	const suffix = randomSlugSuffix(4, randomBytes);
	return `${cleanCategory || 'invite'}-${datePart}-${suffix}`;
}

/**
 * Construit le lien d'inscription Authentik pour une invitation :
 * `https://auth.minitel.dev/if/flow/<slug-du-flux>/?itoken=<pk>`
 */
export function buildInvitationLink(
	authentikPublicUrl: string,
	flowSlug: string,
	invitationPk: string
): string {
	const base = authentikPublicUrl.replace(/\/+$/, '');
	const cleanFlow = encodeURIComponent(flowSlug);
	const cleanToken = encodeURIComponent(invitationPk);
	return `${base}/if/flow/${cleanFlow}/?itoken=${cleanToken}`;
}

/**
 * Déduit la catégorie lisible d'une invitation à partir de son flux.
 */
export function resolveInvitationCategory(
	invitation: AuthentikInvitation,
	categories: InvitationCategory[]
): { slug: string; label: string; flowSlug: string | null } {
	const flowSlug = invitation.flow_obj?.slug ?? null;
	if (flowSlug) {
		const found = categories.find((c) => c.flowSlug === flowSlug);
		if (found) {
			return { slug: found.slug, label: found.label, flowSlug };
		}
		if (flowSlug.startsWith(INVITATION_FLOW_PREFIX)) {
			const slug = flowSlug.slice(INVITATION_FLOW_PREFIX.length);
			return { slug, label: slug, flowSlug };
		}
	}

	if (invitation.flow) {
		const byPk = categories.find((c) => c.flowPk === invitation.flow);
		if (byPk) {
			return { slug: byPk.slug, label: byPk.label, flowSlug: byPk.flowSlug };
		}
	}

	return {
		slug: 'inconnu',
		label: invitation.flow_obj?.title || invitation.flow_obj?.name || 'Flux inconnu',
		flowSlug
	};
}

export function isInvitationExpired(invitation: Pick<AuthentikInvitation, 'expires'>, now: Date = new Date()): boolean {
	if (!invitation.expires) return false;
	const expTime = Date.parse(invitation.expires);
	if (Number.isNaN(expTime)) return false;
	return expTime <= now.getTime();
}

export type ExpirationPreset = '24h' | '3d' | '7d' | '30d' | 'custom';

/**
 * Calcule la date ISO d'expiration à partir d'un préréglage ou d'une date libre.
 * Refuse toute expiration absente ou passée.
 */
export function computeExpirationIso(
	preset: ExpirationPreset,
	customDateTime?: string,
	now: Date = new Date()
): string {
	const nowMs = now.getTime();
	const hour = 60 * 60 * 1000;
	const day = 24 * hour;

	let targetMs: number;
	switch (preset) {
		case '24h':
			targetMs = nowMs + 24 * hour;
			break;
		case '3d':
			targetMs = nowMs + 3 * day;
			break;
		case '7d':
			targetMs = nowMs + 7 * day;
			break;
		case '30d':
			targetMs = nowMs + 30 * day;
			break;
		case 'custom': {
			if (!customDateTime?.trim()) {
				throw new Error("Une date d'expiration est obligatoire.");
			}
			targetMs = Date.parse(customDateTime);
			if (Number.isNaN(targetMs)) {
				throw new Error("Date d'expiration invalide.");
			}
			break;
		}
		default:
			throw new Error("Durée d'expiration inconnue.");
	}

	if (targetMs <= nowMs) {
		throw new Error("La date d'expiration doit être dans le futur.");
	}

	return new Date(targetMs).toISOString();
}
