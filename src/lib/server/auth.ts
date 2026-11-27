import type { ActorRole, AuthActor } from '$lib/types';
import type { AppConfig } from './config';

export interface AuthResolution {
	status: 'ok' | 'unauthenticated' | 'forbidden';
	actor: AuthActor | null;
	rawGroups: string[];
}

export function parseAuthentikGroups(headerValue: string | null): string[] {
	if (!headerValue) return [];
	return headerValue
		.split('|')
		.map((g) => g.trim())
		.filter(Boolean);
}

export function deriveActorRole(
	groups: string[],
	config: Pick<AppConfig, 'adminGroup' | 'superadminGroup'>
): ActorRole | null {
	if (groups.includes(config.superadminGroup)) {
		return 'superadmin';
	}
	if (groups.includes(config.adminGroup)) {
		return 'admin';
	}
	return null;
}

function buildDevFakeActor(
	config: AppConfig,
	env: NodeJS.ProcessEnv = process.env
): AuthResolution | null {
	// Double garde : jamais actif en production
	if (config.nodeEnv === 'production' || !config.devFakeUser) {
		return null;
	}

	const preset = config.devFakeUser.toLowerCase();
	if (preset === 'none' || preset === 'false' || preset === '0') {
		return null;
	}

	let groups: string[];
	if (env.DEV_FAKE_USER_GROUPS) {
		groups = parseAuthentikGroups(env.DEV_FAKE_USER_GROUPS);
	} else if (preset === 'superadmin') {
		groups = ['etudiants', 'cotisants', config.adminGroup, config.superadminGroup];
	} else if (preset === 'forbidden' || preset === 'student') {
		groups = ['etudiants'];
	} else {
		// Par défaut : admin MINITEL
		groups = ['etudiants', 'cotisants', config.adminGroup];
	}

	const uid = env.DEV_FAKE_USER_UID?.trim() || `dev-${preset}-uid`;
	const username =
		env.DEV_FAKE_USER_USERNAME?.trim() || (preset === 'superadmin' ? 'root.minitel' : 'admin.minitel');
	const name =
		env.DEV_FAKE_USER_NAME?.trim() ||
		(preset === 'superadmin' ? 'Alice Infra (Dev)' : 'Lucas Minitel (Dev)');
	const email = env.DEV_FAKE_USER_EMAIL?.trim() || `${username}@etu.emse.fr`;

	const role = deriveActorRole(groups, config);
	if (!role) {
		return { status: 'forbidden', actor: null, rawGroups: groups };
	}

	return {
		status: 'ok',
		actor: {
			uid,
			username,
			name,
			email,
			groups,
			role,
			isDevSimulated: true
		},
		rawGroups: groups
	};
}

/**
 * Authentifie et autorise une requête à partir des en-têtes `X-Authentik-*`
 * transmis par Caddy (forward_auth). Le rôle est recalculé à chaque requête.
 */
export function resolveActorFromHeaders(
	headers: Headers,
	config: AppConfig,
	env: NodeJS.ProcessEnv = process.env
): AuthResolution {
	const uid = headers.get('x-authentik-uid')?.trim() || '';

	if (!uid) {
		// Si un en-tête X-Authentik-* (autre que uid) est présent, ne pas substituer DEV_FAKE_USER
		const hasAnyAuthentikHeader =
			headers.has('x-authentik-username') ||
			headers.has('x-authentik-groups') ||
			headers.has('x-authentik-email');

		if (!hasAnyAuthentikHeader) {
			const devFallback = buildDevFakeActor(config, env);
			if (devFallback) return devFallback;
		}

		return { status: 'unauthenticated', actor: null, rawGroups: [] };
	}

	const groups = parseAuthentikGroups(headers.get('x-authentik-groups'));
	const role = deriveActorRole(groups, config);

	if (!role) {
		return { status: 'forbidden', actor: null, rawGroups: groups };
	}

	const username = headers.get('x-authentik-username')?.trim() || uid;
	const email = headers.get('x-authentik-email')?.trim() || '';
	const name = headers.get('x-authentik-name')?.trim() || username;

	return {
		status: 'ok',
		actor: {
			uid,
			username,
			email,
			name,
			groups,
			role
		},
		rawGroups: groups
	};
}
