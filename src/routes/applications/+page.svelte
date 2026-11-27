<script lang="ts">
	import { ChevronDown, ChevronUp, ExternalLink, Info, Lock, Users } from '@lucide/svelte';
	import GroupBadge from '$lib/components/GroupBadge.svelte';
	import TerminalHeader from '$lib/components/TerminalHeader.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
	let expandedApps = $state<Record<string, boolean>>({});

	function toggleApp(pk: string) {
		expandedApps[pk] = !expandedApps[pk];
	}
</script>

<svelte:head>
	<title>Accès par application — Console MINITEL</title>
</svelte:head>

<TerminalHeader
	path="~/minitel/applications"
	title="Accès par application"
	subtitle="Vue en lecture seule des liaisons de groupes Authentik et du nombre de personnes autorisées."
/>

<div
	class="flex items-start gap-3 rounded-[6px] border border-[rgba(231,235,228,0.14)] bg-[#161916] px-4 py-3 text-xs text-[#9ba597]"
>
	<Info class="mt-0.5 h-4 w-4 shrink-0 text-[#69ff0a]" />
	<p>
		Les liaisons d’accès entre groupes et applications sont gérées de façon déclarative dans les blueprints Authentik (<code class="font-mono text-[#e7ebe4]">Nix_OS_Serv_Config</code>). Pour donner accès à une personne, ajoutez-la au groupe correspondant depuis sa fiche ou la page Associations.
	</p>
</div>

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
					</div>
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
