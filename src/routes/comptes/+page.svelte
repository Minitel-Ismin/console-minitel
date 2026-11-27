<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { onMount } from 'svelte';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import {
		ChevronLeft,
		ChevronRight,
		Download,
		Filter,
		Lock,
		RotateCcw,
		Search,
		UserMinus,
		UserPlus,
		X
	} from '@lucide/svelte';
	import ConfirmModal from '$lib/components/ConfirmModal.svelte';
	import GroupBadge from '$lib/components/GroupBadge.svelte';
	import TerminalHeader from '$lib/components/TerminalHeader.svelte';
	import { formatDateFr, formatRelativeFr } from '$lib/domain/format';
	import { toasts } from '$lib/stores/toasts.svelte';
	import { CURSUS_OPTIONS } from '$lib/types';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	let searchInput = $derived(data.filters.search);
	let searchDebounce: ReturnType<typeof setTimeout> | null = null;
	let selectedIds = $state<number[]>([]);
	let bulkGroupPk = $state('');
	let bulkBusy = $state(false);
	let showGroupPicker = $state(false);

	let confirmState = $state<{
		open: boolean;
		title: string;
		summary: string;
		details?: string;
		danger: boolean;
		operation: 'add_group' | 'remove_group' | 'deactivate' | 'reactivate';
		groupPk?: string;
	}>({
		open: false,
		title: '',
		summary: '',
		danger: false,
		operation: 'add_group'
	});

	$effect(() => {
		if (!bulkGroupPk && data.manageableGroups.length > 0) {
			bulkGroupPk = data.manageableGroups[0].pk;
		}
	});

	// Nettoyer les IDs qui ne sont plus sur la page courante si on change de page
	const selectableOnPage = $derived(data.items.filter((u) => u.canBulkSelect).map((u) => u.pk));
	const allPageSelected = $derived(
		selectableOnPage.length > 0 && selectableOnPage.every((id) => selectedIds.includes(id))
	);

	onMount(() => {
		if (data.focusSearch) {
			const el = document.getElementById('global-search') as HTMLInputElement | null;
			el?.focus();
		}
	});

	function buildQueryParams(overrides: Partial<{
		search: string;
		groups: string[];
		promo: string;
		cursus: string;
		status: string;
		noAsso: boolean;
		nonCotisant: boolean;
		page: number;
	}> = {}): SvelteURLSearchParams {
		const params = new SvelteURLSearchParams();
		const s = overrides.search ?? searchInput;
		const gs = overrides.groups ?? data.filters.groups;
		const p = overrides.promo ?? data.filters.promo;
		const c = overrides.cursus ?? data.filters.cursus;
		const st = overrides.status ?? data.filters.status;
		const na = overrides.noAsso ?? data.filters.noAsso;
		const nc = overrides.nonCotisant ?? data.filters.nonCotisant;
		const pg = overrides.page ?? 1;

		if (s.trim()) params.set('q', s.trim());
		for (const g of gs) params.append('group', g);
		if (p) params.set('promo', p);
		if (c) params.set('cursus', c);
		if (st && st !== 'all') params.set('status', st);
		if (na) params.set('noAsso', '1');
		if (nc) params.set('nonCotisant', '1');
		if (pg > 1) params.set('page', String(pg));
		return params;
	}

	function applyFilters(overrides: Parameters<typeof buildQueryParams>[0] = {}) {
		const params = buildQueryParams(overrides);
		const qs = params.toString();
		selectedIds = [];
		goto(qs ? `/comptes?${qs}` : '/comptes', { keepFocus: true, replaceState: true, noScroll: true });
	}

	function handleSearchChange(value: string) {
		searchInput = value;
		if (searchDebounce) clearTimeout(searchDebounce);
		searchDebounce = setTimeout(() => {
			applyFilters({ search: value, page: 1 });
		}, 180);
	}

	function toggleFilterGroup(groupName: string) {
		const exists = data.filters.groups.includes(groupName);
		const next = exists
			? data.filters.groups.filter((g) => g !== groupName)
			: [...data.filters.groups, groupName];
		applyFilters({ groups: next, page: 1 });
	}

	function resetAllFilters() {
		searchInput = '';
		selectedIds = [];
		goto('/comptes', { replaceState: true });
	}

	function toggleSelectAllPage() {
		if (allPageSelected) {
			selectedIds = selectedIds.filter((id) => !selectableOnPage.includes(id));
		} else {
			selectedIds = Array.from(new Set([...selectedIds, ...selectableOnPage]));
		}
	}

	function toggleRow(pk: number) {
		if (selectedIds.includes(pk)) {
			selectedIds = selectedIds.filter((id) => id !== pk);
		} else {
			selectedIds = [...selectedIds, pk];
		}
	}

	function openBulkConfirm(
		operation: 'add_group' | 'remove_group' | 'deactivate' | 'reactivate',
		explicitGroupPk?: string
	) {
		if (selectedIds.length === 0) return;
		const count = selectedIds.length;
		const labelComptes = `${count} compte${count > 1 ? 's' : ''}`;
		const gPk = explicitGroupPk ?? bulkGroupPk;
		const groupName = data.manageableGroups.find((g) => g.pk === gPk)?.name ?? 'ce groupe';

		if (operation === 'add_group') {
			confirmState = {
				open: true,
				title: 'Ajout groupé à un groupe',
				summary: `${labelComptes} ${count > 1 ? 'vont être ajoutés' : 'va être ajouté'} à ${groupName}.`,
				danger: false,
				operation,
				groupPk: gPk
			};
		} else if (operation === 'remove_group') {
			confirmState = {
				open: true,
				title: 'Retrait groupé d’un groupe',
				summary: `${labelComptes} ${count > 1 ? 'vont être retirés' : 'va être retiré'} de ${groupName}.`,
				danger: true,
				operation,
				groupPk: gPk
			};
		} else if (operation === 'deactivate') {
			confirmState = {
				open: true,
				title: 'Désactivation groupée',
				summary: `${labelComptes} ${count > 1 ? 'vont être désactivés' : 'va être désactivé'} dans Authentik.`,
				details: 'Les comptes restent conservés dans Authentik et pourront être réactivés ultérieurement.',
				danger: true,
				operation
			};
		} else {
			confirmState = {
				open: true,
				title: 'Réactivation groupée',
				summary: `${labelComptes} ${count > 1 ? 'vont être réactivés' : 'va être réactivé'}.`,
				danger: false,
				operation
			};
		}
	}

	async function executeConfirmBulk() {
		bulkBusy = true;
		try {
			const res = await fetch('/api/users/bulk', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					userPks: selectedIds,
					operation: confirmState.operation,
					groupPk: confirmState.groupPk
				})
			});
			const payload = await res.json();
			if (!res.ok) {
				toasts.push({
					kind: 'error',
					title: 'Action groupée refusée',
					description: payload.error || 'Une erreur est survenue.'
				});
				return;
			}
			toasts.push({
				kind: 'success',
				title: 'Action groupée appliquée',
				description: `${payload.processed} compte${payload.processed > 1 ? 's' : ''} mis à jour.`
			});
			selectedIds = [];
			confirmState.open = false;
			await invalidateAll();
		} catch {
			toasts.push({ kind: 'error', title: 'Erreur réseau lors de l’action groupée' });
		} finally {
			bulkBusy = false;
		}
	}

	const hasActiveFilters = $derived(
		Boolean(
			data.filters.search ||
				data.filters.groups.length > 0 ||
				data.filters.promo ||
				data.filters.cursus ||
				data.filters.status !== 'all' ||
				data.filters.noAsso ||
				data.filters.nonCotisant
		)
	);

	const exportHref = $derived(`/api/export/users?${buildQueryParams({ page: 1 }).toString()}`);
</script>

<svelte:head>
	<title>Comptes ({data.total}) — Console MINITEL</title>
</svelte:head>

<TerminalHeader
	path="~/minitel/comptes"
	title="Comptes"
	subtitle="{data.total} compte{data.total > 1 ? 's' : ''} affiché{data.total > 1 ? 's' : ''} sur {data.totalAllUsers} comptes internes."
>
	{#snippet actions()}
		<a href={exportHref} class="btn-secondary" download>
			<Download class="h-4 w-4" />
			Export CSV
		</a>
	{/snippet}
</TerminalHeader>

<!-- Recherche & filtres -->
<section class="terminal-window space-y-4 p-4" aria-label="Recherche et filtres">
	<div class="flex flex-col gap-3 sm:flex-row">
		<div class="relative flex-1">
			<Search
				class="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#69ff0a]"
			/>
			<input
				id="global-search"
				type="search"
				value={searchInput}
				oninput={(e) => handleSearchChange(e.currentTarget.value)}
				placeholder="Rechercher par nom, identifiant, e-mail, promo… (tolère fautes et accents)"
				aria-label="Rechercher un compte"
				class="input-terminal pr-10 pl-9"
			/>
			{#if searchInput}
				<button
					type="button"
					class="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-[#9ba597] hover:text-[#e7ebe4]"
					aria-label="Effacer la recherche"
					onclick={() => handleSearchChange('')}
				>
					<X class="h-3.5 w-3.5" />
				</button>
			{/if}
		</div>

		{#if hasActiveFilters}
			<button type="button" class="btn-secondary shrink-0" onclick={resetAllFilters}>
				<RotateCcw class="h-3.5 w-3.5" />
				Réinitialiser
			</button>
		{/if}
	</div>

	<div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
		<!-- Sélecteur multi-groupes -->
		<div class="relative">
			<button
				type="button"
				class="input-terminal flex items-center justify-between text-left"
				aria-expanded={showGroupPicker}
				onclick={() => (showGroupPicker = !showGroupPicker)}
			>
				<span class="flex items-center gap-2 truncate text-xs font-mono">
					<Filter class="h-3.5 w-3.5 text-[#69ff0a]" />
					{data.filters.groups.length > 0
						? `Groupes (${data.filters.groups.length})`
						: 'Filtrer par groupe(s)'}
				</span>
				<span class="text-[#9ba597]">{showGroupPicker ? '▲' : '▼'}</span>
			</button>

			{#if showGroupPicker}
				<div
					class="absolute left-0 z-20 mt-1 max-h-60 w-full overflow-y-auto rounded-[5px] border border-[rgba(105,255,10,0.3)] bg-[#161916] p-2 shadow-xl"
				>
					{#each data.filterableGroups as g (g.pk)}
						<label
							class="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-xs hover:bg-[#1e221d]"
						>
							<input
								type="checkbox"
								checked={data.filters.groups.includes(g.name)}
								onchange={() => toggleFilterGroup(g.name)}
								class="accent-[#69ff0a]"
							/>
							<span class="font-mono text-[#e7ebe4]">{g.name}</span>
						</label>
					{/each}
				</div>
			{/if}
		</div>

		<select
			aria-label="Filtrer par promo"
			class="input-terminal font-mono text-xs"
			value={data.filters.promo}
			onchange={(e) => applyFilters({ promo: e.currentTarget.value, page: 1 })}
		>
			<option value="">Toutes les promos</option>
			{#each data.promos as p (p)}
				<option value={p}>{p}</option>
			{/each}
		</select>

		<select
			aria-label="Filtrer par cursus"
			class="input-terminal font-mono text-xs"
			value={data.filters.cursus}
			onchange={(e) => applyFilters({ cursus: e.currentTarget.value, page: 1 })}
		>
			<option value="">Tous les cursus</option>
			{#each CURSUS_OPTIONS as c (c)}
				<option value={c}>{c}</option>
			{/each}
		</select>

		<select
			aria-label="Filtrer par état"
			class="input-terminal font-mono text-xs"
			value={data.filters.status}
			onchange={(e) => applyFilters({ status: e.currentTarget.value, page: 1 })}
		>
			<option value="all">Tous les états</option>
			<option value="active">Actifs uniquement</option>
			<option value="inactive">Désactivés uniquement</option>
		</select>
	</div>

	<div class="flex flex-wrap items-center gap-2">
		<button
			type="button"
			class="rounded-[4px] border px-2.5 py-1 font-mono text-xs transition-colors {data.filters
				.nonCotisant
				? 'border-[#fffcab]/55 bg-[#fffcab]/15 text-[#fffcab]'
				: 'border-[rgba(231,235,228,0.14)] bg-[#0f110f] text-[#9ba597] hover:text-[#e7ebe4]'}"
			onclick={() => applyFilters({ nonCotisant: !data.filters.nonCotisant, page: 1 })}
		>
			{data.filters.nonCotisant ? '✓ ' : ''}Non cotisant
		</button>

		<button
			type="button"
			class="rounded-[4px] border px-2.5 py-1 font-mono text-xs transition-colors {data.filters
				.noAsso
				? 'border-[#69ff0a]/55 bg-[#69ff0a]/15 text-[#69ff0a]'
				: 'border-[rgba(231,235,228,0.14)] bg-[#0f110f] text-[#9ba597] hover:text-[#e7ebe4]'}"
			onclick={() => applyFilters({ noAsso: !data.filters.noAsso, page: 1 })}
		>
			{data.filters.noAsso ? '✓ ' : ''}Sans asso
		</button>

		{#each data.filters.groups as activeGroup (activeGroup)}
			<button
				type="button"
				class="inline-flex items-center gap-1 rounded-[4px] border border-[#69ff0a]/45 bg-[#69ff0a]/10 px-2 py-1 font-mono text-xs text-[#69ff0a]"
				onclick={() => toggleFilterGroup(activeGroup)}
				aria-label="Retirer le filtre {activeGroup}"
			>
				<span>groupe:{activeGroup}</span>
				<X class="h-3 w-3" />
			</button>
		{/each}
	</div>
</section>

<!-- Barre d'actions groupées -->
{#if selectedIds.length > 0}
	<section
		class="terminal-window-accent sticky top-14 z-20 flex flex-col gap-3 bg-[#161916]/95 p-3.5 shadow-xl backdrop-blur md:top-3"
		aria-label="Actions groupées"
	>
		<div class="flex flex-wrap items-center justify-between gap-2">
			<span class="font-mono text-xs font-semibold text-[#69ff0a]">
				&gt; {selectedIds.length} compte{selectedIds.length > 1 ? 's' : ''} sélectionné{selectedIds.length > 1 ? 's' : ''}
			</span>
			<button
				type="button"
				class="font-mono text-xs text-[#9ba597] underline hover:text-[#e7ebe4]"
				onclick={() => (selectedIds = [])}
			>
				Tout désélectionner
			</button>
		</div>

		<div class="flex flex-wrap items-center gap-2">
			<select
				aria-label="Groupe cible pour action groupée"
				class="input-terminal w-auto min-w-[160px] py-1.5 font-mono text-xs"
				bind:value={bulkGroupPk}
			>
				{#each data.manageableGroups as g (g.pk)}
					<option value={g.pk}>{g.name}</option>
				{/each}
			</select>

			<button type="button" class="btn-primary py-1.5 text-xs" onclick={() => openBulkConfirm('add_group')}>
				<UserPlus class="h-3.5 w-3.5" />
				Ajouter au groupe
			</button>

			<button type="button" class="btn-secondary py-1.5 text-xs" onclick={() => openBulkConfirm('remove_group')}>
				<UserMinus class="h-3.5 w-3.5" />
				Retirer du groupe
			</button>

			{#if data.cotisantsGroupPk}
				<button
					type="button"
					class="btn-secondary py-1.5 text-xs"
					onclick={() => openBulkConfirm('add_group', data.cotisantsGroupPk!)}
				>
					Passer cotisant
				</button>
				<button
					type="button"
					class="btn-secondary py-1.5 text-xs"
					onclick={() => openBulkConfirm('remove_group', data.cotisantsGroupPk!)}
				>
					Retirer cotisant
				</button>
			{/if}

			<button type="button" class="btn-secondary py-1.5 text-xs" onclick={() => openBulkConfirm('reactivate')}>
				Réactiver
			</button>

			<button type="button" class="btn-danger py-1.5 text-xs" onclick={() => openBulkConfirm('deactivate')}>
				Désactiver
			</button>
		</div>
	</section>
{/if}

<!-- Liste des comptes -->
{#if data.items.length === 0}
	<div class="terminal-window p-8 text-center">
		<p class="font-mono text-sm text-[#e7ebe4]">Aucun compte ne correspond à ces critères.</p>
		<p class="mt-1 text-xs text-[#9ba597]">
			Essayez d'élargir la recherche ou de réinitialiser un filtre.
		</p>
		{#if hasActiveFilters}
			<button type="button" class="btn-secondary mt-4" onclick={resetAllFilters}>
				Réinitialiser les filtres
			</button>
		{/if}
	</div>
{:else}
	<!-- Vue tableau bureau -->
	<div class="terminal-window hidden overflow-hidden lg:block">
		<div class="overflow-x-auto">
			<table class="w-full border-collapse text-left text-sm">
				<thead>
					<tr class="terminal-bar text-[11px] uppercase tracking-wider text-[#9ba597]">
						<th class="w-10 px-3 py-2.5">
							<input
								type="checkbox"
								checked={allPageSelected}
								disabled={selectableOnPage.length === 0}
								onchange={toggleSelectAllPage}
								aria-label="Tout sélectionner sur cette page"
								class="accent-[#69ff0a]"
							/>
						</th>
						<th class="px-3 py-2.5">Compte</th>
						<th class="px-3 py-2.5">Promo / Cursus</th>
						<th class="px-3 py-2.5">Groupes</th>
						<th class="px-3 py-2.5">État</th>
						<th class="px-3 py-2.5">Inscription</th>
						<th class="px-3 py-2.5">Dernière connexion</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-[rgba(231,235,228,0.08)]">
					{#each data.items as user (user.pk)}
						<tr class="transition-colors hover:bg-[#1e221d]/60">
							<td class="px-3 py-3 align-top">
								{#if user.canBulkSelect}
									<input
										type="checkbox"
										checked={selectedIds.includes(user.pk)}
										onchange={() => toggleRow(user.pk)}
										aria-label="Sélectionner {user.name || user.username}"
										class="mt-1 accent-[#69ff0a]"
									/>
								{:else}
									<span
										title="Compte super-admin protégé"
										class="mt-1 inline-flex text-[#9ba597]"
									>
										<Lock class="h-3.5 w-3.5" />
									</span>
								{/if}
							</td>
							<td class="px-3 py-3 align-top">
								<a href="/comptes/{user.pk}" class="group block">
									<div class="font-medium text-[#e7ebe4] group-hover:text-[#69ff0a]">
										{user.name || user.username}
									</div>
									<div class="font-mono text-xs text-[#9ba597]">
										@{user.username}
									</div>
									<div class="font-mono text-[11px] text-[#9ba597]/80">
										{user.email || '—'}
									</div>
								</a>
							</td>
							<td class="px-3 py-3 align-top font-mono text-xs">
								<div class="text-[#e7ebe4]">{user.attributes?.promo || '—'}</div>
								<div class="text-[#9ba597]">{user.attributes?.cursus || '—'}</div>
							</td>
							<td class="max-w-xs px-3 py-3 align-top">
								<div class="flex flex-wrap gap-1">
									{#each user.visibleGroups as g (g.pk)}
										<GroupBadge name={g.name} />
									{/each}
									{#if user.visibleGroups.length === 0}
										<span class="font-mono text-xs text-[#9ba597]">Aucun</span>
									{/if}
								</div>
							</td>
							<td class="px-3 py-3 align-top font-mono text-xs">
								{#if user.is_active}
									<span class="inline-flex items-center gap-1.5 text-[#69ff0a]">
										<span class="h-1.5 w-1.5 rounded-full bg-[#69ff0a]"></span>
										Actif
									</span>
								{:else}
									<span class="inline-flex items-center gap-1.5 text-[#ff867c]">
										<span class="h-1.5 w-1.5 rounded-full bg-[#ff6b5e]"></span>
										Désactivé
									</span>
								{/if}
							</td>
							<td class="px-3 py-3 align-top font-mono text-xs text-[#9ba597]">
								{formatDateFr(user.date_joined)}
							</td>
							<td class="px-3 py-3 align-top font-mono text-xs text-[#9ba597]">
								{formatRelativeFr(user.last_login)}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</div>

	<!-- Vue cartes mobile / tablette -->
	<div class="space-y-2.5 lg:hidden">
		<div class="flex items-center justify-between px-1">
			<label class="flex items-center gap-2 font-mono text-xs text-[#9ba597]">
				<input
					type="checkbox"
					checked={allPageSelected}
					disabled={selectableOnPage.length === 0}
					onchange={toggleSelectAllPage}
					class="accent-[#69ff0a]"
				/>
				Tout sélectionner sur cette page
			</label>
		</div>

		{#each data.items as user (user.pk)}
			<article class="terminal-window p-3.5">
				<div class="flex items-start gap-3">
					<div class="pt-0.5">
						{#if user.canBulkSelect}
							<input
								type="checkbox"
								checked={selectedIds.includes(user.pk)}
								onchange={() => toggleRow(user.pk)}
								aria-label="Sélectionner {user.name || user.username}"
								class="accent-[#69ff0a]"
							/>
						{:else}
							<Lock class="h-3.5 w-3.5 text-[#9ba597]" />
						{/if}
					</div>
					<div class="min-w-0 flex-1">
						<div class="flex items-start justify-between gap-2">
							<a href="/comptes/{user.pk}" class="min-w-0">
								<h3 class="truncate text-sm font-semibold text-[#e7ebe4] hover:text-[#69ff0a]">
									{user.name || user.username}
								</h3>
								<p class="truncate font-mono text-xs text-[#9ba597]">@{user.username}</p>
							</a>
							<span
								class="shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] {user.is_active
									? 'bg-[#69ff0a]/12 text-[#69ff0a]'
									: 'bg-[#ff6b5e]/15 text-[#ff867c]'}"
							>
								{user.is_active ? 'Actif' : 'Désactivé'}
							</span>
						</div>

						{#if user.email}
							<p class="mt-1 truncate font-mono text-[11px] text-[#9ba597]">{user.email}</p>
						{/if}

						<div class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-[#9ba597]">
							{#if user.attributes?.promo}
								<span>Promo : <strong class="text-[#e7ebe4]">{user.attributes.promo}</strong></span>
							{/if}
							{#if user.attributes?.cursus}
								<span>Cursus : <strong class="text-[#e7ebe4]">{user.attributes.cursus}</strong></span>
							{/if}
						</div>

						{#if user.visibleGroups.length > 0}
							<div class="mt-2 flex flex-wrap gap-1">
								{#each user.visibleGroups as g (g.pk)}
									<GroupBadge name={g.name} />
								{/each}
							</div>
						{/if}

						<div class="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[rgba(231,235,228,0.08)] pt-2 font-mono text-[11px] text-[#9ba597]">
							<span>Inscrit {formatDateFr(user.date_joined)}</span>
							<a href="/comptes/{user.pk}" class="text-[#69ff0a]">Ouvrir la fiche →</a>
						</div>
					</div>
				</div>
			</article>
		{/each}
	</div>

	<!-- Pagination -->
	{#if data.totalPages > 1}
		<nav
			aria-label="Pagination des comptes"
			class="flex flex-wrap items-center justify-between gap-3 pt-1"
		>
			<span class="font-mono text-xs text-[#9ba597]">
				Page {data.page} / {data.totalPages} · {data.total} résultats
			</span>
			<div class="flex items-center gap-2">
				<button
					type="button"
					class="btn-secondary"
					disabled={data.page <= 1}
					onclick={() => applyFilters({ page: data.page - 1 })}
				>
					<ChevronLeft class="h-4 w-4" />
					Précédent
				</button>
				<button
					type="button"
					class="btn-secondary"
					disabled={data.page >= data.totalPages}
					onclick={() => applyFilters({ page: data.page + 1 })}
				>
					Suivant
					<ChevronRight class="h-4 w-4" />
				</button>
			</div>
		</nav>
	{/if}
{/if}

<ConfirmModal
	open={confirmState.open}
	title={confirmState.title}
	summary={confirmState.summary}
	details={confirmState.details}
	danger={confirmState.danger}
	busy={bulkBusy}
	confirmLabel="Appliquer"
	onConfirm={executeConfirmBulk}
	onCancel={() => (confirmState.open = false)}
/>
