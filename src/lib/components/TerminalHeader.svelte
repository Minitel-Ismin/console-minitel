<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		path: string;
		title: string;
		subtitle?: string;
		actions?: Snippet;
	}

	let { path, title, subtitle, actions }: Props = $props();
</script>

<header class="terminal-window-accent overflow-hidden">
	<div class="terminal-bar flex items-center justify-between gap-2 px-3.5 py-2 text-xs text-[#9ba597]">
		<div class="flex min-w-0 items-center gap-2">
			<span class="inline-flex shrink-0 items-center gap-1.5" aria-hidden="true">
				<span class="h-2 w-2 rounded-full bg-[#69ff0a]/80"></span>
				<span class="h-2 w-2 rounded-full bg-[#fffcab]/50"></span>
				<span class="h-2 w-2 rounded-full bg-[#e7ebe4]/20"></span>
			</span>
			<span class="truncate font-mono text-[#e7ebe4]">{path}</span>
		</div>
		<span class="hidden shrink-0 font-mono text-[11px] text-[#9ba597] sm:inline">
			Europe/Paris
		</span>
	</div>
	<div class="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-end sm:justify-between sm:px-5">
		<div class="min-w-0">
			<h1 class="terminal-title text-4xl text-[#e7ebe4] sm:text-5xl">
				{title}<span class="terminal-cursor" aria-hidden="true">█</span>
			</h1>
			{#if subtitle}
				<p class="mt-1.5 text-sm text-[#9ba597]">{subtitle}</p>
			{/if}
		</div>
		{#if actions}
			<div class="flex shrink-0 flex-wrap items-center gap-2">
				{@render actions()}
			</div>
		{/if}
	</div>
</header>
