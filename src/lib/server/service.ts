import QRCode from 'qrcode';
import {
	buildInvitationLink,
	computeExpirationIso,
	generateInvitationName,
	isInvitationExpired,
	type ExpirationPreset
} from '$lib/domain/invitations';
import { deriveInvitationCategories } from '$lib/domain/access';
import type {
	ApplicationSettingsInput,
	AuthActor,
	AuthentikApplication,
	AuthentikInvitation,
	AuthentikPolicyBinding,
	AuthentikUser
} from '$lib/types';
import { INVITATION_FLOW_PREFIX } from '$lib/types';
import { recordAudit } from './audit';
import { getAuthentikClient, type AuthentikClient } from './authentik';
import { getConfig, type AppConfig } from './config';
import {
	PolicyError,
	assertCanChangeAppGroupBinding,
	assertCanManageApplication,
	assertCanManageUser,
	assertCanModifyGroupMembership,
	assertCanToggleUserActive,
	assertCanTriggerRecovery,
	assertCanCreateInvitation,
	assertCanDeleteInvitation,
	assertSafeLaunchUrl,
	isSuperadmin
} from './policy';

export interface ServiceContext {
	client?: AuthentikClient;
	config?: AppConfig;
}

function resolveCtx(ctx?: ServiceContext): { client: AuthentikClient; config: AppConfig } {
	return {
		client: ctx?.client ?? getAuthentikClient(),
		config: ctx?.config ?? getConfig()
	};
}

export async function updateUserAccount(
	actor: AuthActor,
	userPk: number,
	input: {
		name?: string;
		promo?: string;
		cursus?: string;
		is_active?: boolean;
	},
	ctx?: ServiceContext
): Promise<AuthentikUser> {
	const { client, config } = resolveCtx(ctx);
	const target = await client.getUser(userPk);
	const targetLabel = `${target.name || target.username} (${target.username})`;

	const isOnlyActiveToggle =
		input.is_active !== undefined &&
		input.name === undefined &&
		input.promo === undefined &&
		input.cursus === undefined;

	const action = isOnlyActiveToggle
		? input.is_active
			? 'user.reactivate'
			: 'user.deactivate'
		: 'user.update';

	try {
		if (input.is_active !== undefined) {
			assertCanToggleUserActive(actor, target, input.is_active, config);
		} else {
			assertCanManageUser(actor, target, config);
		}
	} catch (err) {
		await recordAudit({
			actor,
			action,
			targetType: 'user',
			targetId: String(target.pk),
			targetLabel,
			details: { requested: input },
			result: 'denied',
			errorMessage: err instanceof Error ? err.message : 'Accès refusé'
		});
		throw err;
	}

	const patch: {
		name?: string;
		is_active?: boolean;
		attributes?: Record<string, unknown>;
	} = {};

	const changes: Record<string, { before: unknown; after: unknown }> = {};

	if (input.name !== undefined && input.name !== target.name) {
		patch.name = input.name;
		changes.name = { before: target.name, after: input.name };
	}

	if (input.is_active !== undefined && input.is_active !== target.is_active) {
		patch.is_active = input.is_active;
		changes.is_active = { before: target.is_active, after: input.is_active };
	}

	if (input.promo !== undefined || input.cursus !== undefined) {
		const mergedAttrs: Record<string, unknown> = { ...(target.attributes ?? {}) };
		if (input.promo !== undefined) {
			const beforePromo = mergedAttrs.promo ?? '';
			if (input.promo === '') {
				delete mergedAttrs.promo;
			} else {
				mergedAttrs.promo = input.promo;
			}
			if (beforePromo !== input.promo) {
				changes.promo = { before: beforePromo, after: input.promo };
			}
		}
		if (input.cursus !== undefined) {
			const beforeCursus = mergedAttrs.cursus ?? '';
			if (input.cursus === '') {
				delete mergedAttrs.cursus;
			} else {
				mergedAttrs.cursus = input.cursus;
			}
			if (beforeCursus !== input.cursus) {
				changes.cursus = { before: beforeCursus, after: input.cursus };
			}
		}
		patch.attributes = mergedAttrs;
	}

	try {
		const updated = await client.updateUser(userPk, patch);
		await recordAudit({
			actor,
			action,
			targetType: 'user',
			targetId: String(target.pk),
			targetLabel,
			details: { changes },
			result: 'ok'
		});
		return updated;
	} catch (err) {
		await recordAudit({
			actor,
			action,
			targetType: 'user',
			targetId: String(target.pk),
			targetLabel,
			details: { changes },
			result: 'error',
			errorMessage: err instanceof Error ? err.message : 'Erreur Authentik'
		});
		throw err;
	}
}

export async function triggerRecoveryForUser(
	actor: AuthActor,
	userPk: number,
	ctx?: ServiceContext
): Promise<{ mode: 'email' } | { mode: 'link'; link: string; fallbackReason?: string }> {
	const { client, config } = resolveCtx(ctx);
	const target = await client.getUser(userPk);
	const targetLabel = `${target.name || target.username} (${target.username})`;

	try {
		assertCanTriggerRecovery(actor, target, config);
	} catch (err) {
		await recordAudit({
			actor,
			action: 'user.recovery_email',
			targetType: 'user',
			targetId: String(target.pk),
			targetLabel,
			result: 'denied',
			errorMessage: err instanceof Error ? err.message : 'Accès refusé'
		});
		throw err;
	}

	try {
		// Lien à copier réservé aux super-admins (audit E-16) : e-mail seulement sinon.
		const result = await client.triggerPasswordRecovery(userPk, { allowLink: isSuperadmin(actor) });
		// On n'enregistre JAMAIS le lien secret de récupération dans le journal d'audit
		await recordAudit({
			actor,
			action: result.mode === 'email' ? 'user.recovery_email' : 'user.recovery_link',
			targetType: 'user',
			targetId: String(target.pk),
			targetLabel,
			details:
				result.mode === 'link'
					? { fallback: true, reason: result.fallbackReason ?? null }
					: { email: target.email },
			result: 'ok'
		});
		return result;
	} catch (err) {
		await recordAudit({
			actor,
			action: 'user.recovery_email',
			targetType: 'user',
			targetId: String(target.pk),
			targetLabel,
			result: 'error',
			errorMessage: err instanceof Error ? err.message : 'Erreur Authentik'
		});
		throw err;
	}
}

export async function modifyGroupMembership(
	actor: AuthActor,
	userPk: number,
	groupPk: string,
	operation: 'add' | 'remove',
	ctx?: ServiceContext
): Promise<{ user: AuthentikUser; groupName: string }> {
	const { client, config } = resolveCtx(ctx);
	const [target, group] = await Promise.all([client.getUser(userPk), client.getGroup(groupPk)]);
	const targetLabel = `${target.name || target.username} (${target.username})`;
	const action = operation === 'add' ? 'group.add_user' : 'group.remove_user';

	try {
		assertCanModifyGroupMembership(actor, target, group, operation, config);
	} catch (err) {
		await recordAudit({
			actor,
			action,
			targetType: 'user',
			targetId: String(target.pk),
			targetLabel,
			details: { groupPk: group.pk, groupName: group.name },
			result: 'denied',
			errorMessage: err instanceof Error ? err.message : 'Accès refusé'
		});
		throw err;
	}

	try {
		if (operation === 'add') {
			await client.addUserToGroup(group.pk, target.pk);
		} else {
			await client.removeUserFromGroup(group.pk, target.pk);
		}
		const updatedUser = await client.getUser(target.pk);
		await recordAudit({
			actor,
			action,
			targetType: 'user',
			targetId: String(target.pk),
			targetLabel,
			details: { groupPk: group.pk, groupName: group.name },
			result: 'ok'
		});
		return { user: updatedUser, groupName: group.name };
	} catch (err) {
		await recordAudit({
			actor,
			action,
			targetType: 'user',
			targetId: String(target.pk),
			targetLabel,
			details: { groupPk: group.pk, groupName: group.name },
			result: 'error',
			errorMessage: err instanceof Error ? err.message : 'Erreur Authentik'
		});
		throw err;
	}
}

export async function executeBulkAction(
	actor: AuthActor,
	input: {
		userPks: number[];
		operation: 'add_group' | 'remove_group' | 'deactivate' | 'reactivate';
		groupPk?: string;
	},
	ctx?: ServiceContext
): Promise<{ processed: number; groupName?: string }> {
	const { client, config } = resolveCtx(ctx);
	const uniquePks = Array.from(new Set(input.userPks));

	const allUsers = await client.listInternalUsers(true);
	const userMap = new Map(allUsers.map((u) => [u.pk, u]));
	const targets: AuthentikUser[] = [];

	for (const pk of uniquePks) {
		const u = userMap.get(pk) ?? (await client.getUser(pk));
		targets.push(u);
	}

	const group =
		input.operation === 'add_group' || input.operation === 'remove_group'
			? await client.getGroup(input.groupPk as string)
			: null;

	const actionName = `bulk.${input.operation}`;
	const targetSummary = `${targets.length} compte${targets.length > 1 ? 's' : ''}`;

	// Pré-vérification intégrale des règles de sécurité avant toute écriture
	try {
		for (const target of targets) {
			if (input.operation === 'add_group' && group) {
				assertCanModifyGroupMembership(actor, target, group, 'add', config);
			} else if (input.operation === 'remove_group' && group) {
				assertCanModifyGroupMembership(actor, target, group, 'remove', config);
			} else if (input.operation === 'deactivate') {
				assertCanToggleUserActive(actor, target, false, config);
			} else if (input.operation === 'reactivate') {
				assertCanToggleUserActive(actor, target, true, config);
			}
		}
	} catch (err) {
		await recordAudit({
			actor,
			action: actionName,
			targetType: 'bulk',
			targetId: uniquePks.join(','),
			targetLabel: group ? `${targetSummary} → ${group.name}` : targetSummary,
			details: {
				userPks: uniquePks,
				usernames: targets.map((t) => t.username),
				groupPk: group?.pk ?? null,
				groupName: group?.name ?? null
			},
			result: 'denied',
			errorMessage: err instanceof Error ? err.message : 'Accès refusé'
		});
		throw err;
	}

	try {
		for (const target of targets) {
			if (input.operation === 'add_group' && group) {
				await client.addUserToGroup(group.pk, target.pk);
			} else if (input.operation === 'remove_group' && group) {
				await client.removeUserFromGroup(group.pk, target.pk);
			} else if (input.operation === 'deactivate') {
				await client.updateUser(target.pk, { is_active: false });
			} else if (input.operation === 'reactivate') {
				await client.updateUser(target.pk, { is_active: true });
			}
		}

		await recordAudit({
			actor,
			action: actionName,
			targetType: 'bulk',
			targetId: uniquePks.join(','),
			targetLabel: group ? `${targetSummary} (${group.name})` : targetSummary,
			details: {
				count: targets.length,
				userPks: uniquePks,
				usernames: targets.map((t) => t.username),
				groupPk: group?.pk ?? null,
				groupName: group?.name ?? null
			},
			result: 'ok'
		});

		return { processed: targets.length, groupName: group?.name };
	} catch (err) {
		await recordAudit({
			actor,
			action: actionName,
			targetType: 'bulk',
			targetId: uniquePks.join(','),
			targetLabel: group ? `${targetSummary} (${group.name})` : targetSummary,
			details: {
				userPks: uniquePks,
				groupName: group?.name ?? null
			},
			result: 'error',
			errorMessage: err instanceof Error ? err.message : 'Erreur Authentik'
		});
		throw err;
	}
}

export async function createInvitationWithQr(
	actor: AuthActor,
	input: {
		categorySlug: string;
		singleUse: boolean;
		preset: ExpirationPreset;
		customExpires?: string;
	},
	ctx?: ServiceContext
): Promise<{
	invitation: AuthentikInvitation;
	link: string;
	qrSvg: string;
	categoryLabel: string;
}> {
	const { client, config } = resolveCtx(ctx);
	const [flows, groups] = await Promise.all([
		client.listInvitationFlows(),
		client.listGroups()
	]);
	const categories = deriveInvitationCategories(flows, groups);
	const category = categories.find(
		(c) => c.slug.toLowerCase() === input.categorySlug.toLowerCase()
	);

	if (!category) {
		throw new PolicyError(
			`Catégorie d'invitation introuvable dans Authentik : « ${input.categorySlug} ».`,
			400
		);
	}

	let expiresIso: string;
	try {
		expiresIso = computeExpirationIso(input.preset, input.customExpires);
	} catch (err) {
		throw new PolicyError(
			err instanceof Error ? err.message : "Date d'expiration invalide.",
			400
		);
	}

	assertCanCreateInvitation(actor, { singleUse: input.singleUse, preset: input.preset, expiresIso });

	const name = generateInvitationName(category.slug);

	try {
		const invitation = await client.createInvitation({
			name,
			flow: category.flowPk,
			single_use: input.singleUse,
			expires: expiresIso,
			fixed_data: {}
		});

		const link = buildInvitationLink(config.authentikPublicUrl, category.flowSlug, invitation.pk);
		const qrSvg = await QRCode.toString(link, {
			type: 'svg',
			margin: 2,
			color: {
				dark: '#0f110f',
				light: '#ffffff'
			}
		});

		await recordAudit({
			actor,
			action: 'invitation.create',
			targetType: 'invitation',
			targetId: invitation.pk,
			targetLabel: `${invitation.name} (${category.label})`,
			details: {
				category: category.slug,
				flowSlug: category.flowSlug,
				singleUse: input.singleUse,
				expires: expiresIso
			},
			result: 'ok'
		});

		return {
			invitation,
			link,
			qrSvg,
			categoryLabel: category.label
		};
	} catch (err) {
		await recordAudit({
			actor,
			action: 'invitation.create',
			targetType: 'invitation',
			targetId: name,
			targetLabel: `${name} (${category.label})`,
			details: { category: category.slug, singleUse: input.singleUse, expires: expiresIso },
			result: 'error',
			errorMessage: err instanceof Error ? err.message : 'Erreur Authentik'
		});
		throw err;
	}
}

export async function deleteInvitationById(
	actor: AuthActor,
	invitationPk: string,
	ctx?: ServiceContext
): Promise<void> {
	const { client } = resolveCtx(ctx);
	const invitations = await client.listInvitations(true);
	const found = invitations.find((i) => i.pk === invitationPk);
	assertCanDeleteInvitation(actor, found);
	const label = found ? found.name : invitationPk;

	try {
		await client.deleteInvitation(invitationPk);
		await recordAudit({
			actor,
			action: 'invitation.delete',
			targetType: 'invitation',
			targetId: invitationPk,
			targetLabel: label,
			details: found ? { flow: found.flow_obj?.slug ?? found.flow } : {},
			result: 'ok'
		});
	} catch (err) {
		await recordAudit({
			actor,
			action: 'invitation.delete',
			targetType: 'invitation',
			targetId: invitationPk,
			targetLabel: label,
			result: 'error',
			errorMessage: err instanceof Error ? err.message : 'Erreur Authentik'
		});
		throw err;
	}
}

export async function cleanupExpiredInvitations(
	actor: AuthActor,
	ctx?: ServiceContext
): Promise<{ deletedCount: number; deletedNames: string[] }> {
	const { client } = resolveCtx(ctx);
	const invitations = await client.listInvitations(true);
	// Seulement les flux d'inscription MINITEL (audit 2026-12).
	const expired = invitations.filter(
		(inv) => isInvitationExpired(inv) && (inv.flow_obj?.slug ?? '').startsWith(INVITATION_FLOW_PREFIX)
	);

	if (expired.length === 0) {
		return { deletedCount: 0, deletedNames: [] };
	}

	const deletedNames: string[] = [];
	try {
		for (const inv of expired) {
			await client.deleteInvitation(inv.pk);
			deletedNames.push(inv.name);
		}
		await recordAudit({
			actor,
			action: 'invitation.cleanup_expired',
			targetType: 'invitation',
			targetId: `expired:${deletedNames.length}`,
			targetLabel: `${deletedNames.length} invitation${deletedNames.length > 1 ? 's' : ''} expirée${deletedNames.length > 1 ? 's' : ''}`,
			details: { count: deletedNames.length, names: deletedNames },
			result: 'ok'
		});
		return { deletedCount: deletedNames.length, deletedNames };
	} catch (err) {
		await recordAudit({
			actor,
			action: 'invitation.cleanup_expired',
			targetType: 'invitation',
			targetId: 'expired',
			targetLabel: 'Nettoyage invitations expirées',
			details: { deletedBeforeError: deletedNames },
			result: 'error',
			errorMessage: err instanceof Error ? err.message : 'Erreur Authentik'
		});
		throw err;
	}
}

// ---------------------------------------------------------------------------
// Applications : réglages d'affichage et groupes autorisés
// ---------------------------------------------------------------------------

/** Exécute une action sur une application en journalisant refus, succès et erreurs. */
async function auditedAppAction<T>(
	actor: AuthActor,
	app: AuthentikApplication,
	action: string,
	details: Record<string, unknown>,
	check: () => void,
	run: () => Promise<T>
): Promise<T> {
	const base = {
		actor,
		action,
		targetType: 'application',
		targetId: app.slug,
		targetLabel: app.name,
		details
	};
	try {
		check();
	} catch (err) {
		await recordAudit({
			...base,
			result: 'denied',
			errorMessage: err instanceof Error ? err.message : 'Accès refusé'
		});
		throw err;
	}
	try {
		const result = await run();
		await recordAudit({ ...base, result: 'ok' });
		return result;
	} catch (err) {
		await recordAudit({
			...base,
			result: 'error',
			errorMessage: err instanceof Error ? err.message : 'Erreur Authentik'
		});
		throw err;
	}
}

export async function updateApplicationSettings(
	actor: AuthActor,
	slug: string,
	input: ApplicationSettingsInput,
	ctx?: ServiceContext
): Promise<AuthentikApplication> {
	const { client } = resolveCtx(ctx);
	const app = await client.getApplication(slug);
	const changes: Record<string, { from: unknown; to: unknown }> = {};
	for (const [key, value] of Object.entries(input)) {
		const before = (app as unknown as Record<string, unknown>)[key];
		if ((before ?? '') !== value) changes[key] = { from: before ?? null, to: value };
	}
	return auditedAppAction(
		actor,
		app,
		'application.update',
		{ changes },
		() => {
			assertCanManageApplication(actor, app);
			assertSafeLaunchUrl((input as { meta_launch_url?: string | null }).meta_launch_url);
		},
		() => client.updateApplication(slug, input)
	);
}

async function loadBindingForApp(
	client: AuthentikClient,
	app: AuthentikApplication,
	bindingPk: string
): Promise<AuthentikPolicyBinding> {
	const binding = await client.getPolicyBinding(bindingPk);
	if (binding.target !== app.pk || !(binding.group || binding.group_obj)) {
		throw new PolicyError('Cette liaison ne correspond pas à un groupe de cette application.', 404);
	}
	return binding;
}

export async function addApplicationGroupBinding(
	actor: AuthActor,
	slug: string,
	input: { groupPk: string; negate: boolean; enabled: boolean; order?: number },
	ctx?: ServiceContext
): Promise<AuthentikPolicyBinding> {
	const { client, config } = resolveCtx(ctx);
	const [app, group] = await Promise.all([client.getApplication(slug), client.getGroup(input.groupPk)]);
	const existing = await client.listPolicyBindingsForTarget(app.pk, true);
	const order =
		input.order ?? existing.reduce((max, b) => Math.max(max, b.order ?? 0), 0) + 10;
	return auditedAppAction(
		actor,
		app,
		'application.bind_group',
		{ groupPk: group.pk, groupName: group.name, negate: input.negate, enabled: input.enabled, order },
		() => {
			assertCanChangeAppGroupBinding(actor, app, group, 'add', input, config);
			if (existing.some((b) => (b.group ?? b.group_obj?.pk) === group.pk)) {
				throw new PolicyError(`Le groupe « ${group.name} » est déjà lié à cette application.`, 409);
			}
		},
		() =>
			client.createGroupBinding({
				target: app.pk,
				group: group.pk,
				order,
				negate: input.negate,
				enabled: input.enabled
			})
	);
}

export async function updateApplicationGroupBinding(
	actor: AuthActor,
	slug: string,
	bindingPk: string,
	patch: { negate?: boolean; enabled?: boolean; order?: number },
	ctx?: ServiceContext
): Promise<AuthentikPolicyBinding> {
	const { client, config } = resolveCtx(ctx);
	const app = await client.getApplication(slug);
	const binding = await loadBindingForApp(client, app, bindingPk);
	const group = await client.getGroup(binding.group ?? binding.group_obj!.pk);
	const actives = (await client.listPolicyBindingsForTarget(app.pk, true)).filter((b) => b.enabled !== false).length;
	return auditedAppAction(
		actor,
		app,
		'application.update_binding',
		{ groupName: group.name, patch },
		() => assertCanChangeAppGroupBinding(actor, app, group, 'update', patch, config, actives),
		() => client.updatePolicyBinding(binding, patch)
	);
}

export async function removeApplicationGroupBinding(
	actor: AuthActor,
	slug: string,
	bindingPk: string,
	ctx?: ServiceContext
): Promise<void> {
	const { client, config } = resolveCtx(ctx);
	const app = await client.getApplication(slug);
	const binding = await loadBindingForApp(client, app, bindingPk);
	const group = await client.getGroup(binding.group ?? binding.group_obj!.pk);
	const actives = (await client.listPolicyBindingsForTarget(app.pk, true)).filter((b) => b.enabled !== false).length;
	await auditedAppAction(
		actor,
		app,
		'application.unbind_group',
		{ groupName: group.name },
		() => assertCanChangeAppGroupBinding(actor, app, group, 'remove', {}, config, actives),
		() => client.deletePolicyBinding(binding.pk)
	);
}

// ---------------------------------------------------------------------------
// Applis de Coolify : protection par Authentik (20/12/2026)
// ---------------------------------------------------------------------------

/** Domaine des applis : celui d'Authentik sans « auth. » (minitel.dev). */
export function coolifyAppDomain(config: Pick<AppConfig, 'authentikUrl'>): string {
	return new URL(config.authentikUrl).hostname.replace(/^auth\./, '');
}

/**
 * Nom complet d'une appli de Coolify servie par le vhost générique de Caddy :
 * <appli>.<asso>.<domaine>, en minuscules. `null` si le nom n'a pas cette forme.
 */
export function parseCoolifyAppHost(
	raw: string,
	domain: string
): { host: string; appli: string; asso: string } | null {
	const host = raw.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '');
	const suffixe = `.${domain}`;
	if (!host.endsWith(suffixe)) return null;
	const m = /^([a-z0-9](?:[a-z0-9-]{0,40}[a-z0-9])?)\.([a-z0-9]{2,20})$/.exec(host.slice(0, -suffixe.length));
	if (!m) return null;
	return { host, appli: m[1], asso: m[2] };
}

/**
 * Protège par Authentik une appli de Coolify (<appli>.<asso>.<domaine>) :
 * fournisseur Proxy (forward_auth), application, groupes autorisés, puis
 * avant-poste intégré. Caddy applique forward_auth à ce nom dans la minute
 * (liste relue depuis Authentik, roles/core/coolify/proxy.nix).
 *
 * Ordre voulu : tant que le fournisseur n'est pas dans l'avant-poste, Caddy
 * refuse l'accès (jamais ouvert à tous) ; les groupes sont liés avant.
 */
export async function protectCoolifyApp(
	actor: AuthActor,
	input: { host: string; groupPks: string[] },
	ctx?: ServiceContext
): Promise<AuthentikApplication> {
	const { client, config } = resolveCtx(ctx);
	const domain = coolifyAppDomain(config);
	const parsed = parseCoolifyAppHost(input.host, domain);
	const label = parsed?.host ?? input.host;
	const base = {
		actor,
		action: 'application.protect_coolify',
		targetType: 'application',
		targetId: parsed ? `coolify-${parsed.appli}-${parsed.asso}` : label,
		targetLabel: label,
		details: { host: label, groupPks: input.groupPks } as Record<string, unknown>
	};
	const refuser = async (message: string, status = 400): Promise<never> => {
		await recordAudit({ ...base, result: 'denied', errorMessage: message });
		throw new PolicyError(message, status);
	};

	if (!parsed) {
		return refuser(`Nom invalide : attendu <appli>.<asso>.${domain} (minuscules, chiffres, tirets).`);
	}
	if (input.groupPks.length === 0) {
		return refuser('Choisissez au moins un groupe autorisé.');
	}
	const groups = await Promise.all(input.groupPks.map((pk) => client.getGroup(pk)));
	const existants = await client.listProxyExternalHosts();
	if (existants.some((h) => h.replace(/^https?:\/\//, '') === parsed.host)) {
		return refuser(`« ${parsed.host} » est déjà protégé par Authentik.`, 409);
	}
	const slug = `coolify-${parsed.appli}-${parsed.asso}`;
	const app = { pk: '', slug, name: `${parsed.appli} (${parsed.asso})` } as AuthentikApplication;
	try {
		assertCanManageApplication(actor, app);
		for (const g of groups) {
			assertCanChangeAppGroupBinding(actor, app, g, 'add', { negate: false, enabled: true }, config);
		}
	} catch (err) {
		return refuser(err instanceof Error ? err.message : 'Accès refusé', 403);
	}

	try {
		const [authorization, invalidation] = await Promise.all([
			client.getFlowPkBySlug('default-provider-authorization-implicit-consent'),
			client.getFlowPkBySlug('default-provider-invalidation-flow')
		]);
		const provider = await client.createProxyProvider({
			name: `Coolify ${parsed.host}`,
			external_host: `https://${parsed.host}`,
			authorization_flow: authorization,
			invalidation_flow: invalidation
		});
		const created = await client.createApplication({
			name: app.name,
			slug,
			provider: provider.pk,
			group: 'Applis Coolify',
			meta_launch_url: `https://${parsed.host}/`,
			open_in_new_tab: true,
			policy_engine_mode: 'any'
		});
		let order = 10;
		for (const g of groups) {
			await client.createGroupBinding({ target: created.pk, group: g.pk, order, negate: false, enabled: true });
			order += 10;
		}
		await client.addProviderToEmbeddedOutpost(provider.pk);
		await recordAudit({
			...base,
			result: 'ok',
			details: { ...base.details, groups: groups.map((g) => g.name), providerPk: provider.pk }
		});
		return created;
	} catch (err) {
		await recordAudit({
			...base,
			result: 'error',
			errorMessage: err instanceof Error ? err.message : 'Erreur Authentik'
		});
		throw err;
	}
}
