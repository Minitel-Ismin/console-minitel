<script lang="ts">
	import {
		ArrowRight,
		GraduationCap,
		MailPlus,
		Sparkles,
		UserCheck,
		Users
	} from '@lucide/svelte';
	import GroupBadge from '$lib/components/GroupBadge.svelte';
	import TerminalHeader from '$lib/components/TerminalHeader.svelte';
	import {
		formatAuditAction,
		formatDateFr,
		formatRelativeFr
	} from '$lib/domain/format';
	import { filterVisibleGroups } from '$lib/domain/access';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
</script>

<svelte:head>
	<title>Tableau de bord — Console MINITEL</title>
</svelte:head>

<TerminalHeader
	path="~/minitel/accueil"
	title="Tableau de bord"
	subtitle="Vue d'ensemble des comptes Authentik, des associations et de l'activité récente."
>
	{#snippet actions()}
		<a href="/invitations" class="btn-primary">
			<MailPlus class="h-4 w-4" />
			Nouvelle invitation
		</a>
		<a href="/comptes" class="btn-secondary">
			<Users class="h-4 w-4" />
			Tous les comptes
		</a>
	{/snippet}
</TerminalHeader>

<!-- Compteurs principaux -->
<section aria-label="Indicateurs clés" class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
	<a href="/comptes?status=active" class="terminal-window terminal-card-hover block p-4">
		<div class="flex items-center justify-between text-[#9ba597]">
			<span class="prompt-label">Actifs</span>
			<UserCheck class="h-4 w-4 text-[#69ff0a]" />
		</div>
		<div class="mt-2 font-mono text-3xl font-semibold text-[#e7ebe4]">
			{data.stats.activeUsers}
		</div>
		<p class="mt-1 font-mono text-[11px] text-[#9ba597]">
			sur {data.stats.totalUsers} comptes ({data.stats.inactiveUsers} désactivés)
		</p>
	</a>

	<a href="/comptes?group=etudiants" class="terminal-window terminal-card-hover block p-4">
		<div class="flex items-center justify-between text-[#9ba597]">
			<span class="prompt-label">Étudiants</span>
			<GraduationCap class="h-4 w-4 text-[#e7ebe4]" />
		</div>
		<div class="mt-2 font-mono text-3xl font-semibold text-[#e7ebe4]">
			{data.stats.students}
		</div>
		<p class="mt-1 font-mono text-[11px] text-[#9ba597]">groupe etudiants</p>
	</a>

	<a href="/comptes?group=cotisants" class="terminal-window terminal-card-hover block p-4">
		<div class="flex items-center justify-between text-[#9ba597]">
			<span class="prompt-label">Cotisants</span>
			<Sparkles class="h-4 w-4 text-[#fffcab]" />
		</div>
		<div class="mt-2 font-mono text-3xl font-semibold text-[#fffcab]">
			{data.stats.cotisants}
		</div>
		<p class="mt-1 font-mono text-[11px] text-[#9ba597]">cotisation MINITEL</p>
	</a>

	<a href="/comptes" class="terminal-window terminal-card-hover block p-4">
		<div class="flex items-center justify-between text-[#9ba597]">
			<span class="prompt-label">Inscrits (7 j)</span>
			<Users class="h-4 w-4 text-[#69ff0a]" />
		</div>
		<div class="mt-2 font-mono text-3xl font-semibold text-[#69ff0a]">
			+{data.stats.joinedLast7Days}
		</div>
		<p class="mt-1 font-mono text-[11px] text-[#9ba597]">ces 7 derniers jours</p>
	</a>

	<a
		href="/invitations"
		class="terminal-window terminal-card-hover col-span-2 block p-4 sm:col-span-1"
	>
		<div class="flex items-center justify-between text-[#9ba597]">
			<span class="prompt-label">Invitations</span>
			<MailPlus class="h-4 w-4 text-[#69ff0a]" />
		</div>
		<div class="mt-2 font-mono text-3xl font-semibold text-[#e7ebe4]">
			{data.stats.activeInvitations}
		</div>
		<p class="mt-1 font-mono text-[11px] text-[#9ba597]">liens actifs</p>
	</a>
</section>

<!-- Membres par association -->
<section class="terminal-window overflow-hidden" aria-labelledby="assos-heading">
	<div class="terminal-bar flex items-center justify-between px-4 py-2.5">
		<h2 id="assos-heading" class="font-mono text-xs text-[#e7ebe4]">
			&gt; Membres par association ({data.associations.length})
		</h2>
		<a
			href="/associations"
			class="inline-flex items-center gap-1 font-mono text-xs text-[#69ff0a] hover:text-[#fffcab]"
		>
			Gérer
			<ArrowRight class="h-3.5 w-3.5" />
		</a>
	</div>

	{#if data.associations.length === 0}
		<div class="p-6 text-center text-sm text-[#9ba597]">
			Aucune association détectée via les flux <code class="font-mono text-[#e7ebe4]">minitel-invitation-*</code>.
		</div>
	{:else}
		<div class="grid grid-cols-2 gap-2.5 p-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
			{#each data.associations as asso (asso.pk)}
				<a
					href="/comptes?group={encodeURIComponent(asso.name)}"
					class="terminal-card-hover flex flex-col justify-between rounded-[5px] border border-[rgba(231,235,228,0.12)] bg-[#0f110f] p-3"
				>
					<span class="truncate font-mono text-xs font-semibold text-[#e7ebe4]">{asso.name}</span>
					<div class="mt-2 flex items-baseline justify-between">
						<span class="font-mono text-2xl font-semibold text-[#69ff0a]">{asso.memberCount}</span>
						<span class="font-mono text-[10px] text-[#9ba597]">
							{asso.memberCount > 1 ? 'membres' : 'membre'}
						</span>
					</div>
				</a>
			{/each}
		</div>
	{/if}
</section>

<!-- Dernières inscriptions + Dernières actions -->
<div class="grid grid-cols-1 gap-6 lg:grid-cols-2">
	<section class="terminal-window overflow-hidden" aria-labelledby="recent-users-heading">
		<div class="terminal-bar flex items-center justify-between px-4 py-2.5">
			<h2 id="recent-users-heading" class="font-mono text-xs text-[#e7ebe4]">
				&gt; Dernières inscriptions (10)
			</h2>
			<a
				href="/comptes"
				class="inline-flex items-center gap-1 font-mono text-xs text-[#69ff0a] hover:text-[#fffcab]"
			>
				Voir tout
				<ArrowRight class="h-3.5 w-3.5" />
			</a>
		</div>

		{#if data.recentUsers.length === 0}
			<div class="p-6 text-center text-sm text-[#9ba597]">
				Aucun compte interne trouvé dans Authentik.
			</div>
		{:else}
			<ul class="divide-y divide-[rgba(231,235,228,0.08)]">
				{#each data.recentUsers as user (user.pk)}
					{@const visibleGroups = filterVisibleGroups(user.groups_obj ?? [])}
					<li>
						<a
							href="/comptes/{user.pk}"
							class="flex items-start justify-between gap-3 px-4 py-3 transition-colors hover:bg-[#1e221d]/70"
						>
							<div class="min-w-0">
								<div class="flex flex-wrap items-center gap-2">
									<span class="truncate text-sm font-medium text-[#e7ebe4]">
										{user.name || user.username}
									</span>
									{#if user.attributes?.promo}
										<span class="font-mono text-[11px] text-[#9ba597]">
											{user.attributes.promo}
										</span>
									{/if}
									{#if !user.is_active}
										<span class="rounded bg-[#ff6b5e]/15 px-1.5 py-0.5 font-mono text-[10px] text-[#ff867c]">
											Désactivé
										</span>
									{/if}
								</div>
								<div class="mt-0.5 truncate font-mono text-xs text-[#9ba597]">
									@{user.username}
								</div>
								{#if visibleGroups.length > 0}
									<div class="mt-1.5 flex flex-wrap gap-1">
										{#each visibleGroups.slice(0, 4) as g (g.pk)}
											<GroupBadge name={g.name} />
										{/each}
										{#if visibleGroups.length > 4}
											<span class="font-mono text-[11px] text-[#9ba597]">
												+{visibleGroups.length - 4}
											</span>
										{/if}
									</div>
								{/if}
							</div>
							<span class="shrink-0 font-mono text-xs text-[#9ba597]">
								{formatDateFr(user.date_joined)}
							</span>
						</a>
					</li>
				{/each}
			</ul>
		{/if}
	</section>

	<section class="terminal-window overflow-hidden" aria-labelledby="recent-audit-heading">
		<div class="terminal-bar flex items-center justify-between px-4 py-2.5">
			<h2 id="recent-audit-heading" class="font-mono text-xs text-[#e7ebe4]">
				&gt; Dernières actions du journal (10)
			</h2>
			<a
				href="/journal"
				class="inline-flex items-center gap-1 font-mono text-xs text-[#69ff0a] hover:text-[#fffcab]"
			>
				Journal complet
				<ArrowRight class="h-3.5 w-3.5" />
			</a>
		</div>

		{#if data.recentAudit.length === 0}
			<div class="p-6 text-center text-sm text-[#9ba597]">
				Aucune action enregistrée pour le moment. Les modifications effectuées depuis la console apparaîtront ici.
			</div>
		{:else}
			<ul class="divide-y divide-[rgba(231,235,228,0.08)]">
				{#each data.recentAudit as entry (entry.id)}
					<li class="px-4 py-3">
						<div class="flex items-start justify-between gap-2">
							<div class="min-w-0">
								<div class="flex flex-wrap items-center gap-1.5">
									<span
										class="inline-block h-2 w-2 rounded-full {entry.result === 'ok'
											? 'bg-[#69ff0a]'
											: entry.result === 'denied'
												? 'bg-[#fffcab]'
												: 'bg-[#ff6b5e]'}"
									></span>
									<span class="text-sm font-medium text-[#e7ebe4]">
										{formatAuditAction(entry.action)}
									</span>
								</div>
								<p class="mt-0.5 truncate text-xs text-[#9ba597]">
									<span class="font-mono text-[#e7ebe4]/90">{entry.target_label}</span>
									<span> · par </span>
									<span class="font-mono">{entry.actor_username}</span>
								</p>
							</div>
							<span class="shrink-0 font-mono text-[11px] text-[#9ba597]">
								{formatRelativeFr(entry.created_at)}
							</span>
						</div>
					</li>
				{/each}
			</ul>
		{/if}
	</section>
</div>
