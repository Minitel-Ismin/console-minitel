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
}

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
		cacheTtlMs: Number(env.CACHE_TTL_MS || 60_000)
	};
}
