<script lang="ts">
	import { goto } from '$app/navigation';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import { ChevronLeft, ChevronRight, Download, RotateCcw } from '@lucide/svelte';
	import TerminalHeader from '$lib/components/TerminalHeader.svelte';
	import { formatAuditAction, formatDateTimeFr } from '$lib/domain/format';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	let actor = $state('');
	let action = $state('');
	let target = $state('');
	let result = $state('');
	let from = $state('');
	let to = $state('');

	$effect(() => {
		actor = data.filters.actor;
		action = data.filters.action;
		target = data.filters.target;
		result = data.filters.result;
		from = data.filters.from;
		to = data.filters.to;
	});

	function buildParams(pageOverride = 1): SvelteURLSearchParams {
		const params = new SvelteURLSearchParams();
		if (actor.trim()) params.set('actor', actor.trim());
		if (action) params.set('action', action);
		if (target.trim()) params.set('target', target.trim());
		if (result) params.set('result', result);
		if (from) params.set('from', from);
		if (to) params.set('to', to);
		if (pageOverride > 1) params.set('page', String(pageOverride));
		return params;
	}

	function submitFilters(e?: SubmitEvent) {
		e?.preventDefault();
		const qs = buildParams(1).toString();
		goto(qs ? `/journal?${qs}` : '/journal', { replaceState: true });
	}

	function resetFilters() {
		actor = '';
		action = '';
		target = '';
		result = '';
		from = '';
		to = '';
		goto('/journal', { replaceState: true });
	}

	function goToPage(p: number) {
		const qs = buildParams(p).toString();
		goto(qs ? `/journal?${qs}` : '/journal');
	}

	const exportHref = $derived(`/api/export/audit?${buildParams(1).toString()}`);

	const hasFilters = $derived(
		Boolean(
			data.filters.actor ||
				data.filters.action ||
				data.filters.target ||
				data.filters.result ||
				data.filters.from ||
				data.filters.to
		)
	);
</script>

<svelte:head>
	<title>Journal d’audit — Console MINITEL</title>
</svelte:head>

<TerminalHeader
	path="~/minitel/journal"
	title="Journal d’audit"
	subtitle="{data.total} entrée{data.total > 1 ? 's' : ''} stockée{data.total > 1 ? 's' : ''} localement dans SQLite (/data/console.db)."
>
	{#snippet actions()}
		<a href={exportHref} class="btn-secondary" download>
			<Download class="h-4 w-4" />
			Export CSV
		</a>
	{/snippet}
</TerminalHeader>

<!-- Filtres -->
<form class="terminal-window space-y-3 p-4" onsubmit={submitFilters}>
	<div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
		<div>
			<label for="audit-actor" class="prompt-label mb-1 block">Auteur</label>
			<input
				id="audit-actor"
				type="text"
				bind:value={actor}
				placeholder="identifiant ou nom…"
				class="input-terminal text-xs"
			/>
		</div>

		<div>
			<label for="audit-action" class="prompt-label mb-1 block">Action</label>
			<select id="audit-action" bind:value={action} class="input-terminal font-mono text-xs">
				<option value="">Toutes les actions</option>
				{#each data.availableActions as act (act)}
					<option value={act}>{formatAuditAction(act)}</option>
				{/each}
			</select>
		</div>

		<div>
			<label for="audit-target" class="prompt-label mb-1 block">Cible</label>
			<input
				id="audit-target"
				type="text"
				bind:value={target}
				placeholder="compte, groupe, invitation…"
				class="input-terminal text-xs"
			/>
		</div>

		<div>
			<label for="audit-result" class="prompt-label mb-1 block">Résultat</label>
			<select id="audit-result" bind:value={result} class="input-terminal font-mono text-xs">
				<option value="">Tous</option>
				<option value="ok">Succès</option>
				<option value="denied">Refusé (politique)</option>
				<option value="error">Erreur</option>
			</select>
		</div>

		<div>
			<label for="audit-from" class="prompt-label mb-1 block">Du</label>
			<input id="audit-from" type="date" bind:value={from} class="input-terminal font-mono text-xs" />
		</div>

		<div>
			<label for="audit-to" class="prompt-label mb-1 block">Au</label>
			<input id="audit-to" type="date" bind:value={to} class="input-terminal font-mono text-xs" />
		</div>
	</div>

	<div class="flex flex-wrap justify-end gap-2 pt-1">
		{#if hasFilters}
			<button type="button" class="btn-secondary text-xs" onclick={resetFilters}>
				<RotateCcw class="h-3.5 w-3.5" />
				Réinitialiser
			</button>
		{/if}
		<button type="submit" class="btn-primary text-xs">Filtrer le journal</button>
	</div>
</form>

<!-- Résultats -->
{#if data.items.length === 0}
	<div class="terminal-window p-8 text-center">
		<p class="font-mono text-sm text-[#e7ebe4]">Aucune entrée d’audit correspondante.</p>
		<p class="mt-1 text-xs text-[#9ba597]">
			Toutes les écritures (modifications de comptes, groupes, invitations) sont tracées automatiquement.
		</p>
	</div>
{:else}
	<!-- Tableau bureau -->
	<div class="terminal-window hidden overflow-hidden lg:block">
		<div class="overflow-x-auto">
			<table class="w-full border-collapse text-left text-xs">
				<thead>
					<tr class="terminal-bar text-[11px] uppercase tracking-wider text-[#9ba597]">
						<th class="px-3.5 py-2.5">Date</th>
						<th class="px-3.5 py-2.5">Auteur</th>
						<th class="px-3.5 py-2.5">Action</th>
						<th class="px-3.5 py-2.5">Cible</th>
						<th class="px-3.5 py-2.5">Résultat</th>
						<th class="px-3.5 py-2.5">Détails</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-[rgba(231,235,228,0.08)]">
					{#each data.items as entry (entry.id)}
						<tr class="hover:bg-[#1e221d]/50">
							<td class="whitespace-nowrap px-3.5 py-3 font-mono text-[#9ba597]">
								{formatDateTimeFr(entry.created_at)}
							</td>
							<td class="px-3.5 py-3">
								<div class="font-medium text-[#e7ebe4]">{entry.actor_name}</div>
								<div class="font-mono text-[11px] text-[#9ba597]">@{entry.actor_username}</div>
							</td>
							<td class="px-3.5 py-3 font-medium text-[#e7ebe4]">
								{formatAuditAction(entry.action)}
							</td>
							<td class="px-3.5 py-3 font-mono text-[#e7ebe4]">
								{#if entry.target_type === 'user' && /^\d+$/.test(entry.target_id)}
									<a href="/comptes/{entry.target_id}" class="hover:text-[#69ff0a]">
										{entry.target_label}
									</a>
								{:else}
									{entry.target_label}
								{/if}
							</td>
							<td class="px-3.5 py-3 font-mono">
								{#if entry.result === 'ok'}
									<span class="rounded bg-[#69ff0a]/12 px-2 py-0.5 text-[#69ff0a]">Succès</span>
								{:else if entry.result === 'denied'}
									<span class="rounded bg-[#fffcab]/15 px-2 py-0.5 text-[#fffcab]">Refusé</span>
								{:else}
									<span class="rounded bg-[#ff6b5e]/15 px-2 py-0.5 text-[#ff867c]">Erreur</span>
								{/if}
							</td>
							<td class="max-w-xs px-3.5 py-3 font-mono text-[11px] text-[#9ba597]">
								{#if entry.error_message}
									<div class="text-[#ff867c]">{entry.error_message}</div>
								{/if}
								{#if Object.keys(entry.details).length > 0}
									<details>
										<summary class="cursor-pointer text-[#9ba597] hover:text-[#e7ebe4]">
											Voir les détails
										</summary>
										<pre class="mt-1 overflow-x-auto rounded bg-[#0f110f] p-2 text-[10px] text-[#e7ebe4]">{JSON.stringify(entry.details, null, 2)}</pre>
									</details>
								{:else if !entry.error_message}
									—
								{/if}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</div>

	<!-- Cartes mobile -->
	<div class="space-y-2.5 lg:hidden">
		{#each data.items as entry (entry.id)}
			<article class="terminal-window space-y-2 p-3.5 text-xs">
				<div class="flex items-start justify-between gap-2">
					<span class="font-medium text-[#e7ebe4]">{formatAuditAction(entry.action)}</span>
					{#if entry.result === 'ok'}
						<span class="shrink-0 rounded bg-[#69ff0a]/12 px-1.5 py-0.5 font-mono text-[10px] text-[#69ff0a]">
							Succès
						</span>
					{:else if entry.result === 'denied'}
						<span class="shrink-0 rounded bg-[#fffcab]/15 px-1.5 py-0.5 font-mono text-[10px] text-[#fffcab]">
							Refusé
						</span>
					{:else}
						<span class="shrink-0 rounded bg-[#ff6b5e]/15 px-1.5 py-0.5 font-mono text-[10px] text-[#ff867c]">
							Erreur
						</span>
					{/if}
				</div>
				<div class="font-mono text-[#e7ebe4]/90">{entry.target_label}</div>
				<div class="flex flex-wrap items-center justify-between gap-1 font-mono text-[11px] text-[#9ba597]">
					<span>par @{entry.actor_username}</span>
					<span>{formatDateTimeFr(entry.created_at)}</span>
				</div>
				{#if entry.error_message}
					<p class="font-mono text-[11px] text-[#ff867c]">{entry.error_message}</p>
				{/if}
			</article>
		{/each}
	</div>

	{#if data.totalPages > 1}
		<nav aria-label="Pagination du journal" class="flex items-center justify-between gap-2">
			<span class="font-mono text-xs text-[#9ba597]">
				Page {data.page} / {data.totalPages}
			</span>
			<div class="flex gap-2">
				<button
					type="button"
					class="btn-secondary"
					disabled={data.page <= 1}
					onclick={() => goToPage(data.page - 1)}
				>
					<ChevronLeft class="h-4 w-4" />
					Précédent
				</button>
				<button
					type="button"
					class="btn-secondary"
					disabled={data.page >= data.totalPages}
					onclick={() => goToPage(data.page + 1)}
				>
					Suivant
					<ChevronRight class="h-4 w-4" />
				</button>
			</div>
		</nav>
	{/if}
{/if}
