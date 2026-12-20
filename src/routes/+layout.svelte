<script lang="ts">
	import '../app.css';
	import { goto } from '$app/navigation';
	import { navigating, page } from '$app/state';
	import {
		AppWindow,
		Building2,
		ExternalLink,
		LayoutDashboard,
		MailPlus,
		ScrollText,
		Shield,
		Terminal,
		Users,
		Wrench
	} from '@lucide/svelte';
	import type { Snippet } from 'svelte';
	import ToastHost from '$lib/components/ToastHost.svelte';
	import type { LayoutData } from './$types';

	let { data, children }: { data: LayoutData; children: Snippet } = $props();

	const navItems = [
		{ href: '/', label: 'Tableau de bord', shortLabel: 'Accueil', icon: LayoutDashboard, shortcut: 'g d' },
		{ href: '/comptes', label: 'Comptes', shortLabel: 'Comptes', icon: Users, shortcut: 'g c' },
		{ href: '/associations', label: 'Associations', shortLabel: 'Assos', icon: Building2, shortcut: 'g a' },
		{ href: '/invitations', label: 'Invitations', shortLabel: 'Invits', icon: MailPlus, shortcut: 'g i' },
		{ href: '/applications', label: 'Applications', shortLabel: 'Applis', icon: AppWindow, shortcut: 'g p' },
		{ href: '/journal', label: 'Journal', shortLabel: 'Journal', icon: ScrollText, shortcut: 'g j' },
		{ href: '/depannage', label: 'Dépannage', shortLabel: 'Dépann.', icon: Wrench, shortcut: 'g r', superadmin: true }
	];
	// Dépannage : réservé aux super-administrateurs (admins-infra).
	const visibleNav = $derived(navItems.filter((i) => !i.superadmin || data.actor?.role === 'superadmin'));

	function isActive(href: string): boolean {
		const pathname = page.url.pathname;
		if (href === '/') return pathname === '/';
		return pathname === href || pathname.startsWith(`${href}/`);
	}

	let pendingG = $state(false);
	let gTimer: ReturnType<typeof setTimeout> | null = null;

	function isEditableElement(target: EventTarget | null): boolean {
		if (!(target instanceof HTMLElement)) return false;
		const tag = target.tagName.toLowerCase();
		return (
			tag === 'input' ||
			tag === 'textarea' ||
			tag === 'select' ||
			target.isContentEditable
		);
	}

	function handleGlobalKeydown(e: KeyboardEvent) {
		if (e.metaKey || e.ctrlKey || e.altKey) return;
		if (isEditableElement(e.target)) return;
		if (document.querySelector('[role="dialog"]')) return;

		if (e.key === '/') {
			e.preventDefault();
			const searchInput = document.getElementById('global-search') as HTMLInputElement | null;
			if (searchInput) {
				searchInput.focus();
				searchInput.select();
			} else {
				goto('/comptes?focus=1');
			}
			return;
		}

		if (pendingG) {
			pendingG = false;
			if (gTimer) clearTimeout(gTimer);
			const key = e.key.toLowerCase();
			if (key === 'c') {
				e.preventDefault();
				goto('/comptes');
			} else if (key === 'i') {
				e.preventDefault();
				goto('/invitations');
			} else if (key === 'd') {
				e.preventDefault();
				goto('/');
			} else if (key === 'a') {
				e.preventDefault();
				goto('/associations');
			} else if (key === 'p') {
				e.preventDefault();
				goto('/applications');
			} else if (key === 'j') {
				e.preventDefault();
				goto('/journal');
			}
			return;
		}

		if (e.key.toLowerCase() === 'g') {
			pendingG = true;
			if (gTimer) clearTimeout(gTimer);
			gTimer = setTimeout(() => {
				pendingG = false;
			}, 900);
		}
	}
</script>

<svelte:window onkeydown={handleGlobalKeydown} />

<svelte:head>
	<title>Console MINITEL</title>
</svelte:head>

<!-- Barre de chargement pendant une navigation : sans elle, un clic sur une
     page lente (données d'Authentik) semblait sans effet (18/12/2026). -->
{#if navigating.to}
	<div
		class="nav-progress fixed inset-x-0 top-0 z-50 h-0.5 bg-[#69ff0a]"
		role="progressbar"
		aria-label="Chargement de la page"
	></div>
{/if}

<div class="min-h-dvh bg-[#0f110f] text-[#e7ebe4]" aria-busy={navigating.to ? 'true' : undefined}>
	<!-- Barre supérieure mobile -->
	<div
		class="sticky top-0 z-30 flex items-center justify-between border-b border-[rgba(105,255,10,0.18)] bg-[#161916]/95 px-3.5 py-2.5 backdrop-blur md:hidden"
	>
		<a href="/" class="flex items-center gap-2">
			<span
				class="flex h-7 w-7 items-center justify-center rounded-[4px] border border-[#69ff0a]/45 bg-[#69ff0a]/10 text-[#69ff0a]"
			>
				<Terminal class="h-4 w-4" />
			</span>
			<span class="terminal-title text-2xl text-[#69ff0a]">MINITEL</span>
		</a>
		<div class="flex items-center gap-2">
			{#if data.actor.isDevSimulated}
				<span
					class="rounded-[4px] border border-[#fffcab]/40 bg-[#fffcab]/10 px-1.5 py-0.5 font-mono text-[10px] text-[#fffcab]"
				>
					DEV
				</span>
			{/if}
			<span
				class="rounded-[4px] border px-2 py-0.5 font-mono text-[11px] {data.actor.role ===
				'superadmin'
					? 'border-[#ff6b5e]/45 bg-[#ff6b5e]/12 text-[#ff867c]'
					: 'border-[#69ff0a]/35 bg-[#69ff0a]/10 text-[#69ff0a]'}"
			>
				{data.actor.role === 'superadmin' ? 'Super-admin' : 'Admin'}
			</span>
		</div>
	</div>

	<!-- Barre latérale bureau -->
	<aside
		class="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-[rgba(231,235,228,0.12)] bg-[#161916] md:flex"
		aria-label="Navigation principale"
	>
		<div class="border-b border-[rgba(105,255,10,0.18)] px-4 py-4">
			<a href="/" class="flex items-center gap-2.5">
				<span
					class="flex h-9 w-9 shrink-0 items-center justify-center rounded-[5px] border border-[#69ff0a]/45 bg-[#69ff0a]/10 text-[#69ff0a] shadow-[0_0_12px_rgba(105,255,10,0.15)]"
				>
					<Terminal class="h-5 w-5" />
				</span>
				<div>
					<div class="terminal-title text-3xl leading-none text-[#69ff0a]">MINITEL</div>
					<div class="font-mono text-[11px] text-[#9ba597]">console.ismin</div>
				</div>
			</a>
		</div>

		<nav class="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Sections">
			{#each visibleNav as item (item.href)}
				{@const active = isActive(item.href)}
				<a
					href={item.href}
					aria-current={active ? 'page' : undefined}
					class="group flex items-center justify-between rounded-[5px] border px-3 py-2 text-sm transition-colors {active
						? 'border-[#69ff0a]/40 bg-[#69ff0a]/10 text-[#69ff0a]'
						: 'border-transparent text-[#e7ebe4]/85 hover:border-[rgba(231,235,228,0.12)] hover:bg-[#1e221d] hover:text-[#fffcab]'}"
				>
					<span class="flex items-center gap-2.5">
						<item.icon class="h-4 w-4 shrink-0" />
						<span class="font-medium">{item.label}</span>
					</span>
					<kbd
						class="hidden rounded border border-[rgba(231,235,228,0.12)] bg-[#0f110f] px-1.5 py-0.5 font-mono text-[10px] text-[#9ba597] lg:inline"
					>
						{item.shortcut}
					</kbd>
				</a>
			{/each}
		</nav>

		<div class="space-y-3 border-t border-[rgba(231,235,228,0.12)] p-3.5">
			<div class="rounded-[5px] border border-[rgba(231,235,228,0.1)] bg-[#0f110f] px-3 py-2 font-mono text-[11px] text-[#9ba597]">
				<div class="flex items-center justify-between">
					<span>Recherche rapide</span>
					<kbd class="rounded border border-[rgba(231,235,228,0.15)] px-1.5 text-[#e7ebe4]">/</kbd>
				</div>
				{#if pendingG}
					<div class="mt-1 text-[#69ff0a]">&gt; g + [d|c|a|i|p|j]…</div>
				{/if}
			</div>

			<div class="rounded-[5px] border border-[rgba(231,235,228,0.12)] bg-[#1e221d]/60 p-3">
				<div class="flex items-center justify-between gap-2">
					<span class="truncate text-sm font-medium text-[#e7ebe4]">{data.actor.name}</span>
					{#if data.actor.role === 'superadmin'}
						<Shield class="h-3.5 w-3.5 shrink-0 text-[#ff6b5e]" aria-label="Super-administrateur" />
					{/if}
				</div>
				<div class="truncate font-mono text-xs text-[#9ba597]">@{data.actor.username}</div>
				<div class="mt-2 flex flex-wrap items-center gap-1.5">
					<span
						class="rounded-[4px] border px-2 py-0.5 font-mono text-[10px] {data.actor.role ===
						'superadmin'
							? 'border-[#ff6b5e]/45 bg-[#ff6b5e]/12 text-[#ff867c]'
							: 'border-[#69ff0a]/35 bg-[#69ff0a]/10 text-[#69ff0a]'}"
					>
						{data.actor.role === 'superadmin' ? 'Super-admin' : 'Admin MINITEL'}
					</span>
					{#if data.actor.isDevSimulated}
						<span
							class="rounded-[4px] border border-[#fffcab]/40 bg-[#fffcab]/10 px-1.5 py-0.5 font-mono text-[10px] text-[#fffcab]"
						>
							DEV_FAKE_USER
						</span>
					{/if}
				</div>
				<a
					href="{data.publicConfig.authentikPublicUrl}/if/user/"
					target="_blank"
					rel="noreferrer"
					class="mt-2.5 inline-flex items-center gap-1 font-mono text-[11px] text-[#9ba597] hover:text-[#69ff0a]"
				>
					<span>Portail Authentik</span>
					<ExternalLink class="h-3 w-3" />
				</a>
			</div>
		</div>
	</aside>

	<!-- Contenu principal -->
	<main class="min-w-0 px-3.5 pt-4 pb-24 sm:px-6 md:ml-64 md:px-8 md:py-7">
		<div class="mx-auto max-w-6xl space-y-6">
			{@render children()}
		</div>
	</main>

	<!-- Barre de navigation inférieure sur téléphone -->
	<nav
		class="fixed inset-x-0 bottom-0 z-30 grid grid-cols-6 border-t border-[rgba(105,255,10,0.2)] bg-[#161916]/95 backdrop-blur md:hidden"
		aria-label="Navigation mobile"
	>
		{#each visibleNav as item (item.href)}
			{@const active = isActive(item.href)}
			<a
				href={item.href}
				aria-current={active ? 'page' : undefined}
				class="flex min-h-[58px] flex-col items-center justify-center gap-1 px-1 py-1.5 text-[10px] font-medium transition-colors {active
					? 'bg-[#69ff0a]/10 text-[#69ff0a]'
					: 'text-[#9ba597] hover:text-[#e7ebe4]'}"
			>
				<item.icon class="h-4 w-4 shrink-0" />
				<span class="truncate font-mono">{item.shortLabel}</span>
			</a>
		{/each}
	</nav>

	<ToastHost />
</div>

<style>
	.nav-progress {
		transform-origin: left;
		animation: nav-progress 8s cubic-bezier(0.1, 0.7, 0.2, 1) forwards;
	}
	@keyframes nav-progress {
		from {
			transform: scaleX(0.05);
		}
		to {
			transform: scaleX(0.95);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.nav-progress {
			animation: none;
			transform: none;
			opacity: 0.6;
		}
	}
</style>
