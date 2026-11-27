import type { AuthentikUser, UserFilterOptions } from '$lib/types';
import { INTERNAL_GROUP_PREFIX } from '$lib/types';

/**
 * Normalise une chaîne pour la recherche tolérante :
 * décomposition NFD, suppression des diacritiques, minuscules, espaces réduits.
 */
export function normalizeText(input: string): string {
	return input
		.normalize('NFD')
		.replace(/\p{Diacritic}/gu, '')
		.toLowerCase()
		.trim();
}

/**
 * Découpe une chaîne normalisée en jetons (mots alphanumériques).
 */
export function tokenize(input: string): string[] {
	const normalized = normalizeText(input);
	if (!normalized) return [];
	return normalized.split(/[\s\-_.'’@/+:,;()]+/).filter(Boolean);
}

/**
 * Distance de Damerau-Levenshtein (Optimal String Alignment) :
 * gère insertions, suppressions, substitutions et transpositions adjacentes (coût 1).
 */
export function damerauLevenshtein(a: string, b: string): number {
	const lenA = a.length;
	const lenB = b.length;
	if (lenA === 0) return lenB;
	if (lenB === 0) return lenA;
	if (a === b) return 0;

	const d: number[][] = Array.from({ length: lenA + 1 }, () => new Array<number>(lenB + 1).fill(0));

	for (let i = 0; i <= lenA; i++) d[i][0] = i;
	for (let j = 0; j <= lenB; j++) d[0][j] = j;

	for (let i = 1; i <= lenA; i++) {
		for (let j = 1; j <= lenB; j++) {
			const cost = a[i - 1] === b[j - 1] ? 0 : 1;
			let val = Math.min(
				d[i - 1][j] + 1, // suppression
				d[i][j - 1] + 1, // insertion
				d[i - 1][j - 1] + cost // substitution
			);
			if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
				val = Math.min(val, d[i - 2][j - 2] + 1); // transposition adjacente
			}
			d[i][j] = val;
		}
	}

	return d[lenA][lenB];
}

/**
 * Seuil de distance toléré selon la longueur du terme recherché :
 * - 1 jusqu'à 4 caractères inclus
 * - 2 au-delà de 4 caractères
 */
export function maxFuzzyDistance(token: string): number {
	return token.length <= 4 ? 1 : 2;
}

/**
 * Calcule le meilleur score (plus petit = plus proche, null = pas de correspondance)
 * entre un jeton de requête et un jeton candidat.
 */
function scoreTokenMatch(queryToken: string, candidateToken: string, weightMultiplier: number): number | null {
	if (!candidateToken) return null;

	// Correspondance exacte
	if (queryToken === candidateToken) {
		return 0 * weightMultiplier;
	}

	// Préfixe exact
	if (candidateToken.startsWith(queryToken)) {
		const ratioPenalty = (candidateToken.length - queryToken.length) / Math.max(candidateToken.length, 1);
		return (0.15 + ratioPenalty * 0.25) * weightMultiplier;
	}

	// Sous-chaîne exacte (utile pour e-mails, promos, etc.)
	if (queryToken.length >= 2 && candidateToken.includes(queryToken)) {
		return 0.45 * weightMultiplier;
	}

	// Pour les requêtes d'un seul caractère, pas de distance floue sur n'importe quel mot
	if (queryToken.length <= 1) {
		return null;
	}

	const maxDist = maxFuzzyDistance(queryToken);

	// Distance de Damerau-Levenshtein sur le mot entier
	if (Math.abs(queryToken.length - candidateToken.length) <= maxDist) {
		const dist = damerauLevenshtein(queryToken, candidateToken);
		if (dist <= maxDist) {
			// Ne pas autoriser 1 faute sur un jeton de 2 caractères qui matcherait trop largement si 1 seule lettre reste
			if (queryToken.length === 2 && dist >= 1 && candidateToken.length !== 2) {
				// seulement transposition exacte pour longueur 2 (ex: "li" vs "il")
				if (queryToken[0] !== candidateToken[1] || queryToken[1] !== candidateToken[0]) {
					return null;
				}
			}
			return (1 + dist * 1.2) * weightMultiplier;
		}
	}

	// Distance floue sur un préfixe du mot candidat (ex. "marc" tape "mrac" pour "marcel")
	if (queryToken.length >= 3 && candidateToken.length > queryToken.length) {
		const prefix = candidateToken.slice(0, queryToken.length);
		const dist = damerauLevenshtein(queryToken, prefix);
		if (dist <= Math.min(maxDist, 1)) {
			return (1.6 + dist) * weightMultiplier;
		}
	}

	return null;
}

interface SearchableField {
	text: string;
	tokens: string[];
	weight: number; // plus bas = plus prioritaire
}

function extractUserFields(user: AuthentikUser): SearchableField[] {
	const promo = typeof user.attributes?.promo === 'string' ? user.attributes.promo : '';
	const cursus = typeof user.attributes?.cursus === 'string' ? user.attributes.cursus : '';
	const groups = (user.groups_obj ?? [])
		.map((g) => g.name)
		.filter((name) => !name.startsWith(INTERNAL_GROUP_PREFIX))
		.join(' ');

	const rawFields: Array<{ raw: string; weight: number }> = [
		{ raw: user.name || '', weight: 1.0 },
		{ raw: user.username || '', weight: 1.05 },
		{ raw: user.email || '', weight: 1.2 },
		{ raw: promo, weight: 1.3 },
		{ raw: cursus, weight: 1.35 },
		{ raw: groups, weight: 1.4 }
	];

	return rawFields
		.filter((f) => f.raw.length > 0)
		.map((f) => ({
			text: normalizeText(f.raw),
			tokens: tokenize(f.raw),
			weight: f.weight
		}));
}

/**
 * Calcule un score de proximité entre une requête et un compte.
 * Retourne `null` si le compte ne correspond pas à tous les mots de la requête.
 * Plus le score est bas, meilleur est le classement.
 */
export function scoreUserSearch(user: AuthentikUser, query: string): number | null {
	const normalizedQuery = normalizeText(query);
	if (!normalizedQuery) return 0;

	const queryTokens = tokenize(query);
	if (queryTokens.length === 0) return 0;

	const fields = extractUserFields(user);
	if (fields.length === 0) return null;

	// Bonus si la requête complète correspond exactement ou en préfixe au nom/username/email
	let fullFieldBonus = 0;
	for (const field of fields) {
		if (field.text === normalizedQuery) {
			fullFieldBonus = -1.0;
			break;
		}
		if (field.text.startsWith(normalizedQuery)) {
			fullFieldBonus = Math.min(fullFieldBonus, -0.4);
		}
	}

	let totalScore = 0;
	for (const qToken of queryTokens) {
		let bestForToken: number | null = null;
		for (const field of fields) {
			for (const cToken of field.tokens) {
				const candidateScore = scoreTokenMatch(qToken, cToken, field.weight);
				if (candidateScore !== null && (bestForToken === null || candidateScore < bestForToken)) {
					bestForToken = candidateScore;
				}
			}
			// Vérifier aussi sur le texte complet normalisé (ex. email complet)
			if (field.text.includes(qToken) && qToken.length >= 2) {
				const subScore = (field.text === qToken ? 0 : 0.4) * field.weight;
				if (bestForToken === null || subScore < bestForToken) {
					bestForToken = subScore;
				}
			}
		}
		if (bestForToken === null) {
			return null;
		}
		totalScore += bestForToken;
	}

	return totalScore / queryTokens.length + fullFieldBonus;
}

/**
 * Recherche tolérante et classement par proximité sur une liste de comptes.
 */
export function searchUsers(users: AuthentikUser[], query: string): AuthentikUser[] {
	const trimmed = query.trim();
	if (!trimmed) {
		return [...users].sort(compareUsersAlphabetically);
	}

	const scored: Array<{ user: AuthentikUser; score: number }> = [];
	for (const user of users) {
		const score = scoreUserSearch(user, trimmed);
		if (score !== null) {
			scored.push({ user, score });
		}
	}

	scored.sort((a, b) => {
		if (Math.abs(a.score - b.score) > 1e-6) {
			return a.score - b.score;
		}
		return compareUsersAlphabetically(a.user, b.user);
	});

	return scored.map((entry) => entry.user);
}

export function compareUsersAlphabetically(a: AuthentikUser, b: AuthentikUser): number {
	const nameA = (a.name || a.username || '').toLowerCase();
	const nameB = (b.name || b.username || '').toLowerCase();
	const cmp = nameA.localeCompare(nameB, 'fr', { sensitivity: 'base' });
	if (cmp !== 0) return cmp;
	return a.username.localeCompare(b.username, 'fr', { sensitivity: 'base' });
}

/**
 * Applique les filtres combinables (groupes, promo, cursus, état, sans asso, non cotisant)
 * puis la recherche tolérante classée par proximité.
 */
export function filterAndSearchUsers(
	users: AuthentikUser[],
	filters: UserFilterOptions,
	associationGroupNames: Set<string>
): AuthentikUser[] {
	const requiredGroups = (filters.groups ?? []).map((g) => g.trim()).filter(Boolean);
	const promoFilter = filters.promo?.trim() ?? '';
	const cursusFilter = filters.cursus?.trim() ?? '';
	const statusFilter = filters.status ?? 'all';

	const filtered = users.filter((user) => {
		if (statusFilter === 'active' && !user.is_active) return false;
		if (statusFilter === 'inactive' && user.is_active) return false;

		const userGroupNames = new Set((user.groups_obj ?? []).map((g) => g.name));

		if (requiredGroups.length > 0) {
			for (const reqGroup of requiredGroups) {
				if (!userGroupNames.has(reqGroup)) return false;
			}
		}

		if (promoFilter) {
			const userPromo = typeof user.attributes?.promo === 'string' ? user.attributes.promo : '';
			if (userPromo.toLowerCase() !== promoFilter.toLowerCase()) return false;
		}

		if (cursusFilter) {
			const userCursus = typeof user.attributes?.cursus === 'string' ? user.attributes.cursus : '';
			if (normalizeText(userCursus) !== normalizeText(cursusFilter)) return false;
		}

		if (filters.nonCotisant) {
			if (userGroupNames.has('cotisants')) return false;
		}

		if (filters.noAsso) {
			for (const groupName of userGroupNames) {
				if (associationGroupNames.has(groupName)) return false;
			}
		}

		return true;
	});

	return searchUsers(filtered, filters.search ?? '');
}
