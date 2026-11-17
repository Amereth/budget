import { building } from '$app/environment';
import { auth } from '$lib/server/auth';
import { parseThemePreference, THEME_COOKIE } from '$lib/theme';
import { redirect, type Handle } from '@sveltejs/kit';
import { svelteKitHandler } from 'better-auth/svelte-kit';

const publicPathPrefixes = ['/api/auth', '/login', '/signup', '/_app/remote'];

function isPublicPath(pathname: string) {
	return publicPathPrefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

function getSignupRedirect(pathname: string, searchParams: URLSearchParams) {
	const invite = searchParams.get('invite');

	if (pathname === '/' && invite) {
		const params = new URLSearchParams({ invite });

		return `/signup?${params.toString()}`;
	}

	return null;
}

export const handle: Handle = async ({ event, resolve }) => {
	const theme = parseThemePreference(event.cookies.get(THEME_COOKIE));
	event.locals.theme = theme;

	const signupRedirect = getSignupRedirect(event.url.pathname, event.url.searchParams);

	if (signupRedirect) {
		throw redirect(303, signupRedirect);
	}

	const session = await auth.api.getSession({
		headers: event.request.headers
	});

	if (session) {
		event.locals.session = session.session;
		event.locals.user = session.user;
	} else {
		event.locals.session = null;
		event.locals.user = null;
	}

	if (!building && !session && !isPublicPath(event.url.pathname)) {
		throw redirect(303, '/login');
	}

	if (session && (event.url.pathname === '/login' || event.url.pathname === '/signup')) {
		throw redirect(303, '/budget');
	}

	return svelteKitHandler({
		event,
		resolve: (event) =>
			resolve(event, {
				transformPageChunk: ({ html }) => html.replace('%theme%', theme)
			}),
		auth,
		building
	});
};
