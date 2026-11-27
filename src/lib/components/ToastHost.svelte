<script lang="ts">
	import { CheckCircle2, Info, OctagonAlert, X } from '@lucide/svelte';
	import { toasts } from '$lib/stores/toasts.svelte';
</script>

<div
	class="pointer-events-none fixed right-3 bottom-20 z-50 flex w-[calc(100vw-1.5rem)] max-w-sm flex-col gap-2 md:right-5 md:bottom-5"
	aria-live="polite"
	aria-atomic="false"
>
	{#each toasts.items as toast (toast.id)}
		<div
			class="pointer-events-auto flex items-start gap-3 rounded-[6px] border bg-[#161916] px-3.5 py-3 shadow-xl {toast.kind ===
			'error'
				? 'border-[#ff6b5e]/55'
				: toast.kind === 'success'
					? 'border-[#69ff0a]/45'
					: 'border-[#e7ebe4]/25'}"
			role="status"
		>
			<div class="mt-0.5 shrink-0">
				{#if toast.kind === 'success'}
					<CheckCircle2 class="h-4 w-4 text-[#69ff0a]" />
				{:else if toast.kind === 'error'}
					<OctagonAlert class="h-4 w-4 text-[#ff6b5e]" />
				{:else}
					<Info class="h-4 w-4 text-[#fffcab]" />
				{/if}
			</div>
			<div class="min-w-0 flex-1">
				<p class="text-sm font-medium text-[#e7ebe4]">{toast.title}</p>
				{#if toast.description}
					<p class="mt-0.5 text-xs text-[#9ba597]">{toast.description}</p>
				{/if}
				{#if toast.actionLabel && toast.onAction}
					<button
						type="button"
						class="mt-2 font-mono text-xs font-medium text-[#69ff0a] underline decoration-[#69ff0a]/50 underline-offset-2 hover:text-[#fffcab]"
						onclick={async () => {
							const fn = toast.onAction;
							toasts.dismiss(toast.id);
							if (fn) await fn();
						}}
					>
						{toast.actionLabel}
					</button>
				{/if}
			</div>
			<button
				type="button"
				class="shrink-0 rounded p-0.5 text-[#9ba597] hover:text-[#e7ebe4]"
				aria-label="Fermer la notification"
				onclick={() => toasts.dismiss(toast.id)}
			>
				<X class="h-4 w-4" />
			</button>
		</div>
	{/each}
</div>
