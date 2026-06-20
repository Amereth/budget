<script lang="ts">
	import { browser } from '$app/environment';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { authClient } from '$lib/auth-client';
	import { SESSION_INACTIVITY_TIMEOUT_MS } from '$lib/session';
	import './layout.css';
	import favicon from '$lib/assets/favicon.svg';

	let { children, data } = $props();

	$effect(() => {
		if (!browser || !data.isAuthenticated) {
			return;
		}

		let timeout: ReturnType<typeof setTimeout> | undefined;
		let lastActivityAt = Date.now();
		let isSigningOut = false;

		async function signOutForInactivity() {
			if (isSigningOut) {
				return;
			}

			isSigningOut = true;

			try {
				await authClient.signOut();
			} finally {
				const next = `${page.url.pathname}${page.url.search}`;
				await goto(`/login?next=${encodeURIComponent(next)}`, {
					replaceState: true,
					invalidateAll: true
				});
			}
		}

		function scheduleSignOut() {
			clearTimeout(timeout);

			const remainingTime = SESSION_INACTIVITY_TIMEOUT_MS - (Date.now() - lastActivityAt);

			if (remainingTime <= 0) {
				void signOutForInactivity();
				return;
			}

			timeout = setTimeout(() => {
				void signOutForInactivity();
			}, remainingTime);
		}

		function recordActivity() {
			if (isSigningOut || document.visibilityState === 'hidden') {
				return;
			}

			lastActivityAt = Date.now();
			scheduleSignOut();
		}

		function handleVisibilityChange() {
			if (document.visibilityState === 'visible') {
				scheduleSignOut();
			}
		}

		const activityEvents = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll'] as const;

		for (const eventName of activityEvents) {
			window.addEventListener(eventName, recordActivity, { passive: true });
		}

		document.addEventListener('visibilitychange', handleVisibilityChange);
		scheduleSignOut();

		return () => {
			clearTimeout(timeout);

			for (const eventName of activityEvents) {
				window.removeEventListener(eventName, recordActivity);
			}

			document.removeEventListener('visibilitychange', handleVisibilityChange);
		};
	});
</script>

<svelte:head><link rel="icon" href={favicon} /></svelte:head>

<div class="app-grid-bg" aria-hidden="true"></div>
<div class="app-shell">
	{@render children()}
</div>
