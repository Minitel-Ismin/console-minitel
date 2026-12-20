import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { DepannageError, consequence, lireEtat, type EtatHote } from '$lib/server/depannage';

export const load: PageServerLoad = async ({ locals }) => {
	if (locals.actor?.role !== 'superadmin') {
		error(403, 'Dépannage réservé aux super-administrateurs (admins-infra).');
	}
	let hotes: Record<string, EtatHote> = {};
	let erreur: string | null = null;
	try {
		hotes = await lireEtat();
	} catch (err) {
		erreur = err instanceof DepannageError ? err.message : 'Agent de dépannage injoignable.';
	}
	const consequences: Record<string, string> = {};
	for (const [hote, etat] of Object.entries(hotes)) {
		for (const s of etat.services) consequences[`${hote}/${s.nom}`] = consequence(hote, s.nom);
	}
	return { hotes, erreur, consequences };
};
