<script lang="ts">
	import { browser } from '$app/environment';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import '@fontsource-variable/inter';
	import '@fontsource-variable/inter/wght-italic.css';
	import './layout.css';
	import favicon from '$lib/assets/favicon.svg';

	import type { Snippet } from 'svelte';
	import type { LayoutData } from './$types';

	let { data, children }: { data?: LayoutData; children: Snippet } = $props();

	const publicPathPrefixes = ['/api/auth', '/login', '/signup', '/_app/remote'];
	const publicRouteIds = ['/login', '/signup'];

	function isPublicPath(pathname: string) {
		return publicPathPrefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
	}

	function isPublicRoute(routeId: string | null) {
		return routeId !== null && publicRouteIds.includes(routeId);
	}

	const isAuthenticated = $derived(!!data?.isAuthenticated);
	const shouldRedirectToLogin = $derived(!isAuthenticated && !isPublicPath(page.url.pathname));
	const shouldRenderChildren = $derived(isAuthenticated || isPublicRoute(page.route.id));

	$effect(() => {
		if (!browser || !shouldRedirectToLogin) {
			return;
		}

		void goto('/login', {
			replaceState: true,
			invalidateAll: true
		});
	});
</script>

<svelte:head><link rel="icon" href={favicon} /></svelte:head>

<div class="app-grid-bg" aria-hidden="true"></div>
<div class="app-shell">
	{#if shouldRenderChildren}
		{@render children()}
	{/if}
</div>
