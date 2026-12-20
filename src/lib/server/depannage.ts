import { readFileSync } from 'node:fs';

/**
 * Page « Dépannage » (20/12/2026, décision d'Arthur) : relais vers l'agent
 * de dépannage du cœur qui sert la console (roles/core/depannage.nix du dépôt
 * Nix_OS_Serv_Config), joint sur l'adresse HA avec un jeton monté en fichier.
 * L'agent ne connaît qu'une liste fermée de services par machine.
 */

export interface EtatService {
	nom: string;
	etat: string;
	depuis: string;
}

export interface EtatHote {
	ok: boolean;
	erreur: string | null;
	services: EtatService[];
}

export class DepannageError extends Error {
	constructor(
		message: string,
		readonly status: number
	) {
		super(message);
	}
}

function reglages(env: NodeJS.ProcessEnv = process.env): { url: string; jeton: string | null } {
	const url = (env.DEPANNAGE_URL || 'http://10.250.0.10:5070').replace(/\/+$/, '');
	const fichier = env.DEPANNAGE_TOKEN_FILE || '/run/minitel/depannage-token';
	try {
		return { url, jeton: readFileSync(fichier, 'utf8').trim() || null };
	} catch {
		return { url, jeton: null };
	}
}

async function appel<T>(chemin: string, init: RequestInit, fetchImpl: typeof fetch): Promise<T> {
	const { url, jeton } = reglages();
	if (!jeton) throw new DepannageError('Jeton de dépannage absent de cette copie de la console.', 503);
	let res: Response;
	try {
		res = await fetchImpl(`${url}${chemin}`, {
			...init,
			headers: { ...(init.headers ?? {}), Authorization: `Bearer ${jeton}`, 'Content-Type': 'application/json' },
			signal: AbortSignal.timeout(130_000)
		});
	} catch {
		throw new DepannageError('Agent de dépannage injoignable.', 502);
	}
	const corps = (await res.json().catch(() => ({}))) as { erreur?: string };
	if (!res.ok) throw new DepannageError(corps.erreur || `Erreur HTTP ${res.status}`, res.status);
	return corps as T;
}

export async function lireEtat(fetchImpl: typeof fetch = fetch): Promise<Record<string, EtatHote>> {
	const r = await appel<{ hotes: Record<string, EtatHote> }>('/etat', { method: 'GET' }, fetchImpl);
	return r.hotes;
}

export async function redemarrerService(
	hote: string,
	service: string,
	qui: string,
	fetchImpl: typeof fetch = fetch
): Promise<void> {
	await appel('/redemarrer', { method: 'POST', body: JSON.stringify({ hote, service, qui }) }, fetchImpl);
}

/** Conséquences affichées avant de confirmer un redémarrage. */
export function consequence(hote: string, service: string): string {
	if (service === 'caddy') return `Toutes les adresses servies par ${hote} coupent quelques secondes (la console aussi, si elle passe par ce cœur).`;
	if (service.startsWith('authentik')) return 'Connexions et applis protégées par Authentik indisponibles pendant ~40 s sur ce cœur.';
	if (service === 'nginx' || service === 'phpfpm-nextcloud') return 'Nextcloud indisponible quelques secondes.';
	if (service.startsWith('qbittorrent')) return 'Téléchargements en cours mis en pause le temps du redémarrage.';
	return `${service} indisponible le temps du redémarrage.`;
}
