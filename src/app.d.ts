import type { AuthActor } from '$lib/types';

declare global {
	namespace App {
		interface Error {
			message: string;
			code?: string;
		}
		interface Locals {
			actor: AuthActor | null;
			authStatus: 'ok' | 'unauthenticated' | 'forbidden';
		}
	}
}

export {};
