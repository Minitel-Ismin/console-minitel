export type ActorRole = 'admin' | 'superadmin';

export interface AuthActor {
	uid: string;
	username: string;
	email: string;
	name: string;
	groups: string[];
	role: ActorRole;
	isDevSimulated?: boolean;
}

export interface AuthentikGroupRef {
	pk: string;
	num_pk?: number;
	name: string;
	is_superuser: boolean;
	parent?: string | null;
	parent_name?: string | null;
	attributes?: Record<string, unknown>;
}

export interface AuthentikGroup extends AuthentikGroupRef {
	users?: number[];
	users_obj?: Array<{
		pk: number;
		username: string;
		name: string;
		is_active: boolean;
		email: string;
		uid?: string;
	}>;
}

export interface AuthentikUserAttributes {
	cursus?: string;
	promo?: string;
	charte_acceptee?: boolean;
	[key: string]: unknown;
}

export interface AuthentikUser {
	pk: number;
	uid: string;
	username: string;
	name: string;
	is_active: boolean;
	is_superuser: boolean;
	email: string;
	type: 'internal' | 'external' | 'service_account' | 'internal_service_account' | string;
	path: string;
	groups: string[];
	groups_obj: AuthentikGroupRef[];
	last_login: string | null;
	date_joined: string;
	attributes: AuthentikUserAttributes;
}

export interface AuthentikApplication {
	pk: string;
	name: string;
	slug: string;
	provider?: number | null;
	provider_obj?: {
		pk: number;
		name: string;
		verbose_name?: string;
	} | null;
	launch_url?: string | null;
	open_in_new_tab?: boolean;
	meta_launch_url?: string | null;
	meta_description?: string | null;
	meta_publisher?: string | null;
	policy_engine_mode?: 'all' | 'any';
	group?: string | null;
	meta_hide?: boolean;
	meta_icon?: string | null;
}

/** Champs d'affichage et de comportement modifiables depuis la console. */
export interface ApplicationSettingsInput {
	name?: string;
	group?: string;
	meta_launch_url?: string;
	meta_description?: string;
	meta_publisher?: string;
	open_in_new_tab?: boolean;
	meta_hide?: boolean;
	policy_engine_mode?: 'all' | 'any';
}

export interface AuthentikProviderSummary {
	pk: number;
	name: string;
	assigned_application_slug?: string | null;
	assigned_backchannel_application_slug?: string | null;
}

export interface AuthentikPolicyBinding {
	pk: string;
	target: string;
	policy: string | null;
	group: string | null;
	user: number | null;
	group_obj?: {
		pk: string;
		name: string;
		is_superuser?: boolean;
	} | null;
	policy_obj?: {
		pk: string;
		name: string;
		verbose_name?: string;
	} | null;
	user_obj?: {
		pk: number;
		username: string;
		name: string;
	} | null;
	negate: boolean;
	enabled: boolean;
	order: number;
	timeout?: number;
}

export interface AuthentikFlow {
	pk: string;
	slug: string;
	name: string;
	title: string;
	designation: string;
}

export interface AuthentikInvitation {
	pk: string;
	name: string;
	expires: string | null;
	fixed_data?: Record<string, unknown>;
	created_by?: {
		pk: number;
		username: string;
		name: string;
	} | null;
	single_use: boolean;
	flow: string | null;
	flow_obj?: {
		pk: string;
		slug: string;
		name: string;
		title?: string;
	} | null;
}

export interface AuthentikEmailStage {
	pk: string;
	name: string;
}

export interface AuthentikPaginatedResponse<T> {
	pagination: {
		next: number;
		previous: number;
		count: number;
		current: number;
		total_pages: number;
		start_index: number;
		end_index: number;
	};
	results: T[];
}

export type GroupCategoryKind = 'status' | 'association' | 'admin' | 'other';

export interface InvitationCategory {
	slug: string; // e.g. 'etudiant', 'cotisant', 'bda'
	flowPk: string;
	flowSlug: string; // e.g. 'minitel-invitation-bda'
	label: string; // e.g. 'Étudiant', 'Cotisant', 'BDA'
	kind: 'status' | 'association';
	groupName: string | null; // exact Authentik group name, e.g. 'BDA', 'etudiants'
	groupPk: string | null;
}

export interface EffectiveAppAccess {
	app: AuthentikApplication;
	hasAccess: boolean;
	suspended: boolean; // true when account is disabled (would have access if active)
	viaGroups: string[]; // e.g. ['BDA'] or ['super-utilisateur']
	unrestricted: boolean; // true if app has no bindings
	hasCustomPolicies: boolean;
}

export interface ApplicationGroupBinding {
	pk: string; // identifiant de la liaison
	groupPk: string;
	name: string;
	negate: boolean;
	enabled: boolean;
	order: number;
}

export interface ApplicationAccessSummary {
	app: AuthentikApplication;
	groupBindings: ApplicationGroupBinding[];
	boundGroups: Array<{
		pk: string;
		name: string;
		negate: boolean;
	}>;
	hasCustomPolicies: boolean;
	unrestricted: boolean;
	authorizedCount: number;
	activeAuthorizedCount: number;
	sampleUsers: Array<{
		pk: number;
		name: string;
		username: string;
		is_active: boolean;
		viaGroups: string[];
	}>;
}

export interface AuditLogEntry {
	id: number;
	actor_uid: string;
	actor_username: string;
	actor_name: string;
	actor_role: ActorRole;
	action: string;
	target_type: string;
	target_id: string;
	target_label: string;
	details: Record<string, unknown>;
	result: 'ok' | 'error' | 'denied';
	error_message: string | null;
	created_at: string;
}

export interface UserFilterOptions {
	search?: string;
	groups?: string[];
	promo?: string;
	cursus?: string;
	status?: 'all' | 'active' | 'inactive';
	noAsso?: boolean;
	nonCotisant?: boolean;
}

export interface PaginatedResult<T> {
	items: T[];
	total: number;
	page: number;
	pageSize: number;
	totalPages: number;
}

export const CURSUS_OPTIONS = [
	'ISMIN',
	'Master',
	'Doctorat',
	'Échange',
	'Personnel',
	'Autre'
] as const;

export const INTERNAL_GROUP_PREFIX = 'authentik ';
export const INVITATION_FLOW_PREFIX = 'minitel-invitation-';
export const STATUS_GROUPS = ['etudiants', 'cotisants'] as const;
