import QRCode from 'qrcode';
import type { PageServerLoad } from './$types';
import { deriveInvitationCategories } from '$lib/domain/access';
import {
	buildInvitationLink,
	isInvitationExpired,
	resolveInvitationCategory
} from '$lib/domain/invitations';
import { getAuthentikClient } from '$lib/server/authentik';
import { getConfig } from '$lib/server/config';

export const load: PageServerLoad = async ({ url }) => {
	const config = getConfig();
	const client = getAuthentikClient();

	const [invitations, flows, groups] = await Promise.all([
		client.listInvitations(),
		client.listInvitationFlows(),
		client.listGroups()
	]);

	const categories = deriveInvitationCategories(flows, groups);
	const now = new Date();

	const enriched = await Promise.all(
		invitations.map(async (inv) => {
			const cat = resolveInvitationCategory(inv, categories);
			const expired = isInvitationExpired(inv, now);
			const link = cat.flowSlug
				? buildInvitationLink(config.authentikPublicUrl, cat.flowSlug, inv.pk)
				: null;
			const qrSvg =
				link && !expired
					? await QRCode.toString(link, {
							type: 'svg',
							margin: 2,
							color: { dark: '#0f110f', light: '#ffffff' }
						})
					: '';

			return {
				pk: inv.pk,
				name: inv.name,
				categorySlug: cat.slug,
				categoryLabel: cat.label,
				singleUse: inv.single_use,
				expires: inv.expires,
				expired,
				createdBy: inv.created_by?.name || inv.created_by?.username || '—',
				link,
				qrSvg
			};
		})
	);

	enriched.sort((a, b) => {
		if (a.expired !== b.expired) return a.expired ? 1 : -1;
		const aTime = a.expires ? Date.parse(a.expires) : Number.MAX_SAFE_INTEGER;
		const bTime = b.expires ? Date.parse(b.expires) : Number.MAX_SAFE_INTEGER;
		return aTime - bTime;
	});

	const preselectedCategory = url.searchParams.get('category')?.toLowerCase() ?? '';
	const initialCategory =
		categories.find((c) => c.slug === preselectedCategory)?.slug ?? categories[0]?.slug ?? '';

	return {
		categories,
		initialCategory,
		activeInvitations: enriched.filter((i) => !i.expired),
		expiredInvitations: enriched.filter((i) => i.expired)
	};
};
