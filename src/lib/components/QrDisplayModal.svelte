<script lang="ts">
	import { Check, Copy, Maximize2, Minimize2, X } from '@lucide/svelte';
	import { formatLongDateTimeFr } from '$lib/domain/format';
	import { toasts } from '$lib/stores/toasts.svelte';

	interface Props {
		open: boolean;
		name: string;
		categoryLabel: string;
		link: string;
		qrSvg: string;
		expires: string | null;
		singleUse: boolean;
		onClose: () => void;
	}

	let { open, name, categoryLabel, link, qrSvg, expires, singleUse, onClose }: Props = $props();

	// Le SVG du QR code est affiché comme image (audit 2026-12) : plus
	// d'insertion HTML brute, un SVG ne peut alors exécuter aucun script.
	const qrSrc = $derived(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(qrSvg)}`);

	let copied = $state(false);
	let amphiMode = $state(false);

	async function copyLink() {
		try {
			await navigator.clipboard.writeText(link);
			copied = true;
			toasts.push({ kind: 'success', title: 'Lien d’invitation copié dans le presse-papiers' });
			setTimeout(() => {
				copied = false;
			}, 2500);
		} catch {
			toasts.push({
				kind: 'error',
				title: 'Copie automatique impossible',
				description: 'Sélectionnez le lien manuellement pour le copier.'
			});
		}
	}

	function handleKeydown(e: KeyboardEvent) {
		if (!open) return;
		if (e.key === 'Escape') {
			e.preventDefault();
			if (amphiMode) {
				amphiMode = false;
			} else {
				onClose();
			}
		}
	}
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open}
	{#if amphiMode}
		<div
			class="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0f110f] p-6 text-center"
			role="dialog"
			aria-modal="true"
			aria-label="Mode projection amphithéâtre"
		>
			<div class="mb-4 flex items-center gap-3">
				<span class="terminal-title text-4xl text-[#69ff0a] sm:text-6xl">
					MINITEL // {categoryLabel}
				</span>
			</div>
			<div class="rounded-[8px] border-2 border-[#69ff0a] bg-white p-5 shadow-[0_0_40px_rgba(105,255,10,0.22)]">
				<img class="h-72 w-72 sm:h-96 sm:w-96" src={qrSrc} alt="QR code de l’invitation" />
			</div>
			<p class="mt-6 max-w-2xl break-all font-mono text-sm text-[#e7ebe4] sm:text-base">{link}</p>
			<p class="mt-2 font-mono text-xs text-[#9ba597]">
				{singleUse ? 'Usage unique' : 'Lien partagé'}
				{#if expires}
					· Expire le {formatLongDateTimeFr(expires)}
				{/if}
			</p>
			<div class="mt-6 flex flex-wrap justify-center gap-3">
				<button type="button" class="btn-primary" onclick={copyLink}>
					{#if copied}
						<Check class="h-4 w-4" />
						Copié
					{:else}
						<Copy class="h-4 w-4" />
						Copier le lien
					{/if}
				</button>
				<button type="button" class="btn-secondary" onclick={() => (amphiMode = false)}>
					<Minimize2 class="h-4 w-4" />
					Quitter le mode amphi
				</button>
			</div>
		</div>
	{:else}
		<div
			class="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[2px]"
			role="presentation"
			onclick={(e) => {
				if (e.target === e.currentTarget) onClose();
			}}
		>
			<div
				class="w-full max-w-lg overflow-hidden rounded-[6px] border border-[#69ff0a]/35 bg-[#161916] shadow-2xl"
				role="dialog"
				aria-modal="true"
				aria-labelledby="qr-modal-title"
			>
				<div class="terminal-bar flex items-center justify-between px-4 py-2.5 text-xs">
					<span class="truncate font-mono text-[#69ff0a]">~/minitel/invitations/{name}</span>
					<button
						type="button"
						class="rounded p-1 text-[#9ba597] hover:text-[#e7ebe4]"
						aria-label="Fermer"
						onclick={onClose}
					>
						<X class="h-4 w-4" />
					</button>
				</div>

				<div class="space-y-4 p-5">
					<div>
						<h2 id="qr-modal-title" class="terminal-title text-3xl text-[#e7ebe4]">
							Invitation {categoryLabel}
						</h2>
						<p class="mt-1 font-mono text-xs text-[#9ba597]">
							{singleUse ? 'Usage unique' : 'Usage partagé'}
							{#if expires}
								· Expire le {formatLongDateTimeFr(expires)}
							{/if}
						</p>
					</div>

					<div class="flex justify-center">
						<div class="rounded-[6px] border border-[#69ff0a]/40 bg-white p-3">
							<img class="h-52 w-52" src={qrSrc} alt="QR code de l’invitation" />
						</div>
					</div>

					<div>
						<span class="prompt-label mb-1.5 block">Lien d’inscription</span>
						<div class="rounded-[5px] border border-[#69ff0a]/25 bg-[#0f110f] p-3 font-mono text-xs break-all text-[#69ff0a]">
							{link}
						</div>
					</div>

					<div class="flex flex-wrap justify-between gap-2 pt-1">
						<button type="button" class="btn-secondary" onclick={() => (amphiMode = true)}>
							<Maximize2 class="h-4 w-4" />
							Afficher en amphi
						</button>
						<div class="flex gap-2">
							<button type="button" class="btn-primary" onclick={copyLink}>
								{#if copied}
									<Check class="h-4 w-4" />
									Copié
								{:else}
									<Copy class="h-4 w-4" />
									Copier
								{/if}
							</button>
							<button type="button" class="btn-secondary" onclick={onClose}>Fermer</button>
						</div>
					</div>
				</div>
			</div>
		</div>
	{/if}
{/if}
