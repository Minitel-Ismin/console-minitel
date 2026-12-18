import type {
	AuthentikApplication,
	AuthentikEmailStage,
	AuthentikFlow,
	AuthentikGroup,
	AuthentikInvitation,
	AuthentikPaginatedResponse,
	AuthentikPolicyBinding,
	AuthentikProviderSummary,
	AuthentikUser,
	ApplicationSettingsInput,
	AuthentikUserAttributes
} from '$lib/types';
import { INVITATION_FLOW_PREFIX } from '$lib/types';
import type { AppConfig } from './config';
import { getConfig } from './config';

export class AuthentikApiError extends Error {
	readonly status: number;
	readonly body: unknown;

	constructor(message: string, status: number, body?: unknown) {
		super(message);
		this.name = 'AuthentikApiError';
		this.status = status;
		this.body = body;
	}
}

interface CacheEntry<T> {
	value: T;
	expiresAt: number;
}

export class AuthentikClient {
	private readonly baseUrl: string;
	private readonly token: string;
	private readonly emailStageConfig: string | null;
	private readonly ttlMs: number;
	private readonly cache = new Map<string, CacheEntry<unknown>>();
	private readonly fetchImpl: typeof fetch;

	constructor(config: AppConfig, fetchImpl: typeof fetch = fetch) {
		this.baseUrl = `${config.authentikUrl.replace(/\/+$/, '')}/api/v3`;
		this.token = config.authentikToken;
		this.emailStageConfig = config.authentikEmailStage;
		this.ttlMs = config.cacheTtlMs;
		this.fetchImpl = fetchImpl;
	}

	private getCached<T>(key: string): T | null {
		const entry = this.cache.get(key);
		if (!entry) return null;
		if (Date.now() > entry.expiresAt) {
			this.cache.delete(key);
			return null;
		}
		return entry.value as T;
	}

	private setCached<T>(key: string, value: T): T {
		if (this.ttlMs > 0) {
			this.cache.set(key, { value, expiresAt: Date.now() + this.ttlMs });
		}
		return value;
	}

	invalidateCache(scope: 'users' | 'groups' | 'invitations' | 'apps' | 'all' = 'all'): void {
		if (scope === 'all') {
			this.cache.clear();
			return;
		}
		for (const key of this.cache.keys()) {
			if (scope === 'users' && (key.startsWith('users') || key.startsWith('groups'))) {
				this.cache.delete(key);
			} else if (scope === 'groups' && (key.startsWith('groups') || key.startsWith('users'))) {
				this.cache.delete(key);
			} else if (scope === 'invitations' && key.startsWith('invitations')) {
				this.cache.delete(key);
			} else if (scope === 'apps' && (key.startsWith('apps') || key.startsWith('bindings'))) {
				this.cache.delete(key);
			}
		}
	}

	private async request<T>(
		path: string,
		init: RequestInit = {},
		query?: Record<string, string | number | boolean | undefined>
	): Promise<T> {
		const url = new URL(`${this.baseUrl}${path.startsWith('/') ? path : `/${path}`}`);
		if (query) {
			for (const [k, v] of Object.entries(query)) {
				if (v !== undefined && v !== '') {
					url.searchParams.set(k, String(v));
				}
			}
		}

		const headers = new Headers(init.headers);
		headers.set('Accept', 'application/json');
		if (this.token) {
			headers.set('Authorization', `Bearer ${this.token}`);
		}
		if (init.body && !headers.has('Content-Type')) {
			headers.set('Content-Type', 'application/json');
		}

		let response: Response;
		try {
			response = await this.fetchImpl(url.toString(), {
				...init,
				headers
			});
		} catch (err) {
			throw new AuthentikApiError(
				`Impossible de joindre Authentik (${err instanceof Error ? err.message : 'erreur réseau'}).`,
				502
			);
		}

		if (response.status === 204) {
			return undefined as T;
		}

		const text = await response.text();
		let parsed: unknown = null;
		if (text) {
			try {
				parsed = JSON.parse(text);
			} catch {
				parsed = text;
			}
		}

		if (!response.ok) {
			const detail =
				typeof parsed === 'object' && parsed !== null && 'detail' in parsed
					? String((parsed as { detail: unknown }).detail)
					: typeof parsed === 'string' && parsed.trim() && !/^\s*</.test(parsed)
						? parsed.slice(0, 240)
						: `Erreur Authentik HTTP ${response.status}`;
			throw new AuthentikApiError(detail, response.status, parsed);
		}

		return parsed as T;
	}

	private async fetchAllPages<T>(
		path: string,
		query: Record<string, string | number | boolean | undefined> = {},
		pageSize = 200
	): Promise<T[]> {
		const results: T[] = [];
		let page = 1;
		const maxPages = 100;

		while (page <= maxPages) {
			const payload = await this.request<AuthentikPaginatedResponse<T>>(path, {}, {
				...query,
				page,
				page_size: pageSize
			});

			if (Array.isArray(payload.results)) {
				results.push(...payload.results);
			}

			const next = payload.pagination?.next;
			if (!next || next <= page) {
				break;
			}
			page = next;
		}

		return results;
	}

	async listInternalUsers(forceRefresh = false): Promise<AuthentikUser[]> {
		const key = 'users:internal';
		if (!forceRefresh) {
			const cached = this.getCached<AuthentikUser[]>(key);
			if (cached) return cached;
		}

		const users = await this.fetchAllPages<AuthentikUser>('/core/users/', {
			type: 'internal',
			include_groups: true
		});

		// Filtre défensif : exclure AnonymousUser et tout compte non-internal
		const cleaned = users.filter(
			(u) => u.type === 'internal' && u.username !== 'AnonymousUser'
		);

		return this.setCached(key, cleaned);
	}

	/**
	 * Groupes actuels d'un compte, lus sans cache (audit 2026-12 : un retrait
	 * de MINITEL doit valoir tout de suite, sans attendre la fin de la session
	 * de l'avant-poste). `null` si le compte est introuvable ou désactivé.
	 */
	async getLiveGroupNames(username: string): Promise<string[] | null> {
		const page = await this.request<AuthentikPaginatedResponse<AuthentikUser>>('/core/users/', {}, {
			username,
			include_groups: true
		});
		const user = page.results.find((u) => u.username === username);
		if (!user || !user.is_active) return null;
		return (user.groups_obj ?? []).map((g) => g.name);
	}

	async getUser(pk: number): Promise<AuthentikUser> {
		return this.request<AuthentikUser>(`/core/users/${pk}/`);
	}

	async updateUser(
		pk: number,
		patch: {
			name?: string;
			is_active?: boolean;
			attributes?: AuthentikUserAttributes;
		}
	): Promise<AuthentikUser> {
		const updated = await this.request<AuthentikUser>(`/core/users/${pk}/`, {
			method: 'PATCH',
			body: JSON.stringify(patch)
		});
		this.invalidateCache('users');
		return updated;
	}

	async listGroups(forceRefresh = false): Promise<AuthentikGroup[]> {
		const key = 'groups:all';
		if (!forceRefresh) {
			const cached = this.getCached<AuthentikGroup[]>(key);
			if (cached) return cached;
		}

		const groups = await this.fetchAllPages<AuthentikGroup>('/core/groups/', {
			include_users: false
		});
		return this.setCached(key, groups);
	}

	async getGroup(groupPk: string): Promise<AuthentikGroup> {
		const cached = this.getCached<AuthentikGroup[]>('groups:all');
		const found = cached?.find((g) => g.pk === groupPk);
		if (found) return found;
		return this.request<AuthentikGroup>(`/core/groups/${encodeURIComponent(groupPk)}/`);
	}

	async addUserToGroup(groupPk: string, userPk: number): Promise<void> {
		await this.request<void>(`/core/groups/${encodeURIComponent(groupPk)}/add_user/`, {
			method: 'POST',
			body: JSON.stringify({ pk: userPk })
		});
		this.invalidateCache('groups');
	}

	async removeUserFromGroup(groupPk: string, userPk: number): Promise<void> {
		await this.request<void>(`/core/groups/${encodeURIComponent(groupPk)}/remove_user/`, {
			method: 'POST',
			body: JSON.stringify({ pk: userPk })
		});
		this.invalidateCache('groups');
	}

	async listApplications(forceRefresh = false): Promise<AuthentikApplication[]> {
		const key = 'apps:all';
		if (!forceRefresh) {
			const cached = this.getCached<AuthentikApplication[]>(key);
			if (cached) return cached;
		}
		// L'API ne liste que les applications que le compte appelant a le droit
		// d'ouvrir, et jamais celles masquées du portail (sauf pour un
		// super-utilisateur, ce que le compte de service n'est pas). On complète
		// donc avec les applications rattachées à un fournisseur, lues une à une
		// (lecture autorisée par la permission view_application).
		const visible = await this.fetchAllPages<AuthentikApplication>('/core/applications/');
		const known = new Set(visible.map((a) => a.slug));
		let extraSlugs: string[] = [];
		try {
			const providers = await this.fetchAllPages<AuthentikProviderSummary>('/providers/all/');
			extraSlugs = [
				...new Set(
					providers
						.flatMap((p) => [p.assigned_application_slug, p.assigned_backchannel_application_slug])
						.filter((slug): slug is string => Boolean(slug) && !known.has(slug as string))
				)
			];
		} catch {
			extraSlugs = [];
		}
		const extras = await Promise.all(
			extraSlugs.map((slug) => this.getApplication(slug).catch(() => null))
		);
		const apps = [...visible, ...extras.filter((a): a is AuthentikApplication => a !== null)];
		return this.setCached(key, apps);
	}

	async getApplication(slug: string): Promise<AuthentikApplication> {
		return this.request<AuthentikApplication>(`/core/applications/${encodeURIComponent(slug)}/`);
	}

	async updateApplication(
		slug: string,
		patch: ApplicationSettingsInput
	): Promise<AuthentikApplication> {
		const updated = await this.request<AuthentikApplication>(
			`/core/applications/${encodeURIComponent(slug)}/`,
			{ method: 'PATCH', body: JSON.stringify(patch) }
		);
		this.invalidateCache('apps');
		return updated;
	}

	async getPolicyBinding(pk: string): Promise<AuthentikPolicyBinding> {
		return this.request<AuthentikPolicyBinding>(`/policies/bindings/${encodeURIComponent(pk)}/`);
	}

	async createGroupBinding(input: {
		target: string;
		group: string;
		order: number;
		negate: boolean;
		enabled: boolean;
	}): Promise<AuthentikPolicyBinding> {
		const created = await this.request<AuthentikPolicyBinding>('/policies/bindings/', {
			method: 'POST',
			body: JSON.stringify({ ...input, timeout: 30, failure_result: false })
		});
		this.invalidateCache('apps');
		return created;
	}

	async updatePolicyBinding(
		binding: Pick<AuthentikPolicyBinding, 'pk' | 'target' | 'group' | 'user' | 'policy'>,
		patch: { order?: number; negate?: boolean; enabled?: boolean }
	): Promise<AuthentikPolicyBinding> {
		// Authentik 2026.8 valide chaque PATCH comme une création : sans
		// « target » et sans le groupe (ou l'utilisateur, ou la politique), son
		// sérialiseur plante (500, page HTML). On renvoie donc ces champs tels
		// qu'ils sont, avec la seule modification demandée.
		const cible =
			binding.group != null
				? { group: binding.group }
				: binding.user != null
					? { user: binding.user }
					: { policy: binding.policy };
		const updated = await this.request<AuthentikPolicyBinding>(
			`/policies/bindings/${encodeURIComponent(binding.pk)}/`,
			{ method: 'PATCH', body: JSON.stringify({ target: binding.target, ...cible, ...patch }) }
		);
		this.invalidateCache('apps');
		return updated;
	}

	async deletePolicyBinding(pk: string): Promise<void> {
		await this.request<void>(`/policies/bindings/${encodeURIComponent(pk)}/`, {
			method: 'DELETE'
		});
		this.invalidateCache('apps');
	}

	async listPolicyBindingsForTarget(
		targetPk: string,
		forceRefresh = false
	): Promise<AuthentikPolicyBinding[]> {
		const key = `bindings:${targetPk}`;
		if (!forceRefresh) {
			const cached = this.getCached<AuthentikPolicyBinding[]>(key);
			if (cached) return cached;
		}
		const bindings = await this.fetchAllPages<AuthentikPolicyBinding>('/policies/bindings/', {
			target: targetPk
		});
		return this.setCached(key, bindings);
	}

	async listAllApplicationBindings(
		applications: AuthentikApplication[],
		forceRefresh = false
	): Promise<Map<string, AuthentikPolicyBinding[]>> {
		// Une seule liste de toutes les liaisons, rangée par application : une
		// requête par application (28 en parallèle) faisait attendre Authentik
		// jusqu'à 10 s, sans rien afficher (18/12/2026).
		const map = new Map<string, AuthentikPolicyBinding[]>();
		const enCache = applications.map((app) =>
			forceRefresh ? null : this.getCached<AuthentikPolicyBinding[]>(`bindings:${app.pk}`)
		);
		if (enCache.every((b) => b !== null)) {
			applications.forEach((app, i) => map.set(app.pk, enCache[i]!));
			return map;
		}
		for (const app of applications) map.set(app.pk, []);
		const toutes = await this.fetchAllPages<AuthentikPolicyBinding>('/policies/bindings/');
		for (const binding of toutes) {
			map.get(binding.target)?.push(binding);
		}
		for (const [pk, bindings] of map) this.setCached(`bindings:${pk}`, bindings);
		return map;
	}

	async listInvitationFlows(forceRefresh = false): Promise<AuthentikFlow[]> {
		const key = 'flows:invitations';
		if (!forceRefresh) {
			const cached = this.getCached<AuthentikFlow[]>(key);
			if (cached) return cached;
		}
		const flows = await this.fetchAllPages<AuthentikFlow>('/flows/instances/', {
			slug__startswith: INVITATION_FLOW_PREFIX
		});
		const filtered = flows.filter((f) => f.slug.startsWith(INVITATION_FLOW_PREFIX));
		return this.setCached(key, filtered);
	}

	async listInvitations(forceRefresh = false): Promise<AuthentikInvitation[]> {
		const key = 'invitations:all';
		if (!forceRefresh) {
			const cached = this.getCached<AuthentikInvitation[]>(key);
			if (cached) return cached;
		}
		const invitations = await this.fetchAllPages<AuthentikInvitation>(
			'/stages/invitation/invitations/'
		);
		return this.setCached(key, invitations);
	}

	async createInvitation(payload: {
		name: string;
		flow: string;
		single_use: boolean;
		expires: string;
		fixed_data?: Record<string, unknown>;
	}): Promise<AuthentikInvitation> {
		const created = await this.request<AuthentikInvitation>('/stages/invitation/invitations/', {
			method: 'POST',
			body: JSON.stringify(payload)
		});
		this.invalidateCache('invitations');
		return created;
	}

	async deleteInvitation(pk: string): Promise<void> {
		await this.request<void>(`/stages/invitation/invitations/${encodeURIComponent(pk)}/`, {
			method: 'DELETE'
		});
		this.invalidateCache('invitations');
	}

	async resolveEmailStagePk(): Promise<string | null> {
		if (this.emailStageConfig) {
			return this.emailStageConfig;
		}
		const key = 'stages:email';
		const cached = this.getCached<string | null>(key);
		if (cached !== null) return cached;

		try {
			const stages = await this.fetchAllPages<AuthentikEmailStage>('/stages/email/');
			if (stages.length === 0) return null;
			const preferred =
				stages.find((s) => /recovery|reinit|reset/i.test(s.name)) ??
				stages.find((s) => /default/i.test(s.name)) ??
				stages[0];
			return this.setCached(key, preferred.pk);
		} catch {
			return null;
		}
	}

	/**
	 * Envoie un e-mail de réinitialisation de mot de passe via `recovery_email/`.
	 * Si aucune étape e-mail n'est configurée ou si l'API renvoie une erreur sur l'envoi e-mail,
	 * bascule sur `recovery/` et retourne le lien à copier.
	 */
	async triggerPasswordRecovery(
		userPk: number,
		options: { allowLink?: boolean } = {}
	): Promise<{ mode: 'email' } | { mode: 'link'; link: string; fallbackReason?: string }> {
		const allowLink = options.allowLink ?? true;
		const emailStagePk = await this.resolveEmailStagePk();
		if (!emailStagePk && !allowLink) {
			throw new Error("Aucune étape e-mail configurée : récupération par e-mail impossible.");
		}

		if (emailStagePk) {
			try {
				await this.request<void>(`/core/users/${userPk}/recovery_email/`, {
					method: 'POST',
					body: JSON.stringify({
						email_stage: emailStagePk,
						token_duration: 'hours=24'
					})
				});
				return { mode: 'email' };
			} catch (err) {
				// Repli vers le lien de récupération manuel (super-admins seulement)
				const reason = err instanceof Error ? err.message : "Échec de l'envoi par e-mail";
				if (!allowLink) throw new Error(`Échec de l'envoi par e-mail : ${reason}`);
				const linkRes = await this.request<{ link: string }>(`/core/users/${userPk}/recovery/`, {
					method: 'POST',
					body: JSON.stringify({ token_duration: 'hours=24' })
				});
				return { mode: 'link', link: linkRes.link, fallbackReason: reason };
			}
		}

		// Aucune étape e-mail configurée : générer directement le lien
		const linkRes = await this.request<{ link: string }>(`/core/users/${userPk}/recovery/`, {
			method: 'POST',
			body: JSON.stringify({ token_duration: 'hours=24' })
		});
		return {
			mode: 'link',
			link: linkRes.link,
			fallbackReason: 'Aucune étape e-mail configurée dans Authentik.'
		};
	}
}

let singletonClient: AuthentikClient | null = null;
let singletonSignature = '';

export function getAuthentikClient(): AuthentikClient {
	const config = getConfig();
	const sig = `${config.authentikUrl}|${config.authentikToken}|${config.authentikEmailStage ?? ''}|${config.cacheTtlMs}`;
	if (!singletonClient || singletonSignature !== sig) {
		singletonClient = new AuthentikClient(config);
		singletonSignature = sig;
	}
	return singletonClient;
}

export function resetAuthentikClientForTests(): void {
	singletonClient = null;
	singletonSignature = '';
}
