<script lang="ts">
	import { goto } from '$app/navigation';
	import { authClient } from '$lib/auth-client';
	import { createSignupContext } from '$lib/signup.remote';
	import Check from 'lucide-svelte/icons/check';

	import type { PageData } from './$types';

	let { data }: { data?: PageData } = $props();

	let inviteToken = $state('');
	let passkeyName = $state('Primary passkey');
	let error = $state('');
	let isCreating = $state(false);

	$effect(() => {
		if (data?.invite && !inviteToken) {
			inviteToken = data.invite;
		}
	});

	async function createPasskey(context: string) {
		error = '';
		isCreating = true;

		const result = await authClient.passkey.addPasskey({
			name: passkeyName.trim() || undefined,
			context
		});

		isCreating = false;

		if (result.error) {
			error = result.error.message || 'Passkey registration failed.';
			return;
		}

		await goto('/login');
	}
</script>

<svelte:head>
	<title>Create Passkey · Budget</title>
</svelte:head>

<main class="grid min-h-screen place-items-center bg-zinc-950 px-5 text-zinc-100">
	<form
		{...createSignupContext.enhance(async (signupForm) => {
			error = '';
			isCreating = true;

			try {
				if (!(await signupForm.submit())) {
					error = signupForm.fields.allIssues()?.[0]?.message ?? 'Invalid or expired invite.';
					return;
				}

				if (!signupForm.result?.context) {
					error = 'Invalid or expired invite.';
					return;
				}

				await createPasskey(signupForm.result.context);
			} catch (remoteError) {
				error = remoteError instanceof Error ? remoteError.message : 'Invalid or expired invite.';
			} finally {
				isCreating = false;
			}
		})}
		class="w-full max-w-sm rounded-lg border border-zinc-800 bg-zinc-900 p-5 shadow-xl shadow-black/20"
	>
		<div class="mb-6">
			<p class="text-sm font-medium text-emerald-300">Budget</p>
			<h1 class="mt-1 text-2xl font-semibold tracking-normal text-white">Create passkey</h1>
		</div>

		{#if error}
			<p class="mb-4 rounded-md border border-red-500/40 bg-red-950/50 px-3 py-2 text-sm text-red-100">
				{error}
			</p>
		{/if}

		<label class="grid gap-2 text-sm font-medium text-zinc-200">
			Invite token
			<input
				name="inviteToken"
				bind:value={inviteToken}
				required
				autocomplete="one-time-code"
				class="rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
			/>
		</label>

		<label class="mt-4 grid gap-2 text-sm font-medium text-zinc-200">
			Passkey name
			<input
				bind:value={passkeyName}
				class="rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
			/>
		</label>

		<button
			type="submit"
			aria-label={isCreating ? 'Waiting for passkey' : 'Create passkey'}
			disabled={isCreating}
			class="mt-5 grid w-full place-items-center rounded-md bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-300 focus:outline-none focus:ring-4 focus:ring-emerald-400/40 disabled:cursor-not-allowed disabled:opacity-70"
		>
			{#if isCreating}
				Waiting for passkey
			{:else}
				<Check class="h-4 w-4" aria-hidden="true" />
			{/if}
		</button>
	</form>
</main>
