import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ locals }) => ({
	isAuthenticated: !!locals.user,
	theme: locals.theme
});
