import type { AuthActor, AuthentikApplication, AuthentikGroup, AuthentikUser } from '$lib/types';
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

export function isRestrictedAdminGroup(
	group: Pick<AuthentikGroup, 'name' | 'is_superuser'>,
	config: PolicyConfig
): boolean {
	return (
		Boolean(group.is_superuser) ||
		group.name === config.superadminGroup ||
		group.name === config.gamesAdminGroup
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

export function isProtectedApplication(app: Pick<AuthentikApplication, 'slug'>): boolean {
	return (PROTECTED_APP_SLUGS as readonly string[]).includes(app.slug);
}

export function canActorManageApplication(
	actor: AuthActor,
	app: Pick<AuthentikApplication, 'slug'>
): boolean {
	return isSuperadmin(actor) || !isProtectedApplication(app);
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
	config: PolicyConfig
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
