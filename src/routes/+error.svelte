<script lang="ts">
	import { page } from '$app/state';
</script>

<div class="terminal-window-accent mx-auto max-w-xl overflow-hidden">
	<div class="terminal-bar px-4 py-2 text-xs text-[#9ba597]">
		~/minitel/erreur/{page.status}
	</div>
	<div class="space-y-4 p-6">
		<p class="font-mono text-xs text-[#ff6b5e]">&gt; CODE {page.status}</p>
		<h1 class="terminal-title text-4xl text-[#e7ebe4]">
			{page.status === 404 ? 'Page introuvable' : 'Une erreur est survenue'}
		</h1>
		<p class="text-sm text-[#9ba597]">
			{page.error?.message || "Impossible d'afficher cette ressource pour le moment."}
		</p>
		<div>
			<a href="/" class="btn-primary">Retour au tableau de bord</a>
		</div>
	</div>
</div>
