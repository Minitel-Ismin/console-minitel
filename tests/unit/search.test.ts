import { describe, expect, it } from 'vitest';
import {
	damerauLevenshtein,
	filterAndSearchUsers,
	maxFuzzyDistance,
	normalizeText,
	searchUsers
} from '../../src/lib/domain/search';
import type { AuthentikUser } from '../../src/lib/types';

function makeUser(partial: Partial<AuthentikUser> & { pk: number; username: string; name: string }): AuthentikUser {
	return {
		uid: `uid-${partial.pk}`,
		email: `${partial.username}@etu.emse.fr`,
		is_active: true,
		is_superuser: false,
		type: 'internal',
		path: 'users/etudiants',
		groups: [],
		groups_obj: [],
		last_login: null,
		date_joined: '2026-09-01T10:00:00Z',
		attributes: {},
		...partial
	};
}

describe('Recherche tolérante (Damerau-Levenshtein, accents, ordre des mots)', () => {
	it('normalise la casse et les accents', () => {
		expect(normalizeText('Éléonore Château-Béranger')).toBe('eleonore chateau-beranger');
		expect(normalizeText('  CHLOÉ  ')).toBe('chloe');
	});

	it('calcule correctement la distance de Damerau-Levenshtein (y compris transpositions)', () => {
		expect(damerauLevenshtein('jean', 'jaen')).toBe(1);
		expect(damerauLevenshtein('marie', 'marri')).toBe(2);
		expect(damerauLevenshtein('lucas', 'lucsa')).toBe(1);
		expect(damerauLevenshtein('mathieu', 'matheiu')).toBe(1);
		expect(damerauLevenshtein('mathieu', 'mthie')).toBe(2);
	});

	it('applique les seuils de tolérance : 1 jusqu’à 4 caractères, 2 au-delà', () => {
		expect(maxFuzzyDistance('luc')).toBe(1);
		expect(maxFuzzyDistance('jean')).toBe(1);
		expect(maxFuzzyDistance('marie')).toBe(2);
		expect(maxFuzzyDistance('eleonore')).toBe(2);
	});

	it('trouve les comptes malgré les accents, la casse, les fautes et l’ordre des mots', () => {
		const users = [
			makeUser({ pk: 1, username: 'eleonore.chateau', name: 'Éléonore Château', attributes: { promo: 'EI25', cursus: 'ISMIN' } }),
			makeUser({ pk: 2, username: 'jean.dupont', name: 'Jean Dupont', attributes: { promo: 'EI24', cursus: 'ISMIN' } }),
			makeUser({ pk: 3, username: 'mathieu.lefevre', name: 'Mathieu Lefèvre', attributes: { promo: 'EI26', cursus: 'Master' } }),
			makeUser({ pk: 4, username: 'chloe.martin', name: 'Chloé Martin', attributes: { promo: 'EI25', cursus: 'ISMIN' } })
		];

		// Insensible aux accents et à la casse
		expect(searchUsers(users, 'ELEONORE').map((u) => u.pk)).toEqual([1]);
		expect(searchUsers(users, 'chloe').map((u) => u.pk)).toEqual([4]);

		// Ordre des mots inversé
		expect(searchUsers(users, 'Dupont Jean').map((u) => u.pk)).toEqual([2]);

		// Faute de frappe <= 4 caractères (distance 1 : transposition)
		expect(searchUsers(users, 'jaen').map((u) => u.pk)).toEqual([2]);
		// Faute de frappe distance 2 sur un mot de 4 caractères ne doit PAS matcher
		expect(searchUsers(users, 'jxxn')).toEqual([]);

		// Faute de frappe > 4 caractères (distance 2)
		expect(searchUsers(users, 'mthieu lefevr').map((u) => u.pk)).toEqual([3]);
		// Distance 3 ne doit pas matcher
		expect(searchUsers(users, 'mxxxeu')).toEqual([]);
	});

	it('classe les résultats par proximité (exact > préfixe > distance 1 > distance 2)', () => {
		const users = [
			makeUser({ pk: 1, username: 'mratni.distant', name: 'Mratni Distant' }), // dist 2 sur 'martin'
			makeUser({ pk: 2, username: 'martineau', name: 'Martineau Paul' }), // préfixe
			makeUser({ pk: 3, username: 'martin.exact', name: 'Martin' }), // exact
			makeUser({ pk: 4, username: 'mratin', name: 'Mratin Proche' }) // dist 1 (transposition)
		];

		const ordered = searchUsers(users, 'martin').map((u) => u.pk);
		expect(ordered[0]).toBe(3); // exact
		expect(ordered[1]).toBe(2); // préfixe
		expect(ordered[2]).toBe(4); // distance 1
		expect(ordered[3]).toBe(1); // distance 2
	});

	it('combine les filtres groupes, promo, cursus, état, sans asso et non cotisant', () => {
		const assoNames = new Set(['BDA', 'BDE', 'MINITEL']);
		const users = [
			makeUser({
				pk: 1,
				username: 'alice',
				name: 'Alice',
				is_active: true,
				attributes: { promo: 'EI25', cursus: 'ISMIN' },
				groups_obj: [
					{ pk: 'g-etu', name: 'etudiants', is_superuser: false },
					{ pk: 'g-cot', name: 'cotisants', is_superuser: false },
					{ pk: 'g-bda', name: 'BDA', is_superuser: false }
				]
			}),
			makeUser({
				pk: 2,
				username: 'bob',
				name: 'Bob',
				is_active: true,
				attributes: { promo: 'EI25', cursus: 'ISMIN' },
				groups_obj: [{ pk: 'g-etu', name: 'etudiants', is_superuser: false }]
			}),
			makeUser({
				pk: 3,
				username: 'claire',
				name: 'Claire',
				is_active: false,
				attributes: { promo: 'EI24', cursus: 'Master' },
				groups_obj: [
					{ pk: 'g-etu', name: 'etudiants', is_superuser: false },
					{ pk: 'g-bde', name: 'BDE', is_superuser: false }
				]
			})
		];

		expect(filterAndSearchUsers(users, { noAsso: true }, assoNames).map((u) => u.pk)).toEqual([2]);
		expect(filterAndSearchUsers(users, { nonCotisant: true }, assoNames).map((u) => u.pk)).toEqual([2, 3]);
		expect(
			filterAndSearchUsers(users, { nonCotisant: true, status: 'active' }, assoNames).map((u) => u.pk)
		).toEqual([2]);
		expect(
			filterAndSearchUsers(users, { groups: ['BDA'], promo: 'EI25', cursus: 'ISMIN' }, assoNames).map(
				(u) => u.pk
			)
		).toEqual([1]);
		expect(
			filterAndSearchUsers(users, { status: 'inactive', cursus: 'Master' }, assoNames).map((u) => u.pk)
		).toEqual([3]);
	});

	it('reste rapide sur 2 000 comptes', () => {
		const bigList: AuthentikUser[] = [];
		for (let i = 1; i <= 2000; i++) {
			bigList.push(
				makeUser({
					pk: i,
					username: `eleve.${i}`,
					name: i === 1450 ? 'Éléonore Vasseur' : `Prénom${i} Nom${i}`,
					attributes: { promo: i % 2 === 0 ? 'EI25' : 'EI24', cursus: 'ISMIN' }
				})
			);
		}
		const t0 = performance.now();
		const res = searchUsers(bigList, 'eleonor vasseur');
		const elapsedMs = performance.now() - t0;

		expect(res[0]?.pk).toBe(1450);
		expect(elapsedMs).toBeLessThan(300);
	});
});
