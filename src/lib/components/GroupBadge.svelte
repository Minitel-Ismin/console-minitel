<script lang="ts">
	import { getGroupChipStyle } from '$lib/domain/format';

	interface Props {
		name: string;
		href?: string;
		size?: 'xs' | 'sm';
	}

	let { name, href, size = 'xs' }: Props = $props();
	const style = $derived(getGroupChipStyle(name));
	const sizeClass = $derived(size === 'sm' ? 'px-2.5 py-0.5 text-xs' : 'px-2 py-0.5 text-[11px]');
</script>

{#if href}
	<a
		{href}
		class="inline-flex items-center rounded-[4px] border font-mono font-medium transition-opacity hover:opacity-85 {sizeClass}"
		style="background-color: {style.bg}; border-color: {style.border}; color: {style.text};"
	>
		{name}
	</a>
{:else}
	<span
		class="inline-flex items-center rounded-[4px] border font-mono font-medium {sizeClass}"
		style="background-color: {style.bg}; border-color: {style.border}; color: {style.text};"
	>
		{name}
	</span>
{/if}
