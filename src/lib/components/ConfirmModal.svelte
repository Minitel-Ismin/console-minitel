<script lang="ts">
	import { AlertTriangle, X } from '@lucide/svelte';

	interface Props {
		open: boolean;
		title: string;
		summary: string;
		details?: string;
		confirmLabel?: string;
		cancelLabel?: string;
		danger?: boolean;
		busy?: boolean;
		onConfirm: () => void | Promise<void>;
		onCancel: () => void;
	}

	let {
		open,
		title,
		summary,
		details,
		confirmLabel = 'Confirmer',
		cancelLabel = 'Annuler',
		danger = false,
		busy = false,
		onConfirm,
		onCancel
	}: Props = $props();

	function handleKeydown(e: KeyboardEvent) {
		if (open && e.key === 'Escape' && !busy) {
			e.preventDefault();
			onCancel();
		}
	}
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open}
	<div
		class="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[2px]"
		role="presentation"
		onclick={(e) => {
			if (e.target === e.currentTarget && !busy) onCancel();
		}}
	>
		<div
			class="w-full max-w-md overflow-hidden rounded-[6px] border bg-[#161916] shadow-2xl {danger
				? 'border-[#ff6b5e]/50'
				: 'border-[#69ff0a]/35'}"
			role="dialog"
			aria-modal="true"
			aria-labelledby="confirm-modal-title"
		>
			<div class="terminal-bar flex items-center justify-between px-4 py-2.5 text-xs">
				<span class="font-mono text-[#9ba597]">~/minitel/confirmation</span>
				<button
					type="button"
					class="rounded p-1 text-[#9ba597] hover:text-[#e7ebe4]"
					aria-label="Fermer la fenêtre de confirmation"
					disabled={busy}
					onclick={onCancel}
				>
					<X class="h-4 w-4" />
				</button>
			</div>

			<div class="p-5">
				<div class="flex items-start gap-3">
					<div
						class="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[5px] border {danger
							? 'border-[#ff6b5e]/40 bg-[#ff6b5e]/10 text-[#ff6b5e]'
							: 'border-[#69ff0a]/30 bg-[#69ff0a]/10 text-[#69ff0a]'}"
					>
						<AlertTriangle class="h-5 w-5" />
					</div>
					<div class="min-w-0">
						<h2 id="confirm-modal-title" class="text-base font-semibold text-[#e7ebe4]">
							{title}
						</h2>
						<p class="mt-1.5 text-sm leading-relaxed text-[#e7ebe4]">{summary}</p>
						{#if details}
							<p class="mt-2 font-mono text-xs text-[#9ba597]">{details}</p>
						{/if}
					</div>
				</div>

				<div class="mt-6 flex flex-wrap justify-end gap-2">
					<button type="button" class="btn-secondary" disabled={busy} onclick={onCancel}>
						{cancelLabel}
					</button>
					<button
						type="button"
						class={danger ? 'btn-danger' : 'btn-primary'}
						disabled={busy}
						onclick={onConfirm}
					>
						{busy ? 'Exécution…' : confirmLabel}
					</button>
				</div>
			</div>
		</div>
	</div>
{/if}
