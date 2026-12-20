import { z } from 'zod';
import { CURSUS_OPTIONS } from '$lib/types';

export const userPatchSchema = z
	.object({
		name: z.string().trim().min(1, 'Le nom ne peut pas être vide.').max(150).optional(),
		promo: z
			.string()
			.trim()
			.max(32, 'La promo est trop longue.')
			.regex(/^([A-Za-z0-9_-]{2,20})?$/, 'Format de promo invalide (ex. EI25).')
			.optional(),
		cursus: z
			.union([z.enum(CURSUS_OPTIONS), z.literal('')])
			.optional(),
		is_active: z.boolean().optional()
	})
	.refine(
		(v) =>
			v.name !== undefined ||
			v.promo !== undefined ||
			v.cursus !== undefined ||
			v.is_active !== undefined,
		{ message: 'Aucune modification fournie.' }
	);

export const groupMemberMutationSchema = z.object({
	userPk: z.number().int().positive('Identifiant utilisateur invalide.')
});

export const bulkActionSchema = z
	.object({
		userPks: z
			.array(z.number().int().positive())
			.min(1, 'Sélectionnez au moins un compte.')
			.max(500, 'Maximum 500 comptes par action groupée.'),
		operation: z.enum(['add_group', 'remove_group', 'deactivate', 'reactivate']),
		groupPk: z.string().trim().min(1).optional()
	})
	.refine(
		(v) => {
			if (v.operation === 'add_group' || v.operation === 'remove_group') {
				return Boolean(v.groupPk);
			}
			return true;
		},
		{ message: 'Un groupe est requis pour cette action.' }
	);

export const createInvitationSchema = z.object({
	categorySlug: z
		.string()
		.trim()
		.min(1, 'Choisissez une catégorie.')
		.max(64)
		.regex(/^[a-z0-9-]+$/i, 'Catégorie invalide.'),
	singleUse: z.boolean(),
	preset: z.enum(['24h', '3d', '7d', '30d', 'custom']),
	customExpires: z.string().trim().optional()
});

export function parsePositiveIntId(raw: string): number | null {
	if (!/^\d+$/.test(raw)) return null;
	const n = Number(raw);
	return Number.isSafeInteger(n) && n > 0 ? n : null;
}

const optionalUrl = z
	.string()
	.trim()
	.max(500)
	.refine((v) => v === '' || /^https?:\/\//i.test(v), 'L’adresse doit commencer par https:// (ou laisser vide).');

export const applicationPatchSchema = z
	.object({
		name: z.string().trim().min(1, 'Le nom ne peut pas être vide.').max(120).optional(),
		group: z.string().trim().max(60).optional(),
		meta_launch_url: optionalUrl.optional(),
		meta_description: z.string().trim().max(500).optional(),
		meta_publisher: z.string().trim().max(120).optional(),
		open_in_new_tab: z.boolean().optional(),
		meta_hide: z.boolean().optional(),
		policy_engine_mode: z.enum(['any', 'all']).optional()
	})
	.strict()
	.refine((v) => Object.keys(v).length > 0, { message: 'Aucune modification fournie.' });

export const appBindingCreateSchema = z.object({
	groupPk: z.string().trim().min(1, 'Choisissez un groupe.').max(64),
	negate: z.boolean().default(false),
	enabled: z.boolean().default(true),
	order: z.number().int().min(0).max(10000).optional()
});

export const appBindingPatchSchema = z
	.object({
		negate: z.boolean().optional(),
		enabled: z.boolean().optional(),
		order: z.number().int().min(0).max(10000).optional()
	})
	.strict()
	.refine((v) => Object.keys(v).length > 0, { message: 'Aucune modification fournie.' });

export function isValidAppSlug(raw: string): boolean {
	return /^[a-z0-9][a-z0-9_-]{0,63}$/i.test(raw);
}

export function isValidBindingPk(raw: string): boolean {
	return /^[0-9a-f-]{32,36}$/i.test(raw);
}

export const coolifyProtectSchema = z.object({
	host: z.string().trim().min(3, 'Indiquez l’adresse de l’appli.').max(120),
	groupPks: z
		.array(z.string().trim().min(1).max(64))
		.min(1, 'Choisissez au moins un groupe autorisé.')
		.max(20)
});
