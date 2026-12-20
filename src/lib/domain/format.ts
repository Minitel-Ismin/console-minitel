const TIMEZONE = 'Europe/Paris';

const dateTimeFormatter = new Intl.DateTimeFormat('fr-FR', {
	timeZone: TIMEZONE,
	day: '2-digit',
	month: '2-digit',
	year: 'numeric',
	hour: '2-digit',
	minute: '2-digit'
});

const dateOnlyFormatter = new Intl.DateTimeFormat('fr-FR', {
	timeZone: TIMEZONE,
	day: '2-digit',
	month: '2-digit',
	year: 'numeric'
});

const longDateTimeFormatter = new Intl.DateTimeFormat('fr-FR', {
	timeZone: TIMEZONE,
	day: '2-digit',
	month: 'short',
	year: 'numeric',
	hour: '2-digit',
	minute: '2-digit'
});

export function formatDateTimeFr(iso: string | null | undefined): string {
	if (!iso) return '—';
	const d = new Date(iso);
	if (Number.isNaN(d.getTime())) return '—';
	return dateTimeFormatter.format(d);
}

export function formatDateFr(iso: string | null | undefined): string {
	if (!iso) return '—';
	const d = new Date(iso);
	if (Number.isNaN(d.getTime())) return '—';
	return dateOnlyFormatter.format(d);
}

export function formatLongDateTimeFr(iso: string | null | undefined): string {
	if (!iso) return '—';
	const d = new Date(iso);
	if (Number.isNaN(d.getTime())) return '—';
	return longDateTimeFormatter.format(d);
}

export function formatRelativeFr(iso: string | null | undefined, now: Date = new Date()): string {
	if (!iso) return 'jamais';
	const d = new Date(iso);
	if (Number.isNaN(d.getTime())) return '—';

	const diffSeconds = Math.round((d.getTime() - now.getTime()) / 1000);
	const abs = Math.abs(diffSeconds);
	const rtf = new Intl.RelativeTimeFormat('fr-FR', { numeric: 'auto' });

	if (abs < 60) return rtf.format(diffSeconds, 'second');
	if (abs < 3600) return rtf.format(Math.round(diffSeconds / 60), 'minute');
	if (abs < 86400) return rtf.format(Math.round(diffSeconds / 3600), 'hour');
	if (abs < 86400 * 30) return rtf.format(Math.round(diffSeconds / 86400), 'day');
	if (abs < 86400 * 365) return rtf.format(Math.round(diffSeconds / (86400 * 30)), 'month');
	return rtf.format(Math.round(diffSeconds / (86400 * 365)), 'year');
}

/**
 * Échappe une cellule CSV (RFC 4180) avec protection contre l'injection de formules tableur.
 */
function escapeCsvCell(value: unknown): string {
	const raw = value === null || value === undefined ? '' : String(value);
	const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
	if (/[";,\r\n]/.test(safe)) {
		return `"${safe.replace(/"/g, '""')}"`;
	}
	return safe;
}

/**
 * Génère un fichier CSV UTF-8 avec BOM (ouverture directe dans Excel / LibreOffice en français).
 */
export function toCsv(headers: string[], rows: unknown[][]): string {
	const lines = [
		headers.map(escapeCsvCell).join(';'),
		...rows.map((row) => row.map(escapeCsvCell).join(';'))
	];
	return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

export interface GroupChipStyle {
	bg: string;
	border: string;
	text: string;
}

const ASSO_PALETTE: GroupChipStyle[] = [
	{ bg: 'rgba(105, 255, 10, 0.10)', border: 'rgba(105, 255, 10, 0.35)', text: '#8cff47' },
	{ bg: 'rgba(56, 189, 248, 0.12)', border: 'rgba(56, 189, 248, 0.35)', text: '#7dd3fc' },
	{ bg: 'rgba(251, 191, 36, 0.12)', border: 'rgba(251, 191, 36, 0.35)', text: '#fde047' },
	{ bg: 'rgba(192, 132, 252, 0.12)', border: 'rgba(192, 132, 252, 0.35)', text: '#d8b4fe' },
	{ bg: 'rgba(45, 212, 191, 0.12)', border: 'rgba(45, 212, 191, 0.35)', text: '#5eead4' },
	{ bg: 'rgba(251, 146, 60, 0.12)', border: 'rgba(251, 146, 60, 0.35)', text: '#fdba74' },
	{ bg: 'rgba(244, 114, 182, 0.12)', border: 'rgba(244, 114, 182, 0.35)', text: '#f9a8d4' },
	{ bg: 'rgba(163, 230, 53, 0.12)', border: 'rgba(163, 230, 53, 0.35)', text: '#bef264' }
];

export function getGroupChipStyle(groupName: string): GroupChipStyle {
	if (groupName === 'admins-infra') {
		return { bg: 'rgba(255, 107, 94, 0.16)', border: 'rgba(255, 107, 94, 0.45)', text: '#ff8a80' };
	}
	if (groupName === 'admins-jeux') {
		return { bg: 'rgba(255, 159, 67, 0.15)', border: 'rgba(255, 159, 67, 0.4)', text: '#ffb870' };
	}
	if (groupName === 'MINITEL') {
		return { bg: 'rgba(105, 255, 10, 0.16)', border: 'rgba(105, 255, 10, 0.5)', text: '#69ff0a' };
	}
	if (groupName === 'cotisants') {
		return { bg: 'rgba(255, 252, 171, 0.14)', border: 'rgba(255, 252, 171, 0.42)', text: '#fffcab' };
	}
	if (groupName === 'etudiants') {
		return { bg: 'rgba(231, 235, 228, 0.08)', border: 'rgba(231, 235, 228, 0.24)', text: '#cbd3c7' };
	}

	let hash = 0;
	for (let i = 0; i < groupName.length; i++) {
		hash = (hash * 31 + groupName.charCodeAt(i)) >>> 0;
	}
	return ASSO_PALETTE[hash % ASSO_PALETTE.length];
}

export const AUDIT_ACTION_LABELS: Record<string, string> = {
	'depannage.restart': 'Redémarrage de service (Dépannage)',
	'application.protect_coolify': 'Protection d’une appli de Coolify',
	'user.update': 'Modification de fiche',
	'user.deactivate': 'Désactivation de compte',
	'user.reactivate': 'Réactivation de compte',
	'user.recovery_email': 'Envoi lien réinitialisation (e-mail)',
	'user.recovery_link': 'Génération lien réinitialisation',
	'group.add_user': 'Ajout dans un groupe',
	'group.remove_user': 'Retrait d’un groupe',
	'bulk.add_group': 'Ajout groupé à un groupe',
	'bulk.remove_group': 'Retrait groupé d’un groupe',
	'bulk.deactivate': 'Désactivation groupée',
	'bulk.reactivate': 'Réactivation groupée',
	'invitation.create': 'Création d’invitation',
	'invitation.delete': 'Suppression d’invitation',
	'invitation.cleanup_expired': 'Nettoyage invitations expirées'
};

export function formatAuditAction(action: string): string {
	return AUDIT_ACTION_LABELS[action] ?? action;
}
