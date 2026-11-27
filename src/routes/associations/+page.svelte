<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { Lock, MailPlus, Plus, Search, Shield, UserMinus, Users } from '@lucide/svelte';
	import GroupBadge from '$lib/components/GroupBadge.svelte';
	import TerminalHeader from '$lib/components/TerminalHeader.svelte';
	import { toasts } from '$lib/stores/toasts.svelte';
	import type { AuthentikUser } from '$lib/types';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	let searchByGroup = $state<Record<string, string>>({});
	let suggestionsByGroup = $state<Record<string, AuthentikUser[]>>({});
	let loadingSearch = $state<Record<string, boolean>>({});
	let busyMutation = $state<string | null>(null);
	const timers: Record<string, ReturnType<typeof setTimeout>> = {};

	function handleMemberSearch(groupPk: string, groupName: string, query: string) {
		searchByGroup[groupPk] = query;
		const existingTimer = timers[groupPk];
		if (existingTimer) clearTimeout(existingTimer);

		if (query.trim().length < 2) {
			suggestionsByGroup[groupPk] = [];
			loadingSearch[groupPk] = false;
			return;
		}

		loadingSearch[groupPk] = true;
		const timer = setTimeout(async () => {
			try {
				const params = new URLSearchParams({
					q: query.trim(),
					excludeGroup: groupName,
					pageSize: '6'
				});
				const res = await fetch(`/api/users?${params.toString()}`);
				if (res.ok) {
					const payload = await res.json();
					suggestionsByGroup[groupPk] = payload.items ?? [];
				}
			} finally {
				loadingSearch[groupPk] = false;
			}
		}, 160);
		timers[groupPk] = timer;
	}

	async function addMember(groupPk: string, groupName: string, user: AuthentikUser) {
		busyMutation = `add:${groupPk}:${user.pk}`;
		try {
			const res = await fetch(`/api/groups/${encodeURIComponent(groupPk)}/members`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ userPk: user.pk })
			});
			const payload = await res.json();
			if (!res.ok) {
				toasts.push({
					kind: 'error',
					title: 'Ajout refusé',
					description: payload.error || 'Action non autorisée.'
				});
				return;
			}
			searchByGroup[groupPk] = '';
			suggestionsByGroup[groupPk] = [];
			toasts.push({
				kind: 'success',
				title: `${user.name || user.username} ajouté à ${groupName}`
			});
			await invalidateAll();
		} catch {
			toasts.push({ kind: 'error', title: 'Erreur réseau lors de l’ajout' });
		} finally {
			busyMutation = null;
		}
	}

	async function removeMember(
		groupPk: string,
		groupName: string,
		member: { pk: number; name: string; username: string }
	) {
		busyMutation = `rem:${groupPk}:${member.pk}`;
		try {
			const res = await fetch(`/api/groups/${encodeURIComponent(groupPk)}/members`, {
				method: 'DELETE',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ userPk: member.pk })
			});
			const payload = await res.json();
			if (!res.ok) {
				toasts.push({
					kind: 'error',
					title: 'Retrait refusé',
					description: payload.error || 'Action non autorisée.'
				});
				return;
			}
			toasts.push({
				kind: 'success',
				title: `${member.name} retiré de ${groupName}`,
				actionLabel: 'Annuler',
				onAction: async () => {
					await fetch(`/api/groups/${encodeURIComponent(groupPk)}/members`, {
						method: 'POST',
						headers: { 'content-type': 'application/json' },
						body: JSON.stringify({ userPk: member.pk })
					});
					toasts.push({ kind: 'info', title: `${member.name} rajouté à ${groupName}` });
					await invalidateAll();
				}
			});
			await invalidateAll();
		} catch {
			toasts.push({ kind: 'error', title: 'Erreur réseau lors du retrait' });
		} finally {
			busyMutation = null;
		}
	}
</script>

<svelte:head>
	<title>Associations et groupes — Console MINITEL</title>
</svelte:head>

<TerminalHeader
	path="~/minitel/associations"
	title="Associations & groupes"
	subtitle="Liste dynamique issue des flux minitel-invitation-* dans Authentik. Ajoutez ou retirez des membres en un clic."
/>

<!-- Groupes de statut -->
{#if data.statusGroups.length > 0}
	<section class="grid grid-cols-1 gap-3 lg:grid-cols-2" aria-label="Groupes de statut">
		{#each data.statusGroups as sg (sg.pk)}
			<div class="terminal-window flex flex-wrap items-center justify-between gap-3 p-4">
				<div class="flex items-center gap-3">
					<GroupBadge name={sg.name} size="sm" />
					<span class="font-mono text-sm text-[#e7ebe4]">
						{sg.memberCount} membre{sg.memberCount > 1 ? 's' : ''}
					</span>
				</div>
				<div class="flex flex-wrap items-center gap-2">
					<a href="/comptes?group={encodeURIComponent(sg.name)}" class="btn-secondary py-1 text-xs">
						<Users class="h-3.5 w-3.5" />
						Voir les comptes
					</a>
					<a
						href="/invitations?category={encodeURIComponent(sg.categorySlug)}"
						class="btn-secondary py-1 text-xs"
					>
						<MailPlus class="h-3.5 w-3.5 text-[#69ff0a]" />
						Inviter
					</a>
				</div>
			</div>
		{/each}
	</section>
{/if}

<!-- Cartes des associations -->
{#if data.associations.length === 0}
	<div class="terminal-window p-8 text-center text-sm text-[#9ba597]">
		Aucune association trouvée. Créez un flux <code class="font-mono text-[#e7ebe4]">minitel-invitation-&lt;asso&gt;</code> et le groupe correspondant dans Authentik pour qu'elle apparaisse automatiquement ici.
	</div>
{:else}
	<section
		aria-label="Associations étudiantes"
		class="grid grid-cols-1 gap-4 lg:grid-cols-2"
	>
		{#each data.associations as asso (asso.pk)}
			{@const suggestions = suggestionsByGroup[asso.pk] ?? []}
			<article class="terminal-window flex flex-col overflow-hidden">
				<div class="terminal-bar flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
					<div class="flex items-center gap-2">
						<GroupBadge name={asso.name} size="sm" />
						<span class="font-mono text-xs text-[#9ba597]">
							{asso.members.length} membre{asso.members.length > 1 ? 's' : ''}
						</span>
					</div>
					<div class="flex items-center gap-2">
						<a
							href="/comptes?group={encodeURIComponent(asso.name)}"
							class="font-mono text-xs text-[#9ba597] hover:text-[#e7ebe4]"
						>
							Filtrer
						</a>
						<a
							href="/invitations?category={encodeURIComponent(asso.categorySlug)}"
							class="inline-flex items-center gap-1 rounded-[4px] border border-[#69ff0a]/35 bg-[#69ff0a]/10 px-2 py-1 font-mono text-[11px] text-[#69ff0a] hover:bg-[#69ff0a]/20 hover:text-[#fffcab]"
						>
							<MailPlus class="h-3 w-3" />
							Créer une invitation
						</a>
					</div>
				</div>

				<!-- Champ d'ajout tolérant -->
				<div class="border-b border-[rgba(231,235,228,0.1)] p-3.5">
					<div class="relative">
						<Search
							class="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#69ff0a]"
						/>
						<input
							type="search"
							value={searchByGroup[asso.pk] ?? ''}
							oninput={(e) => handleMemberSearch(asso.pk, asso.name, e.currentTarget.value)}
							placeholder="Ajouter un membre à {asso.name}…"
							aria-label="Ajouter un membre à {asso.name}"
							class="input-terminal py-1.5 pl-8 text-xs"
						/>
					</div>

					{#if loadingSearch[asso.pk]}
						<p class="mt-2 font-mono text-[11px] text-[#9ba597]">Recherche…</p>
					{:else if (searchByGroup[asso.pk] ?? '').trim().length >= 2}
						{#if suggestions.length === 0}
							<p class="mt-2 font-mono text-[11px] text-[#9ba597]">
								Aucun compte trouvé hors de {asso.name}.
							</p>
						{:else}
							<ul
								class="mt-2 divide-y divide-[rgba(231,235,228,0.08)] rounded-[5px] border border-[rgba(105,255,10,0.22)] bg-[#0f110f]"
							>
								{#each suggestions as candidate (candidate.pk)}
									<li class="flex items-center justify-between gap-2 px-3 py-2">
										<div class="min-w-0">
											<div class="truncate text-xs font-medium text-[#e7ebe4]">
												{candidate.name || candidate.username}
											</div>
											<div class="truncate font-mono text-[11px] text-[#9ba597]">
												@{candidate.username}
												{#if candidate.attributes?.promo}
													· {candidate.attributes.promo}
												{/if}
											</div>
										</div>
										<button
											type="button"
											class="btn-primary shrink-0 px-2.5 py-1 text-[11px]"
											disabled={busyMutation === `add:${asso.pk}:${candidate.pk}`}
											onclick={() => addMember(asso.pk, asso.name, candidate)}
										>
											<Plus class="h-3 w-3" />
											Ajouter
										</button>
									</li>
								{/each}
							</ul>
						{/if}
					{/if}
				</div>

				<!-- Liste des membres -->
				<div class="max-h-64 flex-1 overflow-y-auto">
					{#if asso.members.length === 0}
						<p class="p-4 text-center font-mono text-xs text-[#9ba597]">
							Aucun membre dans {asso.name} pour le moment.
						</p>
					{:else}
						<ul class="divide-y divide-[rgba(231,235,228,0.07)]">
							{#each asso.members as member (member.pk)}
								<li class="flex items-center justify-between gap-2 px-4 py-2 hover:bg-[#1e221d]/50">
									<a href="/comptes/{member.pk}" class="min-w-0 flex-1">
										<div class="flex items-center gap-2">
											<span class="truncate text-sm text-[#e7ebe4] hover:text-[#69ff0a]">
												{member.name}
											</span>
											{#if member.promo}
												<span class="font-mono text-[11px] text-[#9ba597]">{member.promo}</span>
											{/if}
											{#if !member.is_active}
												<span class="rounded bg-[#ff6b5e]/15 px-1 font-mono text-[10px] text-[#ff867c]">
													off
												</span>
											{/if}
										</div>
										<div class="truncate font-mono text-[11px] text-[#9ba597]">
											@{member.username}
										</div>
									</a>

									{#if member.canRemove}
										<button
											type="button"
											class="shrink-0 rounded-[4px] border border-transparent p-1.5 text-[#9ba597] hover:border-[#ff6b5e]/40 hover:bg-[#ff6b5e]/10 hover:text-[#ff867c]"
											aria-label="Retirer {member.name} de {asso.name}"
											title="Retirer de {asso.name}"
											disabled={busyMutation === `rem:${asso.pk}:${member.pk}`}
											onclick={() => removeMember(asso.pk, asso.name, member)}
										>
											<UserMinus class="h-3.5 w-3.5" />
										</button>
									{:else}
										<span
											title={member.lockReason}
											class="shrink-0 p-1.5 text-[#9ba597]/60"
										>
											<Lock class="h-3.5 w-3.5" />
										</span>
									{/if}
								</li>
							{/each}
						</ul>
					{/if}
				</div>
			</article>
		{/each}
	</section>
{/if}

<!-- Groupes d'administration (super-admins uniquement) -->
{#if data.adminGroups.length > 0}
	<section class="space-y-3 pt-2" aria-labelledby="admin-groups-heading">
		<div class="flex items-center gap-2">
			<Shield class="h-4 w-4 text-[#ff6b5e]" />
			<h2 id="admin-groups-heading" class="font-mono text-xs uppercase tracking-wider text-[#ff867c]">
				Groupes d’administration (visible super-admins uniquement)
			</h2>
		</div>

		<div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
			{#each data.adminGroups as grp (grp.pk)}
				{@const suggestions = suggestionsByGroup[grp.pk] ?? []}
				<article class="terminal-window flex flex-col overflow-hidden border-[#ff6b5e]/30">
					<div class="terminal-bar flex items-center justify-between px-4 py-2.5">
						<GroupBadge name={grp.name} size="sm" />
						<span class="font-mono text-xs text-[#9ba597]">
							{grp.members.length} membre{grp.members.length > 1 ? 's' : ''}
						</span>
					</div>

					<div class="border-b border-[rgba(231,235,228,0.1)] p-3.5">
						<div class="relative">
							<Search
								class="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#ff6b5e]"
							/>
							<input
								type="search"
								value={searchByGroup[grp.pk] ?? ''}
								oninput={(e) => handleMemberSearch(grp.pk, grp.name, e.currentTarget.value)}
								placeholder="Ajouter un compte à {grp.name}…"
								aria-label="Ajouter un compte à {grp.name}"
								class="input-terminal py-1.5 pl-8 text-xs"
							/>
						</div>
						{#if suggestions.length > 0}
							<ul class="mt-2 divide-y divide-[rgba(231,235,228,0.08)] rounded-[5px] border border-[#ff6b5e]/30 bg-[#0f110f]">
								{#each suggestions as candidate (candidate.pk)}
									<li class="flex items-center justify-between gap-2 px-3 py-2">
										<div class="min-w-0">
											<div class="truncate text-xs font-medium text-[#e7ebe4]">
												{candidate.name || candidate.username}
											</div>
											<div class="truncate font-mono text-[11px] text-[#9ba597]">
												@{candidate.username}
											</div>
										</div>
										<button
											type="button"
											class="btn-danger shrink-0 px-2.5 py-1 text-[11px]"
											disabled={busyMutation === `add:${grp.pk}:${candidate.pk}`}
											onclick={() => addMember(grp.pk, grp.name, candidate)}
										>
											<Plus class="h-3 w-3" />
											Ajouter
										</button>
									</li>
								{/each}
							</ul>
						{/if}
					</div>

					<ul class="divide-y divide-[rgba(231,235,228,0.07)]">
						{#each grp.members as member (member.pk)}
							<li class="flex items-center justify-between gap-2 px-4 py-2">
								<a href="/comptes/{member.pk}" class="min-w-0 flex-1">
									<div class="truncate text-sm text-[#e7ebe4] hover:text-[#69ff0a]">
										{member.name}
									</div>
									<div class="truncate font-mono text-[11px] text-[#9ba597]">
										@{member.username}
									</div>
								</a>
								{#if member.canRemove}
									<button
										type="button"
										class="rounded p-1.5 text-[#9ba597] hover:bg-[#ff6b5e]/15 hover:text-[#ff867c]"
										aria-label="Retirer {member.name} de {grp.name}"
										onclick={() => removeMember(grp.pk, grp.name, member)}
									>
										<UserMinus class="h-3.5 w-3.5" />
									</button>
								{:else}
									<span title={member.lockReason} class="p-1.5 text-[#fffcab]/70">
										<Lock class="h-3.5 w-3.5" />
									</span>
								{/if}
							</li>
						{/each}
					</ul>
				</article>
			{/each}
		</div>
	</section>
{/if}
