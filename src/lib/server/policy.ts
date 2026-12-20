import type {
	AuthActor,
	AuthentikApplication,
	AuthentikGroup,
	AuthentikInvitation,
	AuthentikUser
} from '$lib/types';
import { INVITATION_FLOW_PREFIX } from '$lib/types';
import { isInternalAuthentikGroup, isUserSuperuser } from '$lib/domain/access';
import type { AppConfig } from './config';

export class PolicyError extends Error {
	readonly status: number;

	constructor(message: string, status = 403) {
		super(message);
		this.name = 'PolicyError';
		this.status = status;
	}
}

export type PolicyConfig = Pick<AppConfig, 'adminGroup' | 'superadminGroup' | 'gamesAdminGroup'>;

export function isSuperadmin(actor: AuthActor): boolean {
	return actor.role === 'superadmin';
}

/**
 * Groupes privilégiés hors des groupes d'administration configurés : seuls
 * les super-administrateurs les gèrent (audit 2026-12, E-16). admin-torrent
 * ouvre qBittorrent et les *arr.
 */
export const RESTRICTED_EXTRA_GROUPS = ['admin-torrent'] as const;

export function isRestrictedAdminGroup(
	group: Pick<AuthentikGroup, 'name' | 'is_superuser'>,
	config: PolicyConfig
): boolean {
	return (
		Boolean(group.is_superuser) ||
		group.name === config.superadminGroup ||
		group.name === config.gamesAdminGroup ||
		(RESTRICTED_EXTRA_GROUPS as readonly string[]).includes(group.name)
	);
}

export function isProtectedUser(user: AuthentikUser, config: PolicyConfig): boolean {
	return isUserSuperuser(user, config.superadminGroup);
}

export function isSameAccount(actor: AuthActor, target: Pick<AuthentikUser, 'uid' | 'username'>): boolean {
	if (actor.uid && target.uid && actor.uid === target.uid) {
		return true;
	}
	if (actor.username && target.username) {
		return actor.username.toLowerCase() === target.username.toLowerCase();
	}
	return false;
}

/**
 * Règle : personne ne peut modifier un super-utilisateur ou membre d'admins-infra,
 * sauf un super-admin.
 */
export function assertCanManageUser(
	actor: AuthActor,
	target: AuthentikUser,
	config: PolicyConfig
): void {
	if (isProtectedUser(target, config) && !isSuperadmin(actor)) {
		throw new PolicyError(
			`Action refusée : seul un super-administrateur (${config.superadminGroup}) peut modifier ce compte privilégié.`,
			403
		);
	}
}

/**
 * Règle : désactivation/réactivation.
 * - Un non-superadmin ne peut pas toucher un super-utilisateur / admins-infra.
 * - Personne ne peut désactiver son propre compte (anti-verrouillage).
 */
export function assertCanToggleUserActive(
	actor: AuthActor,
	target: AuthentikUser,
	nextActive: boolean,
	config: PolicyConfig
): void {
	assertCanManageUser(actor, target, config);

	if (!nextActive && isSameAccount(actor, target)) {
		throw new PolicyError(
			'Action refusée : vous ne pouvez pas désactiver votre propre compte.',
			403
		);
	}
}

/**
 * Règle : ajout ou retrait d'un groupe pour un compte.
 * - Interdit sur les groupes internes Authentik (`authentik *`).
 * - Un non-superadmin ne peut pas toucher un compte super-utilisateur / `admins-infra`.
 * - Un non-superadmin ne peut pas toucher les groupes `admins-infra`, `admins-jeux` ou super-utilisateur.
 * - Personne ne peut se retirer soi-même d'`admins-infra` ou de `MINITEL`.
 */
export function assertCanModifyGroupMembership(
	actor: AuthActor,
	target: AuthentikUser,
	group: Pick<AuthentikGroup, 'name' | 'is_superuser'>,
	operation: 'add' | 'remove',
	config: PolicyConfig
): void {
	if (isInternalAuthentikGroup(group.name)) {
		throw new PolicyError(
			`Action refusée : le groupe interne Authentik « ${group.name} » ne peut pas être modifié depuis la console.`,
			403
		);
	}

	assertCanManageUser(actor, target, config);

	if (isRestrictedAdminGroup(group, config) && !isSuperadmin(actor)) {
		throw new PolicyError(
			`Action refusée : seul un super-administrateur peut gérer le groupe « ${group.name} ».`,
			403
		);
	}

	if (
		operation === 'remove' &&
		isSameAccount(actor, target) &&
		(group.name === config.superadminGroup || group.name === config.adminGroup)
	) {
		throw new PolicyError(
			`Action refusée : vous ne pouvez pas vous retirer vous-même du groupe « ${group.name} ».`,
			403
		);
	}
}

/**
 * Vérifie si l'acteur peut voir et manipuler un groupe dans l'interface.
 */
export function canActorManageGroup(
	actor: AuthActor,
	group: Pick<AuthentikGroup, 'name' | 'is_superuser'>,
	config: PolicyConfig
): boolean {
	if (isInternalAuthentikGroup(group.name)) return false;
	if (isRestrictedAdminGroup(group, config) && !isSuperadmin(actor)) return false;
	return true;
}

/** Applications dont seuls les super-administrateurs règlent l'accès et l'affichage. */
export const PROTECTED_APP_SLUGS = ['console', 'coolify'] as const;

/**
 * Liste BLANCHE des applications qu'un admin MINITEL (non super-admin) peut
 * régler : les services destinés aux élèves et aux assos. Tout le reste
 * (Pelican = root sur Isadora, IA, ComfyUI, téléchargements, Coolify,
 * Console, LDAP…) est réservé aux super-administrateurs (audit 2026-12,
 * E-16 : l'ancienne liste noire laissait lier MINITEL à Pelican ou à l'IA).
 */
export const ADMIN_MANAGEABLE_APP_SLUGS = [
	'nextcloud',
	'immich',
	'jellyfin',
	'hedgedoc',
	'wiki',
	'inventaire',
	'retro',
	'pixelwar',
	'bibliotheque',
	'it-tools',
	'scribble',
	'stirling-pdf',
	'seerr',
	'shlink'
] as const;

/**
 * Applis déployées par MINITEL dans Coolify et protégées depuis la console
 * (slug coolify-<appli>-<asso>, 20/12/2026) : réglables par les admins, qui
 * déploient déjà ces applis. Le panneau Coolify lui-même (slug « coolify »)
 * reste réservé aux super-administrateurs.
 */
export const COOLIFY_APP_SLUG = /^coolify-[a-z0-9-]+-[a-z0-9]+$/;

export function isProtectedApplication(app: Pick<AuthentikApplication, 'slug'>): boolean {
	if (COOLIFY_APP_SLUG.test(app.slug)) return false;
	return !(ADMIN_MANAGEABLE_APP_SLUGS as readonly string[]).includes(app.slug);
}

export function canActorManageApplication(
	actor: AuthActor,
	app: Pick<AuthentikApplication, 'slug'>
): boolean {
	return isSuperadmin(actor) || !isProtectedApplication(app);
}

/** Adresse de lancement : https://<nom>.minitel.dev seulement (pas de javascript:, pas d'hôte tiers). */
export function assertSafeLaunchUrl(url: string | null | undefined): void {
	if (url === undefined || url === null || url === '') return;
	let parsed: URL;
	try {
		parsed = new URL(url);
	} catch {
		throw new PolicyError('Adresse de lancement invalide.', 400);
	}
	const host = parsed.hostname.toLowerCase();
	if (parsed.protocol !== 'https:' || !(host === 'minitel.dev' || host.endsWith('.minitel.dev'))) {
		throw new PolicyError('Adresse de lancement refusée : https://…minitel.dev uniquement.', 400);
	}
}

/**
 * Récupération de compte (audit 2026-12, E-16) : jamais sur un compte privilégié
 * ou de service pour un non super-admin, et par e-mail seulement (pas de lien
 * à copier, valable 24 h, qui donnerait la main sur le compte).
 */
export function assertCanTriggerRecovery(
	actor: AuthActor,
	target: AuthentikUser,
	config: PolicyConfig
): void {
	assertCanManageUser(actor, target, config);
	if (isSuperadmin(actor)) return;
	const groups = (target.groups_obj ?? []).map((g) => g.name);
	const privileged =
		groups.some((name) => isRestrictedAdminGroup({ name, is_superuser: false }, config)) ||
		groups.includes(config.adminGroup);
	const service = target.type !== undefined && target.type !== 'internal';
	if (privileged || service) {
		throw new PolicyError(
			'Action refusée : seul un super-administrateur peut lancer la récupération de ce compte (compte privilégié ou de service).',
			403
		);
	}
}

/** Invitations créées par un non super-admin : usage unique, 7 jours au plus. */
export function assertCanCreateInvitation(
	actor: AuthActor,
	input: { singleUse: boolean; preset: string; expiresIso: string }
): void {
	if (isSuperadmin(actor)) return;
	if (!input.singleUse) {
		throw new PolicyError(
			'Action refusée : seul un super-administrateur peut créer une invitation à usages multiples.',
			403
		);
	}
	const max = Date.now() + 7 * 24 * 3600 * 1000 + 60_000;
	if (new Date(input.expiresIso).getTime() > max) {
		throw new PolicyError('Action refusée : une invitation expire au plus tard 7 jours après sa création.', 403);
	}
}

/**
 * Suppression d'une invitation (audit 2026-12) : seulement celles des flux
 * d'inscription MINITEL ; un non super-admin ne touche qu'aux invitations à
 * usage unique (celles qu'il peut créer), jamais aux invitations à usages
 * multiples déjà envoyées, qui doivent continuer à marcher.
 */
export function assertCanDeleteInvitation(
	actor: AuthActor,
	invitation: Pick<AuthentikInvitation, 'single_use' | 'flow_obj'> | undefined
): void {
	if (!invitation) {
		throw new PolicyError('Invitation introuvable.', 404);
	}
	const flowSlug = invitation.flow_obj?.slug ?? '';
	if (!flowSlug.startsWith(INVITATION_FLOW_PREFIX)) {
		throw new PolicyError(
			"Action refusée : cette invitation n'appartient pas à un flux d'inscription MINITEL.",
			403
		);
	}
	if (!isSuperadmin(actor) && !invitation.single_use) {
		throw new PolicyError(
			'Action refusée : seul un super-administrateur peut supprimer une invitation à usages multiples.',
			403
		);
	}
}

/**
 * Règle : réglages d'affichage et liaisons d'une application.
 * - Console et Coolify : super-administrateurs uniquement.
 */
export function assertCanManageApplication(
	actor: AuthActor,
	app: Pick<AuthentikApplication, 'slug' | 'name'>
): void {
	if (!canActorManageApplication(actor, app)) {
		throw new PolicyError(
			`Action refusée : seul un super-administrateur peut régler l'application « ${app.name} ».`,
			403
		);
	}
}

/**
 * Règle : ajouter, modifier ou retirer la liaison d'un groupe à une application.
 * - Groupes internes Authentik interdits.
 * - admins-infra, admins-jeux et groupes super-utilisateur : super-administrateurs uniquement.
 * - Anti-verrouillage : la liaison de MINITEL ou d'admins-infra à la console ne peut
 *   être ni retirée, ni désactivée, ni inversée.
 */
export function assertCanChangeAppGroupBinding(
	actor: AuthActor,
	app: Pick<AuthentikApplication, 'slug' | 'name'>,
	group: Pick<AuthentikGroup, 'name' | 'is_superuser'>,
	change: 'add' | 'update' | 'remove',
	next: { enabled?: boolean; negate?: boolean },
	config: PolicyConfig,
	remainingBindings?: number
): void {
	assertCanManageApplication(actor, app);
	if (isInternalAuthentikGroup(group.name)) {
		throw new PolicyError(
			`Action refusée : le groupe interne Authentik « ${group.name} » ne peut pas être lié depuis la console.`,
			403
		);
	}
	if (isRestrictedAdminGroup(group, config) && !isSuperadmin(actor)) {
		throw new PolicyError(
			`Action refusée : seul un super-administrateur peut lier le groupe « ${group.name} ».`,
			403
		);
	}
	if (!isSuperadmin(actor) && next.negate === true) {
		throw new PolicyError(
			'Action refusée : seul un super-administrateur peut inverser une liaison (negate).',
			403
		);
	}
	if (
		!isSuperadmin(actor) &&
		(change === 'remove' || next.enabled === false) &&
		remainingBindings !== undefined &&
		remainingBindings <= 1
	) {
		throw new PolicyError(
			"Action refusée : retirer la dernière liaison ouvrirait l'application à tous les comptes.",
			403
		);
	}
	const lockout =
		app.slug === 'console' &&
		(group.name === config.adminGroup || group.name === config.superadminGroup) &&
		(change === 'remove' || next.enabled === false || next.negate === true);
	if (lockout) {
		throw new PolicyError(
			`Action refusée : retirer « ${group.name} » de la console couperait l'accès des administrateurs.`,
			403
		);
	}
}
