// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	namespace App {
		// interface Error {}
		interface Locals {
			session: import('$lib/server/auth').AuthSession | null;
			user: import('$lib/server/auth').AuthUser | null;
			theme: import('$lib/theme').ThemePreference;
		}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}
}

export {};
