import type {
	ApplicationAccessSummary,
	AuthentikApplication,
	AuthentikFlow,
	AuthentikGroup,
	AuthentikPolicyBinding,
	AuthentikUser,
	EffectiveAppAccess,
	GroupCategoryKind,
	InvitationCategory
} from '$lib/types';
import { INTERNAL_GROUP_PREFIX, INVITATION_FLOW_PREFIX } from '$lib/types';

export interface GroupRoleConfig {
	superadminGroup: string;
	gamesAdminGroup: string;
}

export function isInternalAuthentikGroup(groupName: string): boolean {
	return groupName.startsWith(INTERNAL_GROUP_PREFIX) || groupName === 'console-minitel-service';
}

export function filterVisibleGroups<T extends { name: string }>(groups: T[]): T[] {
	return groups.filter((g) => !isInternalAuthentikGroup(g.name));
}

/**
 * Déduit dynamiquement les catégories d'invitation et les associations à partir
 * des flux Authentik dont le slug commence par `minitel-invitation-`.
 *
 * Règle : une association = un groupe ayant un flux `minitel-invitation-<nom en minuscules>`
 * et qui n'est ni `etudiants` ni `cotisants`.
 */
export function deriveInvitationCategories(
	flows: AuthentikFlow[],
	groups: AuthentikGroup[]
): InvitationCategory[] {
	const visibleGroups = filterVisibleGroups(groups);
	const groupByLowerName = new Map<string, AuthentikGroup>();
	for (const group of visibleGroups) {
		groupByLowerName.set(group.name.toLowerCase(), group);
	}

	const categories: InvitationCategory[] = [];

	for (const flow of flows) {
		if (!flow.slug.startsWith(INVITATION_FLOW_PREFIX)) continue;
		const slug = flow.slug.slice(INVITATION_FLOW_PREFIX.length).toLowerCase();
		if (!slug) continue;

		if (slug === 'etudiant' || slug === 'etudiants') {
			const group = groupByLowerName.get('etudiants') ?? null;
			categories.push({
				slug,
				flowPk: flow.pk,
				flowSlug: flow.slug,
				label: 'Étudiant',
				kind: 'status',
				groupName: group?.name ?? 'etudiants',
				groupPk: group?.pk ?? null
			});
			continue;
		}

		if (slug === 'cotisant' || slug === 'cotisants') {
			const group = groupByLowerName.get('cotisants') ?? null;
			categories.push({
				slug,
				flowPk: flow.pk,
				flowSlug: flow.slug,
				label: 'Cotisant',
				kind: 'status',
				groupName: group?.name ?? 'cotisants',
				groupPk: group?.pk ?? null
			});
			continue;
		}

		const matchingGroup = groupByLowerName.get(slug) ?? null;
		const label = matchingGroup
			? matchingGroup.name
			: flow.title?.trim() || slug.toUpperCase();

		categories.push({
			slug,
			flowPk: flow.pk,
			flowSlug: flow.slug,
			label,
			kind: 'association',
			groupName: matchingGroup?.name ?? null,
			groupPk: matchingGroup?.pk ?? null
		});
	}

	// Tri stable : Étudiant, Cotisant, puis associations par ordre alphabétique
	categories.sort((a, b) => {
		if (a.kind !== b.kind) return a.kind === 'status' ? -1 : 1;
		if (a.kind === 'status') {
			if (a.slug.startsWith('etudiant')) return -1;
			if (b.slug.startsWith('etudiant')) return 1;
		}
		return a.label.localeCompare(b.label, 'fr', { sensitivity: 'base' });
	});

	return categories;
}

/**
 * Retourne l'ensemble des noms exacts des groupes « association ».
 */
export function deriveAssociationGroups(
	flows: AuthentikFlow[],
	groups: AuthentikGroup[]
): AuthentikGroup[] {
	const categories = deriveInvitationCategories(flows, groups);
	const assoGroupNames = new Set(
		categories
			.filter((c) => c.kind === 'association' && c.groupName)
			.map((c) => c.groupName as string)
	);

	return filterVisibleGroups(groups)
		.filter((g) => assoGroupNames.has(g.name))
		.sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }));
}

export function categorizeGroup(
	group: Pick<AuthentikGroup, 'name' | 'is_superuser'>,
	associationNames: Set<string>,
	config: GroupRoleConfig
): GroupCategoryKind {
	if (group.name === 'etudiants' || group.name === 'cotisants') {
		return 'status';
	}
	if (
		group.is_superuser ||
		group.name === config.superadminGroup ||
		group.name === config.gamesAdminGroup
	) {
		return 'admin';
	}
	if (associationNames.has(group.name)) {
		return 'association';
	}
	return 'other';
}

export function isUserSuperuser(user: AuthentikUser, superadminGroup = 'admins-infra'): boolean {
	if (user.is_superuser) return true;
	return (user.groups_obj ?? []).some((g) => g.is_superuser || g.name === superadminGroup);
}

/**
 * Calcule les accès effectifs d'un compte aux applications Authentik
 * à partir des liaisons de politique (`policies/bindings`).
 *
 * Règle : le droit d'ouvrir une appli = être dans un des groupes liés à l'appli
 * (ou respecter les liaisons actives), ou être super-utilisateur.
 */
export function computeEffectiveAccess(
	user: AuthentikUser,
	applications: AuthentikApplication[],
	bindingsByAppPk: Map<string, AuthentikPolicyBinding[]>,
	groupsByPk?: Map<string, AuthentikGroup>,
	superadminGroup = 'admins-infra'
): EffectiveAppAccess[] {
	const userGroupPks = new Set(user.groups ?? []);
	const userGroupNames = new Set((user.groups_obj ?? []).map((g) => g.name));
	const userIsSuper = isUserSuperuser(user, superadminGroup);

	const results: EffectiveAppAccess[] = [];

	for (const app of applications) {
		const rawBindings = bindingsByAppPk.get(app.pk) ?? [];
		const enabledBindings = rawBindings.filter((b) => b.enabled !== false);

		const groupBindings = enabledBindings.filter((b) => Boolean(b.group || b.group_obj));
		const userBindings = enabledBindings.filter((b) => b.user !== null && b.user !== undefined);
		const policyBindings = enabledBindings.filter(
			(b) => Boolean(b.policy) && !b.group && !b.group_obj && b.user == null
		);

		const hasCustomPolicies = policyBindings.length > 0;
		const unrestricted = enabledBindings.length === 0;

		const viaGroups: string[] = [];
		let negatedOut = false;

		for (const binding of groupBindings) {
			const boundGroupPk = binding.group ?? binding.group_obj?.pk ?? null;
			const boundGroupName =
				binding.group_obj?.name ?? (boundGroupPk ? groupsByPk?.get(boundGroupPk)?.name : null) ?? null;

			const inGroup =
				(boundGroupPk !== null && userGroupPks.has(boundGroupPk)) ||
				(boundGroupName !== null && userGroupNames.has(boundGroupName));

			if (binding.negate) {
				if (inGroup) {
					negatedOut = true;
				}
			} else if (inGroup && boundGroupName) {
				if (!viaGroups.includes(boundGroupName)) {
					viaGroups.push(boundGroupName);
				}
			}
		}

		// Liaison directe par utilisateur (rare mais supportée par Authentik)
		for (const binding of userBindings) {
			if (binding.user === user.pk) {
				if (binding.negate) {
					negatedOut = true;
				} else if (!viaGroups.includes('liaison directe')) {
					viaGroups.push('liaison directe');
				}
			}
		}

		const mode = app.policy_engine_mode ?? 'any';
		let matchedByBinding = false;

		if (unrestricted) {
			matchedByBinding = true;
		} else if (groupBindings.length > 0 || userBindings.length > 0) {
			const positiveBindingsCount =
				groupBindings.filter((b) => !b.negate).length + userBindings.filter((b) => !b.negate).length;

			if (mode === 'all') {
				matchedByBinding = !negatedOut && viaGroups.length >= positiveBindingsCount && positiveBindingsCount > 0;
			} else {
				matchedByBinding = viaGroups.length > 0;
			}
		}

		let wouldHaveAccess = matchedByBinding;
		if (!wouldHaveAccess && userIsSuper) {
			wouldHaveAccess = true;
			if (userGroupNames.has(superadminGroup)) {
				viaGroups.push(`${superadminGroup} (super-utilisateur)`);
			} else {
				viaGroups.push('super-utilisateur');
			}
		}

		if (wouldHaveAccess) {
			results.push({
				app,
				hasAccess: user.is_active,
				suspended: !user.is_active,
				viaGroups,
				unrestricted,
				hasCustomPolicies
			});
		}
	}

	results.sort((a, b) => a.app.name.localeCompare(b.app.name, 'fr', { sensitivity: 'base' }));
	return results;
}

/**
 * Calcule le résumé d'accès par application (groupes liés + nombre d'utilisateurs autorisés).
 */
export function computeApplicationSummaries(
	applications: AuthentikApplication[],
	bindingsByAppPk: Map<string, AuthentikPolicyBinding[]>,
	users: AuthentikUser[],
	groupsByPk?: Map<string, AuthentikGroup>,
	superadminGroup = 'admins-infra'
): ApplicationAccessSummary[] {
	const summaries: ApplicationAccessSummary[] = [];

	const accessByAppPk = new Map<
		string,
		Array<{ pk: number; name: string; username: string; is_active: boolean; viaGroups: string[] }>
	>();

	for (const app of applications) {
		accessByAppPk.set(app.pk, []);
	}

	for (const user of users) {
		const userAccess = computeEffectiveAccess(
			user,
			applications,
			bindingsByAppPk,
			groupsByPk,
			superadminGroup
		);
		for (const item of userAccess) {
			accessByAppPk.get(item.app.pk)?.push({
				pk: user.pk,
				name: user.name || user.username,
				username: user.username,
				is_active: user.is_active,
				viaGroups: item.viaGroups
			});
		}
	}

	for (const app of applications) {
		const rawBindings = bindingsByAppPk.get(app.pk) ?? [];
		const enabledBindings = rawBindings.filter((b) => b.enabled !== false);
		const boundGroups = enabledBindings
			.filter((b) => Boolean(b.group || b.group_obj))
			.map((b) => {
				const pk = b.group ?? b.group_obj?.pk ?? '';
				const name = b.group_obj?.name ?? groupsByPk?.get(pk)?.name ?? pk;
				return { pk, name, negate: Boolean(b.negate) };
			})
			.filter((g) => !isInternalAuthentikGroup(g.name));

		const groupBindings = rawBindings
			.filter((b) => Boolean(b.group || b.group_obj))
			.map((b) => {
				const groupPk = b.group ?? b.group_obj?.pk ?? '';
				return {
					pk: b.pk,
					groupPk,
					name: b.group_obj?.name ?? groupsByPk?.get(groupPk)?.name ?? groupPk,
					negate: Boolean(b.negate),
					enabled: b.enabled !== false,
					order: b.order ?? 0
				};
			})
			.filter((g) => !isInternalAuthentikGroup(g.name))
			.sort((a, b) => a.order - b.order);

		const hasCustomPolicies = enabledBindings.some(
			(b) => Boolean(b.policy) && !b.group && !b.group_obj && b.user == null
		);
		const unrestricted = enabledBindings.length === 0;
		const authorized = accessByAppPk.get(app.pk) ?? [];
		const activeAuthorizedCount = authorized.filter((u) => u.is_active).length;

		summaries.push({
			app,
			groupBindings,
			boundGroups,
			hasCustomPolicies,
			unrestricted,
			authorizedCount: authorized.length,
			activeAuthorizedCount,
			sampleUsers: authorized.sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }))
		});
	}

	summaries.sort((a, b) => a.app.name.localeCompare(b.app.name, 'fr', { sensitivity: 'base' }));
	return summaries;
}
