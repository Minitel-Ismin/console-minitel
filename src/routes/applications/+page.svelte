<script lang="ts">
	import {
		ChevronDown,
		ChevronUp,
		EyeOff,
		ExternalLink,
		Info,
		Lock,
		Plus,
		Settings2,
		Trash2,
		Users
	} from '@lucide/svelte';
	import { invalidateAll } from '$app/navigation';
	import ConfirmModal from '$lib/components/ConfirmModal.svelte';
	import GroupBadge from '$lib/components/GroupBadge.svelte';
	import TerminalHeader from '$lib/components/TerminalHeader.svelte';
	import { toasts } from '$lib/stores/toasts.svelte';
	import type { ApplicationGroupBinding } from '$lib/types';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
	let expandedApps = $state<Record<string, boolean>>({});
	let editingSlug = $state<string | null>(null);
	let busy = $state(false);

	type Form = {
		name: string;
		group: string;
		meta_launch_url: string;
		meta_description: string;
		meta_publisher: string;
		open_in_new_tab: boolean;
		meta_hide: boolean;
		policy_engine_mode: 'any' | 'all';
	};
	let form = $state<Form | null>(null);
	let newGroupPk = $state('');
	let newNegate = $state(false);
	let pendingRemoval = $state<{ slug: string; binding: ApplicationGroupBinding } | null>(null);

	// Protéger une appli de Coolify (<appli>.<asso>.minitel.dev) par Authentik.
	let protectHost = $state('');
	let protectGroups = $state<string[]>([]);

	async function protectApp(e: SubmitEvent) {
		e.preventDefault();
		const ok = await call(
			'/api/coolify-protection',
			'POST',
			{ host: protectHost, groupPks: protectGroups },
			'Appli protégée : Authentik la garde d’ici une minute'
		);
		if (ok) {
			protectHost = '';
			protectGroups = [];
		}
	}

	function toggleApp(pk: string) {
		expandedApps[pk] = !expandedApps[pk];
	}

	function openEditor(item: PageData['summaries'][number]) {
		if (editingSlug === item.app.slug) {
			editingSlug = null;
			return;
		}
		editingSlug = item.app.slug;
		newGroupPk = '';
		newNegate = false;
		form = {
			name: item.app.name,
			group: item.app.group ?? '',
			meta_launch_url: item.app.meta_launch_url ?? '',
			meta_description: item.app.meta_description ?? '',
			meta_publisher: item.app.meta_publisher ?? '',
			open_in_new_tab: Boolean(item.app.open_in_new_tab),
			meta_hide: Boolean(item.app.meta_hide),
			policy_engine_mode: item.app.policy_engine_mode === 'all' ? 'all' : 'any'
		};
	}

	async function call(url: string, method: string, body: unknown, success: string): Promise<boolean> {
		busy = true;
		try {
			const res = await fetch(url, {
				method,
				headers: { 'content-type': 'application/json' },
				body: body === undefined ? undefined : JSON.stringify(body)
			});
			const payload = await res.json().catch(() => ({}));
			if (!res.ok) {
				toasts.push({
					kind: 'error',
					title: 'Modification refusée',
					description: payload.error || `Erreur HTTP ${res.status}`
				});
				return false;
			}
			toasts.push({ kind: 'success', title: success });
			await invalidateAll();
			return true;
		} catch {
			toasts.push({ kind: 'error', title: 'Erreur réseau' });
			return false;
		} finally {
			busy = false;
		}
	}

	async function saveSettings(e: SubmitEvent, slug: string) {
		e.preventDefault();
		if (!form) return;
		await call(`/api/applications/${encodeURIComponent(slug)}`, 'PATCH', form, 'Réglages enregistrés');
	}

	async function addBinding(slug: string) {
		if (!newGroupPk) return;
		const ok = await call(
			`/api/applications/${encodeURIComponent(slug)}/bindings`,
			'POST',
			{ groupPk: newGroupPk, negate: newNegate, enabled: true },
			'Groupe lié à l’application'
		);
		if (ok) {
			newGroupPk = '';
			newNegate = false;
		}
	}

	async function patchBinding(slug: string, binding: ApplicationGroupBinding, patch: Record<string, unknown>) {
		await call(
			`/api/applications/${encodeURIComponent(slug)}/bindings/${binding.pk}`,
			'PATCH',
			patch,
			'Liaison mise à jour'
		);
	}

	async function confirmRemoval() {
		if (!pendingRemoval) return;
		const { slug, binding } = pendingRemoval;
		const ok = await call(
			`/api/applications/${encodeURIComponent(slug)}/bindings/${binding.pk}`,
			'DELETE',
			undefined,
			`« ${binding.name} » retiré`
		);
		if (ok) pendingRemoval = null;
	}
</script>

<svelte:head>
	<title>Accès par application — Console MINITEL</title>
</svelte:head>

<TerminalHeader
	path="~/minitel/applications"
	title="Accès par application"
	subtitle="Affichage dans le portail Authentik, groupes autorisés et personnes qui y ont accès."
/>

<div
	class="flex items-start gap-3 rounded-[6px] border border-[rgba(231,235,228,0.14)] bg-[#161916] px-4 py-3 text-xs text-[#9ba597]"
>
	<Info class="mt-0.5 h-4 w-4 shrink-0 text-[#69ff0a]" />
	<p>
		Les réglages faits ici s’appliquent tout de suite dans Authentik et priment sur les valeurs de départ des blueprints (<code class="font-mono text-[#e7ebe4]">Nix_OS_Serv_Config</code>). Pour donner accès à une seule personne, ajoutez-la plutôt au groupe concerné depuis sa fiche ou la page Associations. Console et Coolify ne se règlent que par un super-administrateur.
	</p>
</div>

<section class="terminal-window p-4" aria-label="Protéger une appli de Coolify">
	<form class="space-y-3" onsubmit={protectApp}>
		<span class="prompt-label block">Protéger une appli de Coolify</span>
		<p class="text-xs text-[#9ba597]">
			Une appli déployée dans Coolify avec le domaine <code class="font-mono text-[#e7ebe4]">http://&lt;appli&gt;.&lt;asso&gt;.minitel.dev</code> est publique. Pour la réserver à des groupes, indiquez son adresse et les groupes autorisés : l’accès passe par Authentik dans la minute. À faire <strong>avant</strong> de lui donner son domaine dans Coolify si elle ne doit jamais être publique.
		</p>
		<label class="block text-xs text-[#9ba597]">
			Adresse
			<input
				class="mt-1 w-full rounded-[4px] border border-[rgba(231,235,228,0.18)] bg-[#0f110f] px-2 py-1.5 font-mono text-sm text-[#e7ebe4]"
				placeholder="monappli.bda.minitel.dev"
				bind:value={protectHost}
				required
			/>
		</label>
		<fieldset class="text-xs text-[#9ba597]">
			<legend>Groupes autorisés</legend>
			<div class="mt-1 flex flex-wrap gap-x-4 gap-y-1">
				{#each data.bindableGroups.filter((g) => g.allowed) as g (g.pk)}
					<label class="inline-flex items-center gap-1.5 font-mono text-[#e7ebe4]">
						<input type="checkbox" value={g.pk} bind:group={protectGroups} />
						{g.name}
					</label>
				{/each}
			</div>
		</fieldset>
		<button
			type="submit"
			class="inline-flex items-center gap-1 rounded-[4px] border border-[#69ff0a] px-3 py-1.5 font-mono text-xs text-[#69ff0a] hover:bg-[#69ff0a] hover:text-[#0f110f] disabled:opacity-50"
			disabled={busy || !protectHost || protectGroups.length === 0}
		>
			<Lock class="h-3.5 w-3.5" /> Protéger
		</button>
	</form>
</section>

{#if data.summaries.length === 0}
	<div class="terminal-window p-8 text-center text-sm text-[#9ba597]">
		Aucune application trouvée dans Authentik.
	</div>
{:else}
	<section class="grid grid-cols-1 gap-4 lg:grid-cols-2" aria-label="Applications Authentik">
		{#each data.summaries as item (item.app.pk)}
			{@const isOpen = Boolean(expandedApps[item.app.pk])}
			<article class="terminal-window flex flex-col overflow-hidden">
				<div class="terminal-bar flex items-center justify-between gap-2 px-4 py-2.5">
					<div class="flex min-w-0 items-center gap-2">
						<span class="truncate font-mono text-sm font-semibold text-[#e7ebe4]">
							{item.app.name}
						</span>
						<span class="shrink-0 font-mono text-[11px] text-[#9ba597]">
							/{item.app.slug}
						</span>
						{#if item.app.meta_hide}
							<span
								class="inline-flex shrink-0 items-center gap-1 rounded-[4px] border border-[rgba(231,235,228,0.18)] px-1.5 py-0.5 font-mono text-[10px] text-[#9ba597]"
								title="Masquée du portail Authentik"
							>
								<EyeOff class="h-3 w-3" /> masquée
							</span>
						{/if}
					</div>
					<div class="flex shrink-0 items-center gap-3">
					{#if item.canManage}
						<button
							type="button"
							class="inline-flex items-center gap-1 font-mono text-xs text-[#9ba597] hover:text-[#69ff0a]"
							aria-expanded={editingSlug === item.app.slug}
							onclick={() => openEditor(item)}
						>
							<Settings2 class="h-3.5 w-3.5" />
							{editingSlug === item.app.slug ? 'Fermer' : 'Régler'}
						</button>
					{:else}
						<span class="inline-flex items-center gap-1 font-mono text-[11px] text-[#9ba597]" title="Réservé aux super-administrateurs">
							<Lock class="h-3 w-3" />
						</span>
					{/if}
					{#if item.app.launch_url}
						<a
							href={item.app.launch_url}
							target="_blank"
							rel="noreferrer"
							class="inline-flex shrink-0 items-center gap-1 font-mono text-xs text-[#69ff0a] hover:text-[#fffcab]"
						>
							Ouvrir
							<ExternalLink class="h-3 w-3" />
						</a>
					{/if}
					</div>
				</div>

				{#if editingSlug === item.app.slug && form}
					<div class="space-y-5 border-b border-[rgba(231,235,228,0.1)] bg-[#121512] p-4">
						<form class="space-y-3" onsubmit={(e) => saveSettings(e, item.app.slug)}>
							<span class="prompt-label block">Affichage dans le portail</span>
							<div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
								<label class="block text-xs text-[#9ba597]">
									Nom
									<input class="input-terminal mt-1 w-full" bind:value={form.name} required maxlength="120" />
								</label>
								<label class="block text-xs text-[#9ba597]">
									Section du portail
									<input class="input-terminal mt-1 w-full" bind:value={form.group} list="sections-portail" maxlength="60" placeholder="(aucune)" />
								</label>
								<label class="block text-xs text-[#9ba597] sm:col-span-2">
									Adresse ouverte par la tuile
									<input class="input-terminal mt-1 w-full font-mono" bind:value={form.meta_launch_url} maxlength="500" placeholder="https://… (vide : adresse du fournisseur)" />
								</label>
								<label class="block text-xs text-[#9ba597] sm:col-span-2">
									Description
									<textarea class="input-terminal mt-1 w-full" rows="2" bind:value={form.meta_description} maxlength="500"></textarea>
								</label>
								<label class="block text-xs text-[#9ba597]">
									Éditeur
									<input class="input-terminal mt-1 w-full" bind:value={form.meta_publisher} maxlength="120" />
								</label>
								<label class="block text-xs text-[#9ba597]">
									Règle d’accès
									<select class="input-terminal mt-1 w-full" bind:value={form.policy_engine_mode}>
										<option value="any">Un des groupes suffit</option>
										<option value="all">Il faut tous les groupes</option>
									</select>
								</label>
							</div>
							<div class="flex flex-wrap gap-x-5 gap-y-2 text-xs text-[#e7ebe4]">
								<label class="inline-flex items-center gap-2">
									<input type="checkbox" bind:checked={form.open_in_new_tab} /> Ouvrir dans un nouvel onglet
								</label>
								<label class="inline-flex items-center gap-2">
									<input type="checkbox" bind:checked={form.meta_hide} /> Masquer la tuile du portail
								</label>
							</div>
							<button type="submit" class="btn-primary text-xs" disabled={busy}>Enregistrer l’affichage</button>
						</form>

						<div class="space-y-2">
							<span class="prompt-label block">Groupes autorisés</span>
							{#if item.groupBindings.length === 0}
								<p class="font-mono text-xs text-[#fffcab]">
									Aucun groupe lié : l’application est ouverte à tout compte connecté. Ajouter un groupe la réservera à ce groupe.
								</p>
							{:else}
								<ul class="divide-y divide-[rgba(231,235,228,0.07)] rounded-[5px] border border-[rgba(231,235,228,0.1)] bg-[#0f110f]">
									{#each item.groupBindings as b (b.pk)}
										<li class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
											<span class="font-mono {b.enabled ? 'text-[#e7ebe4]' : 'text-[#9ba597] line-through'}">
												{b.negate ? 'SAUF ' : ''}{b.name}
											</span>
											<span class="flex items-center gap-3 text-[#9ba597]">
												<label class="inline-flex items-center gap-1" title="Une liaison inactive est ignorée sans être supprimée">
													<input type="checkbox" checked={b.enabled} disabled={busy}
														onchange={(e) => patchBinding(item.app.slug, b, { enabled: e.currentTarget.checked })} />
													active
												</label>
												<label class="inline-flex items-center gap-1" title="Exclure ce groupe au lieu de l’autoriser">
													<input type="checkbox" checked={b.negate} disabled={busy}
														onchange={(e) => patchBinding(item.app.slug, b, { negate: e.currentTarget.checked })} />
													exclure
												</label>
												<button type="button" class="text-[#ff6b5e] hover:text-[#fffcab]" disabled={busy}
													aria-label="Retirer {b.name}"
													onclick={() => (pendingRemoval = { slug: item.app.slug, binding: b })}>
													<Trash2 class="h-3.5 w-3.5" />
												</button>
											</span>
										</li>
									{/each}
								</ul>
							{/if}
							<div class="flex flex-wrap items-center gap-2 pt-1">
								<select class="input-terminal text-xs" bind:value={newGroupPk} aria-label="Groupe à lier">
									<option value="">Choisir un groupe…</option>
									{#each data.bindableGroups.filter((g) => !item.groupBindings.some((b) => b.groupPk === g.pk)) as g (g.pk)}
										<option value={g.pk} disabled={!g.allowed}>{g.name}{g.allowed ? '' : ' (super-admin)'}</option>
									{/each}
								</select>
								<label class="inline-flex items-center gap-1 text-xs text-[#9ba597]">
									<input type="checkbox" bind:checked={newNegate} /> exclure
								</label>
								<button type="button" class="btn-primary inline-flex items-center gap-1 text-xs" disabled={busy || !newGroupPk}
									onclick={() => addBinding(item.app.slug)}>
									<Plus class="h-3.5 w-3.5" /> Lier
								</button>
							</div>
						</div>
					</div>
				{/if}

				<div class="flex-1 space-y-4 p-4">
					<div class="flex flex-wrap items-baseline justify-between gap-3">
						<div>
							<span class="prompt-label block">Comptes autorisés</span>
							<div class="mt-1 flex items-baseline gap-2">
								<span class="font-mono text-3xl font-semibold text-[#69ff0a]">
									{item.activeAuthorizedCount}
								</span>
								<span class="font-mono text-xs text-[#9ba597]">
									actifs ({item.authorizedCount} au total)
								</span>
							</div>
						</div>
						<div class="text-right font-mono text-[11px] text-[#9ba597]">
							{#if item.app.provider_obj?.verbose_name}
								<div>{item.app.provider_obj.verbose_name}</div>
							{/if}
							<div>Mode : {item.app.policy_engine_mode === 'all' ? 'tous les groupes' : 'un des groupes'}</div>
						</div>
					</div>

					<div>
						<span class="prompt-label mb-2 block">Groupes donnant accès</span>
						{#if item.boundGroups.length > 0}
							<div class="flex flex-wrap gap-1.5">
								{#each item.boundGroups as g (g.pk)}
									<GroupBadge
										name={g.negate ? `SAUF ${g.name}` : g.name}
										href={g.negate ? undefined : `/comptes?group=${encodeURIComponent(g.name)}`}
										size="sm"
									/>
								{/each}
							</div>
						{:else if item.unrestricted}
							<p class="font-mono text-xs text-[#fffcab]">
								Aucune liaison configurée (accessible à tout compte connecté).
							</p>
						{:else if item.hasCustomPolicies}
							<p class="inline-flex items-center gap-1.5 font-mono text-xs text-[#9ba597]">
								<Lock class="h-3.5 w-3.5" />
								Contrôlée par politique personnalisée Authentik.
							</p>
						{/if}
						<p class="mt-2 font-mono text-[11px] text-[#9ba597]">
							+ super-utilisateurs (<code class="text-[#e7ebe4]">admins-infra</code>)
						</p>
					</div>

					{#if item.sampleUsers.length > 0}
						<div class="border-t border-[rgba(231,235,228,0.1)] pt-3">
							<button
								type="button"
								class="inline-flex items-center gap-1.5 font-mono text-xs text-[#9ba597] hover:text-[#69ff0a]"
								aria-expanded={isOpen}
								onclick={() => toggleApp(item.app.pk)}
							>
								<Users class="h-3.5 w-3.5" />
								<span>{isOpen ? 'Masquer' : 'Voir'} les personnes autorisées ({item.sampleUsers.length})</span>
								{#if isOpen}
									<ChevronUp class="h-3.5 w-3.5" />
								{:else}
									<ChevronDown class="h-3.5 w-3.5" />
								{/if}
							</button>

							{#if isOpen}
								<ul class="mt-2.5 max-h-52 divide-y divide-[rgba(231,235,228,0.07)] overflow-y-auto rounded-[5px] border border-[rgba(231,235,228,0.1)] bg-[#0f110f]">
									{#each item.sampleUsers as u (u.pk)}
										<li class="flex items-center justify-between gap-2 px-3 py-1.5 text-xs">
											<a href="/comptes/{u.pk}" class="truncate text-[#e7ebe4] hover:text-[#69ff0a]">
												{u.name}
												<span class="font-mono text-[#9ba597]">(@{u.username})</span>
											</a>
											<span class="shrink-0 font-mono text-[11px] text-[#69ff0a]">
												{u.viaGroups.join(', ') || 'accès libre'}
											</span>
										</li>
									{/each}
								</ul>
							{/if}
						</div>
					{/if}
				</div>
			</article>
		{/each}
	</section>
{/if}

<datalist id="sections-portail">
	{#each data.sections as section (section)}
		<option value={section}></option>
	{/each}
</datalist>

<ConfirmModal
	open={pendingRemoval !== null}
	title="Retirer un groupe"
	summary={pendingRemoval ? `Retirer « ${pendingRemoval.binding.name} » de l’application ?` : ''}
	details="Ses membres perdront l’accès, sauf s’ils passent par un autre groupe lié. Pour couper l’accès sans perdre le réglage, décochez plutôt « active »."
	confirmLabel="Retirer"
	danger
	busy={busy}
	onConfirm={confirmRemoval}
	onCancel={() => (pendingRemoval = null)}
/>
