import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';
import type {
	AuthentikApplication,
	AuthentikEmailStage,
	AuthentikFlow,
	AuthentikGroup,
	AuthentikInvitation,
	AuthentikPolicyBinding,
	AuthentikUser
} from '../../src/lib/types';

export interface FakeAuthentikOptions {
	token?: string;
	port?: number;
	maxPageSize?: number;
	failRecoveryEmail?: boolean;
	emailStages?: AuthentikEmailStage[];
}

export interface FakeAuthentikInstance {
	url: string;
	port: number;
	token: string;
	state: {
		users: AuthentikUser[];
		groups: AuthentikGroup[];
		applications: AuthentikApplication[];
		bindings: AuthentikPolicyBinding[];
		flows: AuthentikFlow[];
		invitations: AuthentikInvitation[];
		emailStages: AuthentikEmailStage[];
		failRecoveryEmail: boolean;
		requestsLog: Array<{ method: string; path: string }>;
	};
	close: () => Promise<void>;
}

export function createSeedData() {
	const groups: AuthentikGroup[] = [
		{ pk: 'grp-etudiants', name: 'etudiants', is_superuser: false },
		{ pk: 'grp-cotisants', name: 'cotisants', is_superuser: false },
		{ pk: 'grp-bda', name: 'BDA', is_superuser: false },
		{ pk: 'grp-arem', name: 'AREM', is_superuser: false },
		{ pk: 'grp-minitel', name: 'MINITEL', is_superuser: false },
		{ pk: 'grp-comif', name: 'COMIF', is_superuser: false },
		{ pk: 'grp-bde', name: 'BDE', is_superuser: false },
		{ pk: 'grp-bds', name: 'BDS', is_superuser: false },
		{ pk: 'grp-illumines', name: 'Illumines', is_superuser: false },
		{ pk: 'grp-fei', name: 'FEI', is_superuser: false },
		{ pk: 'grp-jmp', name: 'JMP', is_superuser: false },
		{ pk: 'grp-gala', name: 'Gala', is_superuser: false },
		{ pk: 'grp-solidarismin', name: 'SolidarIsmin', is_superuser: false },
		{ pk: 'grp-admins-jeux', name: 'admins-jeux', is_superuser: false },
		{ pk: 'grp-admins-infra', name: 'admins-infra', is_superuser: true },
		{ pk: 'grp-ak-admins', name: 'authentik Admins', is_superuser: true }
	];

	const groupByPk = new Map(groups.map((g) => [g.pk, g]));
	const makeRefs = (pks: string[]) =>
		pks.map((pk) => {
			const g = groupByPk.get(pk)!;
			return { pk: g.pk, name: g.name, is_superuser: g.is_superuser };
		});

	const now = Date.now();
	const daysAgo = (d: number) => new Date(now - d * 86_400_000).toISOString();

	const users: AuthentikUser[] = [
		{
			pk: 1,
			uid: 'uid-alice-infra',
			username: 'alice.infra',
			name: 'Alice Mercier',
			email: 'alice.mercier@etu.emse.fr',
			is_active: true,
			is_superuser: true,
			type: 'internal',
			path: 'users/etudiants',
			groups: ['grp-etudiants', 'grp-cotisants', 'grp-minitel', 'grp-admins-infra'],
			groups_obj: makeRefs(['grp-etudiants', 'grp-cotisants', 'grp-minitel', 'grp-admins-infra']),
			date_joined: daysAgo(120),
			last_login: daysAgo(0.1),
			attributes: { cursus: 'ISMIN', promo: 'EI24', charte_acceptee: true }
		},
		{
			pk: 2,
			uid: 'uid-lucas-minitel',
			username: 'lucas.minitel',
			name: 'Lucas Bernard',
			email: 'lucas.bernard@etu.emse.fr',
			is_active: true,
			is_superuser: false,
			type: 'internal',
			path: 'users/etudiants',
			groups: ['grp-etudiants', 'grp-cotisants', 'grp-minitel', 'grp-bda'],
			groups_obj: makeRefs(['grp-etudiants', 'grp-cotisants', 'grp-minitel', 'grp-bda']),
			date_joined: daysAgo(90),
			last_login: daysAgo(0.5),
			attributes: { cursus: 'ISMIN', promo: 'EI25', charte_acceptee: true }
		},
		{
			pk: 3,
			uid: 'uid-camille-bda',
			username: 'camille.chateau',
			name: 'Camille Château',
			email: 'camille.chateau@etu.emse.fr',
			is_active: true,
			is_superuser: false,
			type: 'internal',
			path: 'users/etudiants',
			groups: ['grp-etudiants', 'grp-cotisants', 'grp-bda', 'grp-gala'],
			groups_obj: makeRefs(['grp-etudiants', 'grp-cotisants', 'grp-bda', 'grp-gala']),
			date_joined: daysAgo(2),
			last_login: daysAgo(1),
			attributes: { cursus: 'ISMIN', promo: 'EI25', charte_acceptee: true }
		},
		{
			pk: 4,
			uid: 'uid-eleonore',
			username: 'eleonore.vasseur',
			name: 'Éléonore Vasseur',
			email: 'eleonore.vasseur@etu.emse.fr',
			is_active: true,
			is_superuser: false,
			type: 'internal',
			path: 'users/etudiants',
			groups: ['grp-etudiants', 'grp-bde'],
			groups_obj: makeRefs(['grp-etudiants', 'grp-bde']),
			date_joined: daysAgo(3),
			last_login: daysAgo(2),
			attributes: { cursus: 'ISMIN', promo: 'EI26', charte_acceptee: true }
		},
		{
			pk: 5,
			uid: 'uid-hugo',
			username: 'hugo.morel',
			name: 'Hugo Morel',
			email: 'hugo.morel@etu.emse.fr',
			is_active: true,
			is_superuser: false,
			type: 'internal',
			path: 'users/etudiants',
			groups: ['grp-etudiants'],
			groups_obj: makeRefs(['grp-etudiants']),
			date_joined: daysAgo(5),
			last_login: null,
			attributes: { cursus: 'Master', promo: 'EI26', charte_acceptee: true }
		},
		{
			pk: 6,
			uid: 'uid-chloe',
			username: 'chloe.lefevre',
			name: 'Chloé Lefèvre',
			email: 'chloe.lefevre@etu.emse.fr',
			is_active: true,
			is_superuser: false,
			type: 'internal',
			path: 'users/etudiants',
			groups: ['grp-etudiants', 'grp-cotisants', 'grp-arem', 'grp-admins-jeux'],
			groups_obj: makeRefs(['grp-etudiants', 'grp-cotisants', 'grp-arem', 'grp-admins-jeux']),
			date_joined: daysAgo(45),
			last_login: daysAgo(3),
			attributes: { cursus: 'ISMIN', promo: 'EI24', charte_acceptee: true }
		},
		{
			pk: 7,
			uid: 'uid-ancien',
			username: 'pierre.ancien',
			name: 'Pierre Laurent',
			email: 'pierre.laurent@etu.emse.fr',
			is_active: false,
			is_superuser: false,
			type: 'internal',
			path: 'users/etudiants',
			groups: ['grp-etudiants', 'grp-bds'],
			groups_obj: makeRefs(['grp-etudiants', 'grp-bds']),
			date_joined: daysAgo(400),
			last_login: daysAgo(200),
			attributes: { cursus: 'ISMIN', promo: 'EI23', charte_acceptee: true }
		},
		{
			pk: 8,
			uid: 'uid-bob-infra',
			username: 'bob.infra',
			name: 'Bob Durand',
			email: 'bob.durand@etu.emse.fr',
			is_active: true,
			is_superuser: false,
			type: 'internal',
			path: 'users/etudiants',
			groups: ['grp-etudiants', 'grp-admins-infra'],
			groups_obj: makeRefs(['grp-etudiants', 'grp-admins-infra']),
			date_joined: daysAgo(110),
			last_login: daysAgo(1),
			attributes: { cursus: 'Doctorat', promo: 'EI23', charte_acceptee: true }
		},
		{
			pk: 9,
			uid: 'uid-inès',
			username: 'ines.garcia',
			name: 'Inès Garcia',
			email: 'ines.garcia@etu.emse.fr',
			is_active: true,
			is_superuser: false,
			type: 'internal',
			path: 'users/etudiants',
			groups: ['grp-etudiants', 'grp-cotisants', 'grp-solidarismin', 'grp-comif'],
			groups_obj: makeRefs(['grp-etudiants', 'grp-cotisants', 'grp-solidarismin', 'grp-comif']),
			date_joined: daysAgo(1),
			last_login: daysAgo(0.2),
			attributes: { cursus: 'ISMIN', promo: 'EI26', charte_acceptee: true }
		},
		// Comptes à exclure par la console (service_account et AnonymousUser)
		{
			pk: 99,
			uid: 'uid-svc-console',
			username: 'console-minitel',
			name: 'Service Console',
			email: '',
			is_active: true,
			is_superuser: false,
			type: 'service_account',
			path: 'users/service-accounts',
			groups: [],
			groups_obj: [],
			date_joined: daysAgo(200),
			last_login: null,
			attributes: {}
		},
		{
			pk: 100,
			uid: 'uid-anon',
			username: 'AnonymousUser',
			name: 'Anonymous',
			email: '',
			is_active: true,
			is_superuser: false,
			type: 'internal',
			path: 'users',
			groups: [],
			groups_obj: [],
			date_joined: daysAgo(500),
			last_login: null,
			attributes: {}
		}
	];

	const flowSlugs: Array<[string, string]> = [
		['etudiant', 'Inscription étudiant'],
		['cotisant', 'Inscription cotisant'],
		['bda', 'Inscription BDA'],
		['arem', 'Inscription AREM'],
		['minitel', 'Inscription MINITEL'],
		['comif', 'Inscription COMIF'],
		['bde', 'Inscription BDE'],
		['bds', 'Inscription BDS'],
		['illumines', 'Inscription Illumines'],
		['fei', 'Inscription FEI'],
		['jmp', 'Inscription JMP'],
		['gala', 'Inscription Gala'],
		['solidarismin', 'Inscription SolidarIsmin']
	];

	const flows: AuthentikFlow[] = flowSlugs.map(([slug, title]) => ({
		pk: `flow-${slug}`,
		slug: `minitel-invitation-${slug}`,
		name: `minitel-invitation-${slug}`,
		title,
		designation: 'enrollment'
	}));

	const applications: AuthentikApplication[] = [
		{
			pk: 'app-nextcloud',
			name: 'Nextcloud',
			slug: 'nextcloud',
			launch_url: 'https://cloud.minitel.dev',
			policy_engine_mode: 'any',
			provider_obj: { pk: 1, name: 'Nextcloud', verbose_name: 'OAuth2/OpenID Provider' }
		},
		{
			pk: 'app-immich',
			name: 'Immich',
			slug: 'immich',
			launch_url: 'https://photos.bda.minitel.dev',
			policy_engine_mode: 'any',
			provider_obj: { pk: 2, name: 'Immich', verbose_name: 'OAuth2/OpenID Provider' }
		},
		{
			pk: 'app-jellyfin',
			name: 'Jellyfin',
			slug: 'jellyfin',
			launch_url: 'https://jellyfin.minitel.dev',
			policy_engine_mode: 'any',
			provider_obj: { pk: 3, name: 'Jellyfin', verbose_name: 'LDAP Provider' }
		},
		{
			pk: 'app-pelican',
			name: 'Pelican',
			slug: 'pelican',
			launch_url: 'https://jeux.minitel.dev',
			policy_engine_mode: 'any',
			provider_obj: { pk: 4, name: 'Pelican', verbose_name: 'Proxy Provider' }
		},
		{
			pk: 'app-coolify',
			name: 'Coolify',
			slug: 'coolify',
			launch_url: 'https://coolify.minitel.dev',
			policy_engine_mode: 'any',
			provider_obj: { pk: 5, name: 'Coolify', verbose_name: 'Proxy Provider' }
		},
		{
			pk: 'app-pixelwar',
			name: 'PixelWar',
			slug: 'pixelwar',
			launch_url: 'https://pixelwar.bda.minitel.dev',
			policy_engine_mode: 'any',
			provider_obj: { pk: 6, name: 'PixelWar', verbose_name: 'OAuth2/OpenID Provider' }
		},
		{
			pk: 'app-ldap',
			name: 'LDAP',
			slug: 'ldap',
			launch_url: null,
			policy_engine_mode: 'any',
			provider_obj: { pk: 7, name: 'LDAP', verbose_name: 'LDAP Provider' }
		}
	];

	const bind = (id: string, target: string, groupPk: string): AuthentikPolicyBinding => {
		const g = groupByPk.get(groupPk)!;
		return {
			pk: id,
			target,
			policy: null,
			group: g.pk,
			user: null,
			group_obj: { pk: g.pk, name: g.name, is_superuser: g.is_superuser },
			negate: false,
			enabled: true,
			order: 0
		};
	};

	const bindings: AuthentikPolicyBinding[] = [
		bind('bnd-nc-etu', 'app-nextcloud', 'grp-etudiants'),
		bind('bnd-nc-cot', 'app-nextcloud', 'grp-cotisants'),
		bind('bnd-nc-infra', 'app-nextcloud', 'grp-admins-infra'),
		bind('bnd-im-bda', 'app-immich', 'grp-bda'),
		bind('bnd-im-infra', 'app-immich', 'grp-admins-infra'),
		bind('bnd-jf-cot', 'app-jellyfin', 'grp-cotisants'),
		bind('bnd-jf-bda', 'app-jellyfin', 'grp-bda'),
		bind('bnd-jf-minitel', 'app-jellyfin', 'grp-minitel'),
		bind('bnd-pel-jeux', 'app-pelican', 'grp-admins-jeux'),
		bind('bnd-pel-infra', 'app-pelican', 'grp-admins-infra'),
		bind('bnd-cool-minitel', 'app-coolify', 'grp-minitel'),
		bind('bnd-cool-infra', 'app-coolify', 'grp-admins-infra'),
		bind('bnd-pw-etu', 'app-pixelwar', 'grp-etudiants'),
		bind('bnd-ldap-cot', 'app-ldap', 'grp-cotisants')
	];

	const invitations: AuthentikInvitation[] = [
		{
			pk: 'inv-active-bda-0001',
			name: 'bda-20261127-k8p2',
			expires: new Date(now + 5 * 86_400_000).toISOString(),
			single_use: false,
			flow: 'flow-bda',
			flow_obj: { pk: 'flow-bda', slug: 'minitel-invitation-bda', name: 'minitel-invitation-bda', title: 'Inscription BDA' },
			created_by: { pk: 2, username: 'lucas.minitel', name: 'Lucas Bernard' }
		},
		{
			pk: 'inv-expired-etu-0002',
			name: 'etudiant-20261001-z9x1',
			expires: new Date(now - 3 * 86_400_000).toISOString(),
			single_use: true,
			flow: 'flow-etudiant',
			flow_obj: { pk: 'flow-etudiant', slug: 'minitel-invitation-etudiant', name: 'minitel-invitation-etudiant', title: 'Inscription étudiant' },
			created_by: { pk: 1, username: 'alice.infra', name: 'Alice Mercier' }
		}
	];

	return { users, groups, applications, bindings, flows, invitations };
}

function paginate<T>(items: T[], url: URL, maxPageSize?: number) {
	const requestedSize = Number.parseInt(url.searchParams.get('page_size') ?? '20', 10) || 20;
	const pageSize = maxPageSize ? Math.min(requestedSize, maxPageSize) : requestedSize;
	const page = Math.max(1, Number.parseInt(url.searchParams.get('page') ?? '1', 10) || 1);
	const total = items.length;
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	const start = (page - 1) * pageSize;
	const slice = items.slice(start, start + pageSize);
	return {
		pagination: {
			next: page < totalPages ? page + 1 : 0,
			previous: page > 1 ? page - 1 : 0,
			count: total,
			current: page,
			total_pages: totalPages,
			start_index: start + 1,
			end_index: start + slice.length
		},
		results: slice
	};
}

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
	return new Promise((resolve, reject) => {
		const chunks: Buffer[] = [];
		req.on('data', (c) => chunks.push(c));
		req.on('end', () => {
			if (chunks.length === 0) return resolve({});
			try {
				resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
			} catch (err) {
				reject(err);
			}
		});
		req.on('error', reject);
	});
}

function sendJson(res: ServerResponse, status: number, body?: unknown) {
	if (status === 204) {
		res.writeHead(204);
		res.end();
		return;
	}
	res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
	res.end(JSON.stringify(body));
}

export async function startFakeAuthentikServer(
	options: FakeAuthentikOptions = {}
): Promise<FakeAuthentikInstance> {
	const token = options.token ?? 'test-authentik-service-token';
	const seed = createSeedData();
	const state = {
		...seed,
		emailStages: options.emailStages ?? [{ pk: 'stage-email-default', name: 'default-recovery-email' }],
		failRecoveryEmail: options.failRecoveryEmail ?? false,
		requestsLog: [] as Array<{ method: string; path: string }>
	};

	const server: Server = createServer(async (req, res) => {
		const url = new URL(req.url ?? '/', 'http://127.0.0.1');
		const method = req.method ?? 'GET';
		state.requestsLog.push({ method, path: url.pathname });

		if (req.headers.authorization !== `Bearer ${token}`) {
			return sendJson(res, 401, { detail: 'Invalid token.' });
		}

		// GET /api/v3/core/users/
		if (method === 'GET' && url.pathname === '/api/v3/core/users/') {
			const typeFilter = url.searchParams.get('type');
			const usernameFilter = url.searchParams.get('username');
			const filtered = state.users.filter(
				(u) => (!typeFilter || u.type === typeFilter) && (!usernameFilter || u.username === usernameFilter)
			);
			return sendJson(res, 200, paginate(filtered, url, options.maxPageSize));
		}

		// GET/PATCH /api/v3/core/users/:pk/
		const userMatch = url.pathname.match(/^\/api\/v3\/core\/users\/(\d+)\/$/);
		if (userMatch) {
			const pk = Number(userMatch[1]);
			const user = state.users.find((u) => u.pk === pk);
			if (!user) return sendJson(res, 404, { detail: 'Not found.' });
			if (method === 'GET') return sendJson(res, 200, user);
			if (method === 'PATCH') {
				const body = await readJsonBody(req);
				if (typeof body.name === 'string') user.name = body.name;
				if (typeof body.is_active === 'boolean') user.is_active = body.is_active;
				if (body.attributes && typeof body.attributes === 'object') {
					user.attributes = body.attributes as Record<string, unknown>;
				}
				return sendJson(res, 200, user);
			}
		}

		// POST /api/v3/core/users/:pk/recovery_email/
		const recEmailMatch = url.pathname.match(/^\/api\/v3\/core\/users\/(\d+)\/recovery_email\/$/);
		if (method === 'POST' && recEmailMatch) {
			const pk = Number(recEmailMatch[1]);
			const user = state.users.find((u) => u.pk === pk);
			if (!user) return sendJson(res, 404, { detail: 'Not found.' });
			if (state.failRecoveryEmail || state.emailStages.length === 0) {
				return sendJson(res, 400, { detail: 'No email stage configured.' });
			}
			return sendJson(res, 204);
		}

		// POST /api/v3/core/users/:pk/recovery/
		const recLinkMatch = url.pathname.match(/^\/api\/v3\/core\/users\/(\d+)\/recovery\/$/);
		if (method === 'POST' && recLinkMatch) {
			const pk = Number(recLinkMatch[1]);
			const user = state.users.find((u) => u.pk === pk);
			if (!user) return sendJson(res, 404, { detail: 'Not found.' });
			return sendJson(res, 200, {
				link: `https://auth.minitel.dev/if/flow/default-recovery-flow/?itoken=recovery-${pk}-${randomUUID().slice(0, 8)}`
			});
		}

		// GET /api/v3/core/groups/
		if (method === 'GET' && url.pathname === '/api/v3/core/groups/') {
			return sendJson(res, 200, paginate(state.groups, url, options.maxPageSize));
		}

		// GET /api/v3/core/groups/:pk/
		const groupGetMatch = url.pathname.match(/^\/api\/v3\/core\/groups\/([^/]+)\/$/);
		if (method === 'GET' && groupGetMatch) {
			const grp = state.groups.find((g) => g.pk === decodeURIComponent(groupGetMatch[1]));
			if (!grp) return sendJson(res, 404, { detail: 'Not found.' });
			return sendJson(res, 200, grp);
		}

		// POST /api/v3/core/groups/:pk/add_user/ & remove_user/
		const groupMutMatch = url.pathname.match(
			/^\/api\/v3\/core\/groups\/([^/]+)\/(add_user|remove_user)\/$/
		);
		if (method === 'POST' && groupMutMatch) {
			const grpPk = decodeURIComponent(groupMutMatch[1]);
			const op = groupMutMatch[2];
			const grp = state.groups.find((g) => g.pk === grpPk);
			if (!grp) return sendJson(res, 404, { detail: 'Group not found.' });
			const body = await readJsonBody(req);
			const userPk = Number(body.pk);
			const user = state.users.find((u) => u.pk === userPk);
			if (!user) return sendJson(res, 404, { detail: 'User not found.' });

			if (op === 'add_user') {
				if (!user.groups.includes(grp.pk)) {
					user.groups.push(grp.pk);
					user.groups_obj.push({ pk: grp.pk, name: grp.name, is_superuser: grp.is_superuser });
				}
			} else {
				user.groups = user.groups.filter((id) => id !== grp.pk);
				user.groups_obj = user.groups_obj.filter((g) => g.pk !== grp.pk);
			}
			return sendJson(res, 204);
		}

		// GET /api/v3/core/applications/
		if (method === 'GET' && url.pathname === '/api/v3/core/applications/') {
			return sendJson(res, 200, paginate(state.applications, url, options.maxPageSize));
		}

		// GET /api/v3/policies/bindings/
		if (method === 'GET' && url.pathname === '/api/v3/policies/bindings/') {
			const target = url.searchParams.get('target');
			const filtered = target
				? state.bindings.filter((b) => b.target === target)
				: state.bindings;
			return sendJson(res, 200, paginate(filtered, url, options.maxPageSize));
		}

		// GET /api/v3/flows/instances/
		if (method === 'GET' && url.pathname === '/api/v3/flows/instances/') {
			const prefix = url.searchParams.get('slug__startswith') ?? '';
			const filtered = prefix
				? state.flows.filter((f) => f.slug.startsWith(prefix))
				: state.flows;
			return sendJson(res, 200, paginate(filtered, url, options.maxPageSize));
		}

		// GET /api/v3/stages/email/
		if (method === 'GET' && url.pathname === '/api/v3/stages/email/') {
			return sendJson(res, 200, paginate(state.emailStages, url, options.maxPageSize));
		}

		// GET/POST /api/v3/stages/invitation/invitations/
		if (url.pathname === '/api/v3/stages/invitation/invitations/') {
			if (method === 'GET') {
				return sendJson(res, 200, paginate(state.invitations, url, options.maxPageSize));
			}
			if (method === 'POST') {
				const body = await readJsonBody(req);
				const flow = state.flows.find((f) => f.pk === body.flow) ?? null;
				const created: AuthentikInvitation = {
					pk: randomUUID(),
					name: String(body.name || 'invite'),
					expires: typeof body.expires === 'string' ? body.expires : null,
					single_use: Boolean(body.single_use),
					flow: flow?.pk ?? null,
					flow_obj: flow
						? { pk: flow.pk, slug: flow.slug, name: flow.name, title: flow.title }
						: null,
					fixed_data: (body.fixed_data as Record<string, unknown>) ?? {},
					created_by: { pk: 99, username: 'console-minitel', name: 'Service Console' }
				};
				state.invitations.push(created);
				return sendJson(res, 201, created);
			}
		}

		// DELETE /api/v3/stages/invitation/invitations/:pk/
		const invDelMatch = url.pathname.match(/^\/api\/v3\/stages\/invitation\/invitations\/([^/]+)\/$/);
		if (method === 'DELETE' && invDelMatch) {
			const pk = decodeURIComponent(invDelMatch[1]);
			const before = state.invitations.length;
			state.invitations = state.invitations.filter((i) => i.pk !== pk);
			if (state.invitations.length === before) {
				return sendJson(res, 404, { detail: 'Not found.' });
			}
			return sendJson(res, 204);
		}

		return sendJson(res, 404, { detail: `Unmocked endpoint: ${method} ${url.pathname}` });
	});

	await new Promise<void>((resolve) => {
		server.listen(options.port ?? 0, '127.0.0.1', () => resolve());
	});

	const addr = server.address();
	const port = typeof addr === 'object' && addr ? addr.port : 0;

	return {
		url: `http://127.0.0.1:${port}`,
		port,
		token,
		state,
		close: () =>
			new Promise<void>((resolve, reject) => {
				server.close((err) => (err ? reject(err) : resolve()));
			})
	};
}
