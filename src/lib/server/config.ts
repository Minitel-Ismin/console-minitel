import { resolve } from 'node:path';

export interface AppConfig {
	authentikUrl: string;
	authentikPublicUrl: string;
	authentikToken: string;
	authentikEmailStage: string | null;
	adminGroup: string;
	superadminGroup: string;
	gamesAdminGroup: string;
	dataDir: string;
	nodeEnv: string;
	devFakeUser: string | null;
	cacheTtlMs: number;
	/** Origine publique de la console (ORIGIN), obligatoire en production. */
	origin: string | null;
	/**
	 * Secret posé par Caddy dans `X-Minitel-Proxy` (audit S-7) : sans lui, les
	 * en-têtes `X-Authentik-*` ne sont pas crus. Obligatoire en production.
	 */
	proxySecret: string | null;
}

export class ConfigError extends Error {}

export function getConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
	const authentikUrl = (env.AUTHENTIK_URL || 'https://auth.minitel.dev').replace(/\/+$/, '');
	const authentikPublicUrl = (env.AUTHENTIK_PUBLIC_URL || authentikUrl).replace(/\/+$/, '');
	const nodeEnv = env.NODE_ENV || 'development';
	const isProduction = nodeEnv === 'production';

	return {
		authentikUrl,
		authentikPublicUrl,
		authentikToken: env.AUTHENTIK_TOKEN || '',
		authentikEmailStage: env.AUTHENTIK_EMAIL_STAGE?.trim() || null,
		adminGroup: env.ADMIN_GROUP?.trim() || 'MINITEL',
		superadminGroup: env.SUPERADMIN_GROUP?.trim() || 'admins-infra',
		gamesAdminGroup: env.GAMES_ADMIN_GROUP?.trim() || 'admins-jeux',
		dataDir: resolve(env.DATA_DIR?.trim() || './data'),
		nodeEnv,
		// DEV_FAKE_USER est strictement ignoré en production
		devFakeUser: isProduction ? null : env.DEV_FAKE_USER?.trim() || null,
		cacheTtlMs: Number(env.CACHE_TTL_MS || 60_000),
		origin: env.ORIGIN?.trim().replace(/\/+$/, '') || null,
		proxySecret: env.PROXY_SECRET?.trim() || null
	};
}

/**
 * Réglages sans lesquels la console refuse de servir en production (audit
 * 2026-12) : ORIGIN (sinon l'origine se déduit d'en-têtes) et PROXY_SECRET
 * (sinon toute machine qui joint le conteneur se dit super-admin).
 */
export function assertProductionConfig(config: AppConfig): void {
	if (config.nodeEnv !== 'production') return;
	const missing: string[] = [];
	if (!config.origin) missing.push('ORIGIN');
	if (!config.proxySecret || config.proxySecret.length < 32) missing.push('PROXY_SECRET (32 caractères au moins)');
	if (!config.authentikToken) missing.push('AUTHENTIK_TOKEN');
	if (missing.length > 0) {
		throw new ConfigError(`Configuration incomplète : ${missing.join(', ')}.`);
	}
}
