<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { authClient } from '$lib/auth-client';
	import { Check } from 'lucide-svelte';

	let error = $state('');
	let isSigningIn = $state(false);

	async function signIn() {
		error = '';
		isSigningIn = true;

		const result = await authClient.signIn.passkey();
		isSigningIn = false;

		if (result.error) {
			error = result.error.message || 'Passkey sign in failed.';
			return;
		}

		await goto(page.url.searchParams.get('next') || '/', { invalidateAll: true });
	}
</script>

<svelte:head>
	<title>Sign In · Budget</title>
</svelte:head>

<main class="grid min-h-screen place-items-center bg-zinc-950 px-5 text-zinc-100">
	<section class="w-full max-w-sm rounded-lg border border-zinc-800 bg-zinc-900 p-5 shadow-xl shadow-black/20">
		<div class="mb-6">
			<p class="text-sm font-medium text-emerald-300">Budget</p>
			<h1 class="mt-1 text-2xl font-semibold tracking-normal text-white">Sign in</h1>
		</div>

		<input class="sr-only" autocomplete="username webauthn" aria-hidden="true" tabindex="-1" />

		{#if error}
			<p class="mb-4 rounded-md border border-red-500/40 bg-red-950/50 px-3 py-2 text-sm text-red-100">
				{error}
			</p>
		{/if}

		<button
			type="button"
			aria-label={isSigningIn ? 'Waiting for passkey' : 'Sign in with passkey'}
			disabled={isSigningIn}
			onclick={signIn}
			class="grid w-full place-items-center rounded-md bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-300 focus:outline-none focus:ring-4 focus:ring-emerald-400/40 disabled:cursor-not-allowed disabled:opacity-70"
		>
			{#if isSigningIn}
				Waiting for passkey
			{:else}
				<Check class="h-4 w-4" aria-hidden="true" />
			{/if}
		</button>
	</section>
</main>
