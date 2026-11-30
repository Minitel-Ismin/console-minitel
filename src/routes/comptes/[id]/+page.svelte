<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import {
		ArrowLeft,
		Check,
		Copy,
		ExternalLink,
		KeyRound,
		Lock,
		Power,
		Save,
		ShieldAlert
	} from '@lucide/svelte';
	import ConfirmModal from '$lib/components/ConfirmModal.svelte';
	import TerminalHeader from '$lib/components/TerminalHeader.svelte';
	import {
		formatAuditAction,
		formatDateTimeFr,
		formatRelativeFr
	} from '$lib/domain/format';
	import { toasts } from '$lib/stores/toasts.svelte';
	import { CURSUS_OPTIONS } from '$lib/types';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	let name = $state('');
	let promo = $state('');
	let cursus = $state('');
	let savingIdentity = $state(false);
	let busyGroupPk = $state<string | null>(null);
	let recoveryBusy = $state(false);
	let recoveryLink = $state<string | null>(null);
	let recoveryFallbackReason = $state<string | null>(null);
	let copiedRecovery = $state(false);
	let toggleActiveOpen = $state(false);
	let toggleActiveBusy = $state(false);

	$effect(() => {
		name = data.user.name || '';
		promo = typeof data.user.attributes?.promo === 'string' ? data.user.attributes.promo : '';
		cursus = typeof data.user.attributes?.cursus === 'string' ? data.user.attributes.cursus : '';
	});

	async function saveIdentity(e: SubmitEvent) {
		e.preventDefault();
		if (!data.canEdit) return;
		savingIdentity = true;
		try {
			const res = await fetch(`/api/users/${data.user.pk}`, {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ name, promo, cursus })
			});
			const payload = await res.json();
			if (!res.ok) {
				toasts.push({
					kind: 'error',
					title: 'Modification refusée',
					description: payload.error || 'Vérifiez les champs saisis.'
				});
				return;
			}
			toasts.push({ kind: 'success', title: 'Fiche mise à jour' });
			await invalidateAll();
		} catch {
			toasts.push({ kind: 'error', title: 'Erreur réseau lors de la sauvegarde' });
		} finally {
			savingIdentity = false;
		}
	}

	async function toggleGroup(
		groupPk: string,
		groupName: string,
		currentlyMember: boolean,
		input?: HTMLInputElement
	) {
		if (!data.canEdit) return;
		busyGroupPk = groupPk;
		// La case change d'état dès le clic : on la remet à l'état réel si
		// Authentik refuse, sinon elle reste cochée sans que le compte soit
		// membre (bug du 30/11/2026 sur admins-infra).
		let ok = false;
		try {
			const res = await fetch(`/api/groups/${encodeURIComponent(groupPk)}/members`, {
				method: currentlyMember ? 'DELETE' : 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ userPk: data.user.pk })
			});
			const payload = await res.json();
			if (!res.ok) {
				toasts.push({
					kind: 'error',
					title: 'Modification de groupe refusée',
					description: payload.error || 'Action non autorisée.'
				});
				return;
			}
			toasts.push({
				kind: 'success',
				title: currentlyMember ? `Retiré de ${groupName}` : `Ajouté à ${groupName}`
			});
			ok = true;
			await invalidateAll();
		} catch {
			toasts.push({ kind: 'error', title: 'Erreur réseau lors de la mise à jour du groupe' });
		} finally {
			if (!ok && input) input.checked = currentlyMember;
			busyGroupPk = null;
		}
	}

	async function confirmToggleActive() {
		toggleActiveBusy = true;
		const nextActive = !data.user.is_active;
		try {
			const res = await fetch(`/api/users/${data.user.pk}`, {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ is_active: nextActive })
			});
			const payload = await res.json();
			if (!res.ok) {
				toasts.push({
					kind: 'error',
					title: 'Action refusée',
					description: payload.error || 'Impossible de changer l’état du compte.'
				});
				return;
			}
			toasts.push({
				kind: 'success',
				title: nextActive ? 'Compte réactivé' : 'Compte désactivé'
			});
			toggleActiveOpen = false;
			await invalidateAll();
		} catch {
			toasts.push({ kind: 'error', title: 'Erreur réseau' });
		} finally {
			toggleActiveBusy = false;
		}
	}

	async function triggerRecovery() {
		if (!data.canEdit) return;
		recoveryBusy = true;
		recoveryLink = null;
		recoveryFallbackReason = null;
		try {
			const res = await fetch(`/api/users/${data.user.pk}/recovery`, {
				method: 'POST'
			});
			const payload = await res.json();
			if (!res.ok) {
				toasts.push({
					kind: 'error',
					title: 'Réinitialisation impossible',
					description: payload.error || 'Erreur Authentik.'
				});
				return;
			}
			if (payload.mode === 'email') {
				toasts.push({
					kind: 'success',
					title: 'E-mail de réinitialisation envoyé',
					description: `Un lien valable 24 h a été envoyé à ${data.user.email || 'cet utilisateur'}.`
				});
			} else if (payload.mode === 'link' && payload.link) {
				recoveryLink = payload.link;
				recoveryFallbackReason = payload.fallbackReason || null;
				toasts.push({
					kind: 'info',
					title: 'Lien de récupération généré',
					description: 'Aucune étape e-mail active : copiez le lien affiché ci-dessous.'
				});
			}
			await invalidateAll();
		} catch {
			toasts.push({ kind: 'error', title: 'Erreur réseau lors de la réinitialisation' });
		} finally {
			recoveryBusy = false;
		}
	}

	async function copyRecoveryLink() {
		if (!recoveryLink) return;
		try {
			await navigator.clipboard.writeText(recoveryLink);
			copiedRecovery = true;
			toasts.push({ kind: 'success', title: 'Lien de récupération copié' });
			setTimeout(() => {
				copiedRecovery = false;
			}, 2500);
		} catch {
			toasts.push({ kind: 'error', title: 'Copie impossible' });
		}
	}
</script>

<svelte:head>
	<title>{data.user.name || data.user.username} — Console MINITEL</title>
</svelte:head>

<div>
	<a
		href="/comptes"
		class="inline-flex items-center gap-1.5 font-mono text-xs text-[#9ba597] hover:text-[#69ff0a]"
	>
		<ArrowLeft class="h-3.5 w-3.5" />
		Retour à la liste des comptes
	</a>
</div>

<TerminalHeader
	path="~/minitel/comptes/{data.user.username}"
	title={data.user.name || data.user.username}
	subtitle="@{data.user.username} · {data.user.email || 'aucun e-mail'}"
>
	{#snippet actions()}
		<span
			class="rounded-[4px] border px-2.5 py-1 font-mono text-xs {data.user.is_active
				? 'border-[#69ff0a]/45 bg-[#69ff0a]/12 text-[#69ff0a]'
				: 'border-[#ff6b5e]/45 bg-[#ff6b5e]/15 text-[#ff867c]'}"
		>
			{data.user.is_active ? '● Compte actif' : '● Compte désactivé'}
		</span>
		{#if data.targetProtected}
			<span
				class="inline-flex items-center gap-1 rounded-[4px] border border-[#ff6b5e]/45 bg-[#ff6b5e]/12 px-2.5 py-1 font-mono text-xs text-[#ff867c]"
			>
				<Lock class="h-3.5 w-3.5" />
				Super-utilisateur
			</span>
		{/if}
	{/snippet}
</TerminalHeader>

{#if !data.canEdit}
	<div
		class="flex items-start gap-3 rounded-[6px] border border-[#ff6b5e]/45 bg-[#ff6b5e]/10 p-4 text-sm text-[#ffd5d1]"
		role="alert"
	>
		<ShieldAlert class="mt-0.5 h-5 w-5 shrink-0 text-[#ff6b5e]" />
		<div>
			<p class="font-semibold">Compte protégé — lecture seule</p>
			<p class="mt-0.5 text-xs text-[#ffd5d1]/85">
				Ce compte est super-utilisateur ou membre d’<code class="font-mono">admins-infra</code>. Seul un super-administrateur peut le modifier ou gérer ses groupes.
			</p>
		</div>
	</div>
{/if}

<div class="grid grid-cols-1 gap-6 lg:grid-cols-3">
	<!-- Colonne gauche (2/3) : Identité + Groupes -->
	<div class="space-y-6 lg:col-span-2">
		<!-- Identité -->
		<section class="terminal-window overflow-hidden" aria-labelledby="identity-heading">
			<div class="terminal-bar px-4 py-2.5 font-mono text-xs text-[#e7ebe4]">
				<h2 id="identity-heading">&gt; Identité et scolarité</h2>
			</div>
			<form class="space-y-4 p-4 sm:p-5" onsubmit={saveIdentity}>
				<div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
					<div class="sm:col-span-2">
						<label for="field-name" class="prompt-label mb-1.5 block">Nom complet</label>
						<input
							id="field-name"
							type="text"
							bind:value={name}
							disabled={!data.canEdit || savingIdentity}
							required
							class="input-terminal"
						/>
					</div>

					<div>
						<label for="field-promo" class="prompt-label mb-1.5 block">Promo</label>
						<input
							id="field-promo"
							type="text"
							bind:value={promo}
							placeholder="ex. EI25"
							disabled={!data.canEdit || savingIdentity}
							class="input-terminal font-mono"
						/>
					</div>

					<div>
						<label for="field-cursus" class="prompt-label mb-1.5 block">Cursus</label>
						<select
							id="field-cursus"
							bind:value={cursus}
							disabled={!data.canEdit || savingIdentity}
							class="input-terminal"
						>
							<option value="">Non renseigné</option>
							{#each CURSUS_OPTIONS as c (c)}
								<option value={c}>{c}</option>
							{/each}
						</select>
					</div>
				</div>

				<dl
					class="grid grid-cols-1 gap-3 rounded-[5px] border border-[rgba(231,235,228,0.1)] bg-[#0f110f] p-3.5 font-mono text-xs sm:grid-cols-2"
				>
					<div>
						<dt class="text-[#9ba597]">Identifiant</dt>
						<dd class="mt-0.5 text-[#e7ebe4]">@{data.user.username}</dd>
					</div>
					<div>
						<dt class="text-[#9ba597]">E-mail</dt>
						<dd class="mt-0.5 break-all text-[#e7ebe4]">{data.user.email || '—'}</dd>
					</div>
					<div>
						<dt class="text-[#9ba597]">Inscription</dt>
						<dd class="mt-0.5 text-[#e7ebe4]">{formatDateTimeFr(data.user.date_joined)}</dd>
					</div>
					<div>
						<dt class="text-[#9ba597]">Dernière connexion</dt>
						<dd class="mt-0.5 text-[#e7ebe4]">
							{data.user.last_login
								? `${formatDateTimeFr(data.user.last_login)} (${formatRelativeFr(data.user.last_login)})`
								: 'Jamais'}
						</dd>
					</div>
					<div>
						<dt class="text-[#9ba597]">Chemin Authentik</dt>
						<dd class="mt-0.5 text-[#e7ebe4]">{data.user.path || '—'}</dd>
					</div>
					<div>
						<dt class="text-[#9ba597]">Charte acceptée</dt>
						<dd class="mt-0.5 text-[#e7ebe4]">
							{data.user.attributes?.charte_acceptee === true
								? 'Oui'
								: data.user.attributes?.charte_acceptee === false
									? 'Non'
									: 'Non renseigné'}
						</dd>
					</div>
				</dl>

				{#if data.canEdit}
					<div class="flex justify-end">
						<button type="submit" class="btn-primary" disabled={savingIdentity}>
							<Save class="h-4 w-4" />
							{savingIdentity ? 'Enregistrement…' : 'Enregistrer les modifications'}
						</button>
					</div>
				{/if}
			</form>
		</section>

		<!-- Groupes -->
		<section class="terminal-window overflow-hidden" aria-labelledby="groups-heading">
			<div class="terminal-bar px-4 py-2.5 font-mono text-xs text-[#e7ebe4]">
				<h2 id="groups-heading">&gt; Groupes (ajout / retrait en un clic)</h2>
			</div>
			<div class="space-y-5 p-4 sm:p-5">
				<!-- Statut -->
				{#if data.groupsBySection.status.length > 0}
					<div>
						<h3 class="prompt-label mb-2.5">Statut</h3>
						<div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
							{#each data.groupsBySection.status as g (g.pk)}
								<label
									class="flex cursor-pointer items-center justify-between gap-2 rounded-[5px] border px-3 py-2.5 transition-colors {g.isMember
										? 'border-[#69ff0a]/45 bg-[#69ff0a]/10'
										: 'border-[rgba(231,235,228,0.12)] bg-[#0f110f] hover:border-[rgba(231,235,228,0.25)]'} {!data.canEdit ||
									g.selfLocked
										? 'cursor-not-allowed opacity-60'
										: ''}"
								>
									<span class="flex items-center gap-2.5">
										<input
											type="checkbox"
											checked={g.isMember}
											disabled={!data.canEdit || g.selfLocked || busyGroupPk === g.pk}
											onchange={(e) => toggleGroup(g.pk, g.name, g.isMember, e.currentTarget)}
											class="accent-[#69ff0a]"
										/>
										<span class="font-mono text-sm text-[#e7ebe4]">{g.name}</span>
									</span>
									{#if busyGroupPk === g.pk}
										<span class="font-mono text-[11px] text-[#69ff0a]">…</span>
									{/if}
								</label>
							{/each}
						</div>
					</div>
				{/if}

				<!-- Associations -->
				<div>
					<h3 class="prompt-label mb-2.5">Associations</h3>
					{#if data.groupsBySection.associations.length === 0}
						<p class="text-xs text-[#9ba597]">Aucune association trouvée.</p>
					{:else}
						<div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
							{#each data.groupsBySection.associations as g (g.pk)}
								<label
									class="flex cursor-pointer items-center justify-between gap-2 rounded-[5px] border px-3 py-2 transition-colors {g.isMember
										? 'border-[#69ff0a]/45 bg-[#69ff0a]/10'
										: 'border-[rgba(231,235,228,0.12)] bg-[#0f110f] hover:border-[rgba(231,235,228,0.25)]'} {!data.canEdit ||
									g.selfLocked
										? 'cursor-not-allowed opacity-60'
										: ''}"
									title={g.selfLocked
										? 'Anti-verrouillage : vous ne pouvez pas vous retirer vous-même de ce groupe.'
										: undefined}
								>
									<span class="flex min-w-0 items-center gap-2">
										<input
											type="checkbox"
											checked={g.isMember}
											disabled={!data.canEdit || g.selfLocked || busyGroupPk === g.pk}
											onchange={(e) => toggleGroup(g.pk, g.name, g.isMember, e.currentTarget)}
											class="shrink-0 accent-[#69ff0a]"
										/>
										<span class="truncate font-mono text-xs text-[#e7ebe4]">{g.name}</span>
									</span>
									{#if g.selfLocked}
										<Lock class="h-3 w-3 shrink-0 text-[#fffcab]" />
									{:else if busyGroupPk === g.pk}
										<span class="font-mono text-[10px] text-[#69ff0a]">…</span>
									{/if}
								</label>
							{/each}
						</div>
					{/if}
				</div>

				<!-- Administration (super-admins uniquement) -->
				{#if data.groupsBySection.admin.length > 0}
					<div>
						<h3 class="prompt-label mb-2.5 text-[#ff867c]">Administration (super-admins uniquement)</h3>
						<div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
							{#each data.groupsBySection.admin as g (g.pk)}
								<label
									class="flex cursor-pointer items-center justify-between gap-2 rounded-[5px] border px-3 py-2.5 transition-colors {g.isMember
										? 'border-[#ff6b5e]/50 bg-[#ff6b5e]/12'
										: 'border-[rgba(231,235,228,0.12)] bg-[#0f110f] hover:border-[#ff6b5e]/35'} {g.selfLocked
										? 'cursor-not-allowed opacity-65'
										: ''}"
									title={g.selfLocked
										? 'Anti-verrouillage : vous ne pouvez pas vous retirer vous-même de ce groupe.'
										: undefined}
								>
									<span class="flex items-center gap-2.5">
										<input
											type="checkbox"
											checked={g.isMember}
											disabled={!data.canEdit || g.selfLocked || busyGroupPk === g.pk}
											onchange={(e) => toggleGroup(g.pk, g.name, g.isMember, e.currentTarget)}
											class="accent-[#ff6b5e]"
										/>
										<span class="font-mono text-sm text-[#e7ebe4]">{g.name}</span>
									</span>
									{#if g.selfLocked}
										<span class="font-mono text-[10px] text-[#fffcab]">verrouillé</span>
									{:else if busyGroupPk === g.pk}
										<span class="font-mono text-[11px] text-[#ff867c]">…</span>
									{/if}
								</label>
							{/each}
						</div>
					</div>
				{/if}

				{#if data.groupsBySection.other.length > 0}
					<div>
						<h3 class="prompt-label mb-2.5">Autres groupes</h3>
						<div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
							{#each data.groupsBySection.other as g (g.pk)}
								<label
									class="flex cursor-pointer items-center gap-2 rounded-[5px] border px-3 py-2 {g.isMember
										? 'border-[#69ff0a]/35 bg-[#69ff0a]/8'
										: 'border-[rgba(231,235,228,0.12)] bg-[#0f110f]'}"
								>
									<input
										type="checkbox"
										checked={g.isMember}
										disabled={!data.canEdit || busyGroupPk === g.pk}
										onchange={(e) => toggleGroup(g.pk, g.name, g.isMember, e.currentTarget)}
										class="accent-[#69ff0a]"
									/>
									<span class="truncate font-mono text-xs text-[#e7ebe4]">{g.name}</span>
								</label>
							{/each}
						</div>
					</div>
				{/if}
			</div>
		</section>
	</div>

	<!-- Colonne droite (1/3) : Accès effectifs + Actions -->
	<div class="space-y-6">
		<!-- Accès effectifs -->
		<section class="terminal-window overflow-hidden" aria-labelledby="access-heading">
			<div class="terminal-bar px-4 py-2.5 font-mono text-xs text-[#e7ebe4]">
				<h2 id="access-heading">&gt; Accès effectifs ({data.effectiveAccess.length})</h2>
			</div>
			<div class="p-4">
				{#if !data.user.is_active}
					<p class="mb-3 rounded-[4px] border border-[#ff6b5e]/35 bg-[#ff6b5e]/10 px-3 py-2 font-mono text-xs text-[#ff867c]">
						Compte désactivé : connexion bloquée tant qu’il n’est pas réactivé.
					</p>
				{/if}

				{#if data.effectiveAccess.length === 0}
					<p class="text-xs text-[#9ba597]">
						Ce compte n’a accès à aucune application Authentik actuellement.
					</p>
				{:else}
					<ul class="space-y-2">
						{#each data.effectiveAccess as entry (entry.app.pk)}
							<li
								class="rounded-[5px] border border-[rgba(231,235,228,0.1)] bg-[#0f110f] px-3 py-2.5 {entry.suspended
									? 'opacity-65'
									: ''}"
							>
								<div class="flex items-center justify-between gap-2">
									<span class="font-medium text-[#e7ebe4]">{entry.app.name}</span>
									{#if entry.app.launch_url}
										<a
											href={entry.app.launch_url}
											target="_blank"
											rel="noreferrer"
											class="text-[#9ba597] hover:text-[#69ff0a]"
											aria-label="Ouvrir {entry.app.name}"
										>
											<ExternalLink class="h-3.5 w-3.5" />
										</a>
									{/if}
								</div>
								<p class="mt-0.5 font-mono text-xs text-[#69ff0a]">
									{#if entry.viaGroups.length > 0}
										via {entry.viaGroups.join(', ')}
									{:else if entry.unrestricted}
										accès libre (sans liaison)
									{/if}
								</p>
							</li>
						{/each}
					</ul>
				{/if}
			</div>
		</section>

		<!-- Actions -->
		<section class="terminal-window overflow-hidden" aria-labelledby="actions-heading">
			<div class="terminal-bar px-4 py-2.5 font-mono text-xs text-[#e7ebe4]">
				<h2 id="actions-heading">&gt; Actions sur le compte</h2>
			</div>
			<div class="space-y-3 p-4">
				<button
					type="button"
					class="btn-secondary w-full justify-start"
					disabled={!data.canEdit || recoveryBusy}
					onclick={triggerRecovery}
				>
					<KeyRound class="h-4 w-4 text-[#69ff0a]" />
					{recoveryBusy
						? 'Envoi en cours…'
						: 'Envoyer un lien de réinitialisation'}
				</button>

				{#if recoveryLink}
					<div class="space-y-2 rounded-[5px] border border-[#fffcab]/40 bg-[#0f110f] p-3">
						<p class="font-mono text-xs font-medium text-[#fffcab]">
							Lien de récupération (valable 24 h)
						</p>
						{#if recoveryFallbackReason}
							<p class="text-[11px] text-[#9ba597]">{recoveryFallbackReason}</p>
						{/if}
						<div class="rounded border border-[rgba(231,235,228,0.12)] bg-[#161916] p-2 font-mono text-[11px] break-all text-[#69ff0a]">
							{recoveryLink}
						</div>
						<button type="button" class="btn-primary w-full text-xs" onclick={copyRecoveryLink}>
							{#if copiedRecovery}
								<Check class="h-3.5 w-3.5" />
								Lien copié
							{:else}
								<Copy class="h-3.5 w-3.5" />
								Copier le lien
							{/if}
						</button>
					</div>
				{/if}

				<button
					type="button"
					class="{data.user.is_active ? 'btn-danger' : 'btn-primary'} w-full justify-start"
					disabled={!data.canEdit || (data.isSelf && data.user.is_active)}
					title={data.isSelf && data.user.is_active
						? 'Vous ne pouvez pas désactiver votre propre compte.'
						: undefined}
					onclick={() => (toggleActiveOpen = true)}
				>
					<Power class="h-4 w-4" />
					{data.user.is_active ? 'Désactiver le compte' : 'Réactiver le compte'}
				</button>

				<p class="font-mono text-[11px] text-[#9ba597]">
					La suppression définitive d’un compte n’est pas exposée ici : elle reste réservée à l’interface Authentik.
				</p>
			</div>
		</section>
	</div>
</div>

<!-- Historique du journal pour ce compte -->
<section class="terminal-window overflow-hidden" aria-labelledby="history-heading">
	<div class="terminal-bar px-4 py-2.5 font-mono text-xs text-[#e7ebe4]">
		<h2 id="history-heading">&gt; Historique du journal pour ce compte ({data.auditHistory.length})</h2>
	</div>
	{#if data.auditHistory.length === 0}
		<div class="p-5 text-sm text-[#9ba597]">
			Aucune opération consignée sur ce compte pour le moment.
		</div>
	{:else}
		<ul class="divide-y divide-[rgba(231,235,228,0.08)]">
			{#each data.auditHistory as entry (entry.id)}
				<li class="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
					<div>
						<div class="flex flex-wrap items-center gap-2">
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
							{#if entry.details?.groupName}
								<span class="font-mono text-xs text-[#69ff0a]">
									({entry.details.groupName})
								</span>
							{/if}
						</div>
						<p class="mt-0.5 font-mono text-xs text-[#9ba597]">
							par @{entry.actor_username}
							{#if entry.error_message}
								· <span class="text-[#ff867c]">{entry.error_message}</span>
							{/if}
						</p>
					</div>
					<span class="font-mono text-xs text-[#9ba597]">
						{formatDateTimeFr(entry.created_at)}
					</span>
				</li>
			{/each}
		</ul>
	{/if}
</section>

<ConfirmModal
	open={toggleActiveOpen}
	title={data.user.is_active ? 'Désactiver ce compte ?' : 'Réactiver ce compte ?'}
	summary={data.user.is_active
		? `Le compte « ${data.user.name || data.user.username} » (@${data.user.username}) va être désactivé et ne pourra plus se connecter aux services MINITEL.`
		: `Le compte « ${data.user.name || data.user.username} » (@${data.user.username}) va être réactivé et retrouvera l’accès à ses services.`}
	danger={data.user.is_active}
	busy={toggleActiveBusy}
	confirmLabel={data.user.is_active ? 'Désactiver' : 'Réactiver'}
	onConfirm={confirmToggleActive}
	onCancel={() => (toggleActiveOpen = false)}
/>
