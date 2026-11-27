import { json } from '@sveltejs/kit';
import type { Handle } from '@sveltejs/kit';
import { resolveActorFromHeaders } from '$lib/server/auth';
import { getConfig } from '$lib/server/config';

function renderAccessErrorHtml(status: 401 | 403, title: string, message: string): string {
	const codeLabel = status === 401 ? '401 // AUTHENTIFICATION REQUISE' : '403 // ACCÈS REFUSÉ';
	return `<!doctype html>
<html lang="fr" class="dark">
<head>
	<meta charset="utf-8" />
	<meta name="viewport" content="width=device-width, initial-scale=1" />
	<title>${status} — Console MINITEL</title>
	<style>
		:root { color-scheme: dark; }
		body {
			margin: 0;
			min-height: 100vh;
			display: grid;
			place-items: center;
			padding: 1.5rem;
			background: #0f110f;
			color: #e7ebe4;
			font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
		}
		.card {
			max-width: 34rem;
			width: 100%;
			background: #161916;
			border: 1px solid rgba(255, 107, 94, 0.35);
			border-radius: 6px;
			overflow: hidden;
		}
		.bar {
			padding: 0.65rem 1rem;
			background: #1e221d;
			border-bottom: 1px solid rgba(231, 235, 228, 0.12);
			font-size: 0.85rem;
			color: #9ba597;
		}
		.body {
			padding: 1.5rem;
		}
		.code {
			color: #ff6b5e;
			font-size: 0.85rem;
			letter-spacing: 0.08em;
			margin-bottom: 0.5rem;
		}
		h1 {
			margin: 0 0 0.75rem;
			font-size: 1.65rem;
			color: #e7ebe4;
			font-weight: 600;
		}
		p {
			margin: 0 0 1.25rem;
			line-height: 1.6;
			color: #9ba597;
			font-family: system-ui, -apple-system, sans-serif;
		}
		a {
			display: inline-block;
			padding: 0.55rem 0.9rem;
			border: 1px solid rgba(105, 255, 10, 0.35);
			border-radius: 4px;
			color: #69ff0a;
			text-decoration: none;
			font-size: 0.9rem;
		}
		a:hover {
			background: rgba(105, 255, 10, 0.1);
			color: #fffcab;
		}
	</style>
</head>
<body>
	<main class="card" role="main">
		<div class="bar">~/minitel/console — contrôle d’accès</div>
		<div class="body">
			<div class="code">&gt; ${codeLabel}</div>
			<h1>${title}</h1>
			<p>${message}</p>
			<a href="https://auth.minitel.dev/if/user/">Retour au portail Authentik</a>
		</div>
	</main>
</body>
</html>`;
}

export const handle: Handle = async ({ event, resolve }) => {
	// /health est la SEULE route sans authentification (HEALTHCHECK Docker / Coolify)
	if (event.url.pathname === '/health') {
		event.locals.actor = null;
		event.locals.authStatus = 'ok';
		return resolve(event);
	}

	const config = getConfig();
	const auth = resolveActorFromHeaders(event.request.headers, config);

	event.locals.actor = auth.actor;
	event.locals.authStatus = auth.status;

	const isApi = event.url.pathname.startsWith('/api/');

	if (auth.status === 'unauthenticated') {
		if (isApi) {
			return json(
				{ error: 'Authentification Authentik requise (en-tête X-Authentik-Uid absent).' },
				{ status: 401 }
			);
		}
		return new Response(
			renderAccessErrorHtml(
				401,
				'Session Authentik absente',
				"Cette console doit être ouverte via le proxy authentifié (en-tête X-Authentik-Uid manquant). Connectez-vous d'abord sur le portail Authentik."
			),
			{
				status: 401,
				headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }
			}
		);
	}

	if (auth.status === 'forbidden') {
		if (isApi) {
			return json(
				{
					error: `Accès réservé aux administrateurs (${config.adminGroup} ou ${config.superadminGroup}).`
				},
				{ status: 403 }
			);
		}
		return new Response(
			renderAccessErrorHtml(
				403,
				'Accès réservé à l’équipe MINITEL',
				`Votre compte est bien authentifié, mais ne fait partie ni du groupe « ${config.adminGroup} », ni du groupe « ${config.superadminGroup} ».`
			),
			{
				status: 403,
				headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }
			}
		);
	}

	const response = await resolve(event);
	// Ne jamais mettre en cache côté navigateur les réponses d'administration (droits recalculés à chaque requête)
	if (!response.headers.has('cache-control')) {
		response.headers.set('cache-control', 'no-store');
	}
	return response;
};
