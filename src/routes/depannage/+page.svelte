<script lang="ts">
	import { ExternalLink, Info, RotateCw, ServerCrash } from '@lucide/svelte';
	import { invalidateAll } from '$app/navigation';
	import ConfirmModal from '$lib/components/ConfirmModal.svelte';
	import TerminalHeader from '$lib/components/TerminalHeader.svelte';
	import { toasts } from '$lib/stores/toasts.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
	let attente = $state<{ hote: string; service: string } | null>(null);
	let busy = $state(false);

	const ilos = [
		{ nom: 'Sakura', url: 'https://10.163.0.21' },
		{ nom: 'Victoria', url: 'https://10.163.0.22' },
		{ nom: 'Isadora', url: 'https://10.163.0.23', alerte: 'Wi-Fi de toute la résidence : jamais sans raison grave.' }
	];

	function couleur(etat: string): string {
		if (etat === 'active') return 'text-[#69ff0a]';
		if (etat === 'activating' || etat === 'reloading') return 'text-[#fffcab]';
		return 'text-[#ff6b6b]';
	}

	async function confirmer() {
		if (!attente) return;
		busy = true;
		const { hote, service } = attente;
		try {
			const res = await fetch('/api/depannage', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ hote, service })
			});
			const corps = await res.json().catch(() => ({}));
			if (res.ok) {
				toasts.push({ kind: 'success', title: `${service} redémarré sur ${hote}` });
				attente = null;
				await invalidateAll();
			} else {
				toasts.push({ kind: 'error', title: 'Redémarrage refusé', description: corps.error || `Erreur HTTP ${res.status}` });
			}
		} catch {
			toasts.push({ kind: 'error', title: 'Erreur réseau', description: 'La console a peut-être redémarré avec Caddy : rechargez la page.' });
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head>
	<title>Dépannage — Console MINITEL</title>
</svelte:head>

<TerminalHeader
	path="~/minitel/depannage"
	title="Dépannage"
	subtitle="Redémarrer un service qui bugue, sur une liste fermée par machine. Chaque action est journalisée."
/>

<div class="flex items-start gap-3 rounded-[6px] border border-[rgba(231,235,228,0.14)] bg-[#161916] px-4 py-3 text-xs text-[#9ba597]">
	<Info class="mt-0.5 h-4 w-4 shrink-0 text-[#69ff0a]" />
	<p>
		Une <strong>appli de Coolify</strong> se redémarre dans Coolify (flèche à droite de « Deploy » → Restart). Ici : les services des
		serveurs (Sakura, Odyssée, Victoria). Isadora (Wi-Fi de la résidence) et Athena n’y sont pas. Les bases de données ne se redémarrent pas d’un clic.
	</p>
</div>

{#if data.erreur}
	<div class="terminal-window flex items-center gap-2 p-4 text-sm text-[#ff6b6b]">
		<ServerCrash class="h-4 w-4" /> {data.erreur}
	</div>
{/if}

<section class="grid grid-cols-1 gap-4 lg:grid-cols-3" aria-label="Services par machine">
	{#each Object.entries(data.hotes) as [hote, etat] (hote)}
		<article class="terminal-window overflow-hidden">
			<div class="terminal-bar px-4 py-2.5 font-mono text-sm font-semibold text-[#e7ebe4]">{hote}</div>
			{#if !etat.ok}
				<p class="p-4 text-xs text-[#ff6b6b]">Injoignable : {etat.erreur}</p>
			{:else}
				<ul class="divide-y divide-[rgba(231,235,228,0.08)]">
					{#each etat.services as s (s.nom)}
						<li class="flex items-center justify-between gap-2 px-4 py-2">
							<span class="min-w-0">
								<span class="block truncate font-mono text-xs text-[#e7ebe4]">{s.nom}</span>
								<span class="font-mono text-[10px] {couleur(s.etat)}">{s.etat}</span>
							</span>
							<button
								type="button"
								class="inline-flex shrink-0 items-center gap-1 rounded-[4px] border border-[rgba(231,235,228,0.18)] px-2 py-1 font-mono text-[11px] text-[#9ba597] hover:border-[#69ff0a] hover:text-[#69ff0a]"
								onclick={() => (attente = { hote, service: s.nom })}
							>
								<RotateCw class="h-3 w-3" /> Redémarrer
							</button>
						</li>
					{/each}
				</ul>
			{/if}
		</article>
	{/each}
</section>

<section class="terminal-window space-y-2 p-4 text-xs text-[#9ba597]" aria-label="Machine entière">
	<span class="prompt-label block">Machine entière : par l’iLO (par Tailscale)</span>
	<p>Dernier recours quand une machine ne répond plus. Identifiants de l’iLO : auprès d’Arthur. Athena (pas d’iLO) : à la main.</p>
	<ul class="space-y-1">
		{#each ilos as i (i.nom)}
			<li>
				<a href={i.url} target="_blank" rel="noreferrer" class="inline-flex items-center gap-1 font-mono text-[#69ff0a] hover:text-[#fffcab]">
					iLO {i.nom} <ExternalLink class="h-3 w-3" />
				</a>
				{#if i.alerte}<span class="ml-2 text-[#ff6b6b]">{i.alerte}</span>{/if}
			</li>
		{/each}
	</ul>
</section>

<ConfirmModal
	open={attente !== null}
	title="Redémarrer un service"
	summary={attente ? `Redémarrer ${attente.service} sur ${attente.hote} ?` : ''}
	details={attente ? data.consequences[`${attente.hote}/${attente.service}`] : ''}
	confirmLabel="Redémarrer"
	danger
	{busy}
	onConfirm={confirmer}
	onCancel={() => (attente = null)}
/>
