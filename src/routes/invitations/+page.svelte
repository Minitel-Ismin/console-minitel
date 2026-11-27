<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import {
		Copy,
		MailPlus,
		QrCode,
		Trash2
	} from '@lucide/svelte';
	import ConfirmModal from '$lib/components/ConfirmModal.svelte';
	import GroupBadge from '$lib/components/GroupBadge.svelte';
	import QrDisplayModal from '$lib/components/QrDisplayModal.svelte';
	import TerminalHeader from '$lib/components/TerminalHeader.svelte';
	import { formatDateTimeFr, formatRelativeFr } from '$lib/domain/format';
	import type { ExpirationPreset } from '$lib/domain/invitations';
	import { toasts } from '$lib/stores/toasts.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	let categorySlug = $state('');
	let lastInitialCategory = $state('');
	let singleUse = $state(true);
	let preset = $state<ExpirationPreset>('7d');
	let customExpires = $state('');
	let creating = $state(false);

	let qrModal = $state<{
		open: boolean;
		name: string;
		categoryLabel: string;
		link: string;
		qrSvg: string;
		expires: string | null;
		singleUse: boolean;
	}>({
		open: false,
		name: '',
		categoryLabel: '',
		link: '',
		qrSvg: '',
		expires: null,
		singleUse: true
	});

	let deleteTarget = $state<{ pk: string; name: string } | null>(null);
	let deleteBusy = $state(false);
	let cleanupOpen = $state(false);
	let cleanupBusy = $state(false);

	$effect(() => {
		if (data.initialCategory && data.initialCategory !== lastInitialCategory) {
			lastInitialCategory = data.initialCategory;
			categorySlug = data.initialCategory;
		}
	});

	async function handleCreate(e: SubmitEvent) {
		e.preventDefault();
		if (!categorySlug) return;
		creating = true;
		try {
			const payloadBody: Record<string, unknown> = {
				categorySlug,
				singleUse,
				preset
			};
			if (preset === 'custom') {
				if (!customExpires) {
					toasts.push({
						kind: 'error',
						title: 'Date requise',
						description: "Choisissez une date et heure d'expiration."
					});
					creating = false;
					return;
				}
				payloadBody.customExpires = new Date(customExpires).toISOString();
			}

			const res = await fetch('/api/invitations', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(payloadBody)
			});
			const payload = await res.json();
			if (!res.ok) {
				toasts.push({
					kind: 'error',
					title: 'Création impossible',
					description: payload.error || 'Vérifiez les paramètres.'
				});
				return;
			}

			toasts.push({
				kind: 'success',
				title: `Invitation ${payload.invitation.name} créée`
			});

			qrModal = {
				open: true,
				name: payload.invitation.name,
				categoryLabel: payload.categoryLabel,
				link: payload.link,
				qrSvg: payload.qrSvg,
				expires: payload.invitation.expires,
				singleUse: payload.invitation.single_use
			};

			await invalidateAll();
		} catch {
			toasts.push({ kind: 'error', title: 'Erreur réseau lors de la création' });
		} finally {
			creating = false;
		}
	}

	async function copyText(link: string) {
		try {
			await navigator.clipboard.writeText(link);
			toasts.push({ kind: 'success', title: 'Lien d’invitation copié' });
		} catch {
			toasts.push({ kind: 'error', title: 'Copie automatique impossible' });
		}
	}

	async function confirmDeleteOne() {
		if (!deleteTarget) return;
		deleteBusy = true;
		try {
			const res = await fetch(`/api/invitations/${encodeURIComponent(deleteTarget.pk)}`, {
				method: 'DELETE'
			});
			const payload = await res.json();
			if (!res.ok) {
				toasts.push({
					kind: 'error',
					title: 'Suppression impossible',
					description: payload.error || 'Erreur Authentik.'
				});
				return;
			}
			toasts.push({ kind: 'success', title: `Invitation ${deleteTarget.name} supprimée` });
			deleteTarget = null;
			await invalidateAll();
		} catch {
			toasts.push({ kind: 'error', title: 'Erreur réseau' });
		} finally {
			deleteBusy = false;
		}
	}

	async function confirmCleanupExpired() {
		cleanupBusy = true;
		try {
			const res = await fetch('/api/invitations/cleanup', { method: 'POST' });
			const payload = await res.json();
			if (!res.ok) {
				toasts.push({
					kind: 'error',
					title: 'Nettoyage impossible',
					description: payload.error || 'Erreur Authentik.'
				});
				return;
			}
			toasts.push({
				kind: 'success',
				title: `${payload.deletedCount} invitation${payload.deletedCount > 1 ? 's' : ''} expirée${payload.deletedCount > 1 ? 's' : ''} supprimée${payload.deletedCount > 1 ? 's' : ''}`
			});
			cleanupOpen = false;
			await invalidateAll();
		} catch {
			toasts.push({ kind: 'error', title: 'Erreur réseau' });
		} finally {
			cleanupBusy = false;
		}
	}

	const presetOptions: Array<{ value: ExpirationPreset; label: string }> = [
		{ value: '24h', label: '24 h' },
		{ value: '3d', label: '3 jours' },
		{ value: '7d', label: '7 jours' },
		{ value: '30d', label: '30 jours' },
		{ value: 'custom', label: 'Date libre' }
	];
</script>

<svelte:head>
	<title>Invitations — Console MINITEL</title>
</svelte:head>

<TerminalHeader
	path="~/minitel/invitations"
	title="Invitations"
	subtitle="Créez des liens d’inscription temporaires avec QR code pour les élèves et associations."
/>

<!-- Formulaire de création en 3 champs -->
<section class="terminal-window-accent overflow-hidden" aria-labelledby="create-invite-heading">
	<div class="terminal-bar px-4 py-2.5 font-mono text-xs text-[#69ff0a]">
		<h2 id="create-invite-heading">&gt; Créer une invitation</h2>
	</div>

	{#if data.categories.length === 0}
		<div class="p-5 text-sm text-[#9ba597]">
			Aucun flux <code class="font-mono text-[#e7ebe4]">minitel-invitation-*</code> détecté dans Authentik.
		</div>
	{:else}
		<form class="space-y-4 p-4 sm:p-5" onsubmit={handleCreate}>
			<div class="grid grid-cols-1 gap-4 md:grid-cols-3">
				<!-- 1. Catégorie -->
				<div>
					<label for="invite-category" class="prompt-label mb-1.5 block">Catégorie</label>
					<select
						id="invite-category"
						bind:value={categorySlug}
						required
						class="input-terminal font-mono text-xs"
					>
						<optgroup label="Statuts">
							{#each data.categories.filter((c) => c.kind === 'status') as cat (cat.flowPk)}
								<option value={cat.slug}>{cat.label} ({cat.groupName ?? cat.slug})</option>
							{/each}
						</optgroup>
						<optgroup label="Associations">
							{#each data.categories.filter((c) => c.kind === 'association') as cat (cat.flowPk)}
								<option value={cat.slug}>{cat.label}</option>
							{/each}
						</optgroup>
					</select>
				</div>

				<!-- 2. Usage -->
				<div>
					<span class="prompt-label mb-1.5 block">Usage</span>
					<div class="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Usage de l'invitation">
						<button
							type="button"
							role="radio"
							aria-checked={singleUse}
							class="rounded-[5px] border px-3 py-2 font-mono text-xs transition-colors {singleUse
								? 'border-[#69ff0a] bg-[#69ff0a]/15 text-[#69ff0a]'
								: 'border-[rgba(231,235,228,0.14)] bg-[#0f110f] text-[#9ba597] hover:text-[#e7ebe4]'}"
							onclick={() => (singleUse = true)}
						>
							Unique
						</button>
						<button
							type="button"
							role="radio"
							aria-checked={!singleUse}
							class="rounded-[5px] border px-3 py-2 font-mono text-xs transition-colors {!singleUse
								? 'border-[#69ff0a] bg-[#69ff0a]/15 text-[#69ff0a]'
								: 'border-[rgba(231,235,228,0.14)] bg-[#0f110f] text-[#9ba597] hover:text-[#e7ebe4]'}"
							onclick={() => (singleUse = false)}
						>
							Partagé
						</button>
					</div>
				</div>

				<!-- 3. Expiration -->
				<div>
					<label for="invite-preset" class="prompt-label mb-1.5 block">Expiration (obligatoire)</label>
					<select
						id="invite-preset"
						bind:value={preset}
						class="input-terminal font-mono text-xs"
					>
						{#each presetOptions as opt (opt.value)}
							<option value={opt.value}>{opt.label}</option>
						{/each}
					</select>
				</div>
			</div>

			{#if preset === 'custom'}
				<div class="max-w-xs">
					<label for="invite-custom-date" class="prompt-label mb-1.5 block">Date et heure d’expiration</label>
					<input
						id="invite-custom-date"
						type="datetime-local"
						bind:value={customExpires}
						required
						class="input-terminal font-mono text-xs"
					/>
				</div>
			{/if}

			<div class="flex flex-wrap items-center justify-between gap-3 pt-1">
				<p class="font-mono text-[11px] text-[#9ba597]">
					Le nom du lien est généré automatiquement (<code class="text-[#e7ebe4]">{categorySlug || 'cat'}-AAAAMMJJ-xxxx</code>).
				</p>
				<button type="submit" class="btn-primary" disabled={creating}>
					<MailPlus class="h-4 w-4" />
					{creating ? 'Création…' : 'Générer le lien et le QR code'}
				</button>
			</div>
		</form>
	{/if}
</section>

<!-- Invitations actives -->
<section class="terminal-window overflow-hidden" aria-labelledby="active-invites-heading">
	<div class="terminal-bar flex items-center justify-between px-4 py-2.5">
		<h2 id="active-invites-heading" class="font-mono text-xs text-[#e7ebe4]">
			&gt; Invitations actives ({data.activeInvitations.length})
		</h2>
	</div>

	{#if data.activeInvitations.length === 0}
		<div class="p-6 text-center text-sm text-[#9ba597]">
			Aucune invitation active pour le moment. Utilisez le formulaire ci-dessus pour en générer une.
		</div>
	{:else}
		<ul class="divide-y divide-[rgba(231,235,228,0.08)]">
			{#each data.activeInvitations as inv (inv.pk)}
				<li class="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
					<div class="min-w-0 space-y-1">
						<div class="flex flex-wrap items-center gap-2">
							<span class="font-mono text-sm font-semibold text-[#e7ebe4]">{inv.name}</span>
							<GroupBadge name={inv.categoryLabel} />
							<span
								class="rounded-[4px] border border-[rgba(231,235,228,0.16)] bg-[#0f110f] px-2 py-0.5 font-mono text-[11px] text-[#9ba597]"
							>
								{inv.singleUse ? 'Usage unique' : 'Partagé'}
							</span>
						</div>
						<div class="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs text-[#9ba597]">
							<span>
								Expire : <strong class="text-[#e7ebe4]">{formatDateTimeFr(inv.expires)}</strong>
								{#if inv.expires}
									({formatRelativeFr(inv.expires)})
								{/if}
							</span>
							<span>Créée par : {inv.createdBy}</span>
						</div>
					</div>

					<div class="flex shrink-0 flex-wrap items-center gap-2">
						{#if inv.link}
							<button
								type="button"
								class="btn-secondary py-1.5 text-xs"
								onclick={() => copyText(inv.link!)}
							>
								<Copy class="h-3.5 w-3.5 text-[#69ff0a]" />
								Copier
							</button>
							<button
								type="button"
								class="btn-secondary py-1.5 text-xs"
								onclick={() => {
									qrModal = {
										open: true,
										name: inv.name,
										categoryLabel: inv.categoryLabel,
										link: inv.link!,
										qrSvg: inv.qrSvg,
										expires: inv.expires,
										singleUse: inv.singleUse
									};
								}}
							>
								<QrCode class="h-3.5 w-3.5 text-[#fffcab]" />
								QR code
							</button>
						{/if}
						<button
							type="button"
							class="btn-danger py-1.5 text-xs"
							aria-label="Supprimer l'invitation {inv.name}"
							onclick={() => (deleteTarget = { pk: inv.pk, name: inv.name })}
						>
							<Trash2 class="h-3.5 w-3.5" />
							Supprimer
						</button>
					</div>
				</li>
			{/each}
		</ul>
	{/if}
</section>

<!-- Invitations expirées -->
{#if data.expiredInvitations.length > 0}
	<section class="terminal-window overflow-hidden opacity-85" aria-labelledby="expired-invites-heading">
		<div class="terminal-bar flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
			<h2 id="expired-invites-heading" class="font-mono text-xs text-[#9ba597]">
				&gt; Invitations expirées ({data.expiredInvitations.length})
			</h2>
			<button
				type="button"
				class="btn-danger py-1 text-xs"
				onclick={() => (cleanupOpen = true)}
			>
				<Trash2 class="h-3.5 w-3.5" />
				Tout nettoyer
			</button>
		</div>

		<ul class="divide-y divide-[rgba(231,235,228,0.06)]">
			{#each data.expiredInvitations as inv (inv.pk)}
				<li class="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-[#9ba597]">
					<div class="min-w-0">
						<div class="flex flex-wrap items-center gap-2">
							<span class="font-mono text-sm line-through">{inv.name}</span>
							<span class="rounded bg-[#1e221d] px-1.5 py-0.5 font-mono text-[10px]">
								{inv.categoryLabel}
							</span>
							<span class="rounded bg-[#ff6b5e]/15 px-1.5 py-0.5 font-mono text-[10px] text-[#ff867c]">
								Expirée
							</span>
						</div>
						<p class="mt-0.5 font-mono text-[11px]">
							Expirée le {formatDateTimeFr(inv.expires)} · par {inv.createdBy}
						</p>
					</div>
					<button
						type="button"
						class="btn-secondary py-1 text-xs"
						aria-label="Supprimer {inv.name}"
						onclick={() => (deleteTarget = { pk: inv.pk, name: inv.name })}
					>
						<Trash2 class="h-3.5 w-3.5" />
					</button>
				</li>
			{/each}
		</ul>
	</section>
{/if}

<QrDisplayModal
	open={qrModal.open}
	name={qrModal.name}
	categoryLabel={qrModal.categoryLabel}
	link={qrModal.link}
	qrSvg={qrModal.qrSvg}
	expires={qrModal.expires}
	singleUse={qrModal.singleUse}
	onClose={() => (qrModal.open = false)}
/>

<ConfirmModal
	open={Boolean(deleteTarget)}
	title="Supprimer cette invitation ?"
	summary={deleteTarget
		? `L’invitation « ${deleteTarget.name} » sera définitivement supprimée d’Authentik et son lien ne fonctionnera plus.`
		: ''}
	danger={true}
	busy={deleteBusy}
	confirmLabel="Supprimer"
	onConfirm={confirmDeleteOne}
	onCancel={() => (deleteTarget = null)}
/>

<ConfirmModal
	open={cleanupOpen}
	title="Nettoyer toutes les invitations expirées ?"
	summary="{data.expiredInvitations.length} invitation{data.expiredInvitations.length > 1 ? 's' : ''} expirée{data.expiredInvitations.length > 1 ? 's' : ''} {data.expiredInvitations.length > 1 ? 'vont être supprimées' : 'va être supprimée'} d’Authentik."
	danger={true}
	busy={cleanupBusy}
	confirmLabel="Tout nettoyer"
	onConfirm={confirmCleanupExpired}
	onCancel={() => (cleanupOpen = false)}
/>
