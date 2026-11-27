export type ToastKind = 'success' | 'error' | 'info';

export interface ToastItem {
	id: string;
	kind: ToastKind;
	title: string;
	description?: string;
	actionLabel?: string;
	onAction?: () => void | Promise<void>;
}

class ToastStore {
	items = $state<ToastItem[]>([]);

	push(toast: Omit<ToastItem, 'id'>, durationMs = 5000): string {
		const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
		this.items = [...this.items, { ...toast, id }];
		if (durationMs > 0) {
			setTimeout(() => {
				this.dismiss(id);
			}, durationMs);
		}
		return id;
	}

	dismiss(id: string): void {
		this.items = this.items.filter((t) => t.id !== id);
	}
}

export const toasts = new ToastStore();
