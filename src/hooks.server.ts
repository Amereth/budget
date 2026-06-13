import { building } from '$app/environment';
import { auth } from '$lib/server/auth';
import { redirect, type Handle } from '@sveltejs/kit';
import { svelteKitHandler } from 'better-auth/svelte-kit';

const publicPathPrefixes = ['/api/auth', '/login', '/signup', '/_app/remote'];

function isPublicPath(pathname: string) {
	return publicPathPrefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export const handle: Handle = async ({ event, resolve }) => {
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
		const next = `${event.url.pathname}${event.url.search}`;
		throw redirect(303, `/login?next=${encodeURIComponent(next)}`);
	}

	if (session && (event.url.pathname === '/login' || event.url.pathname === '/signup')) {
		throw redirect(303, '/');
	}

	return svelteKitHandler({ event, resolve, auth, building });
};
