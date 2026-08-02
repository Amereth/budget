<script lang="ts">
	import { goto } from '$app/navigation'
	import { page } from '$app/state'
	import { authClient } from '$lib/auth-client'
	import { Cog, LogOut } from 'lucide-svelte'

	const navItems = [
		{ href: '/budget', label: 'Buckets' },
		{ href: '/budget/spending', label: 'Spending' },
		{ href: '/budget/incomes', label: 'Incomes' },
		{ href: '/budget/swaps', label: 'Swaps' },
		{ href: '/budget/tags', label: 'Tags' },
		{ href: '/budget/settings', label: 'Settings', icon: Cog }
	]

	function isCurrentPath(href: string) {
		return page.url.pathname === href
	}

	async function signOut() {
		await authClient.signOut()
		await goto('/login', { invalidateAll: true })
	}
</script>

<nav class="flex flex-wrap items-center gap-2">
	{#each navItems as item}
		{#if !isCurrentPath(item.href)}
			{#if item.icon}
				<a
					href={item.href}
					aria-label={item.label}
					title={item.label}
					class="grid h-8 w-8 place-items-center rounded-md border border-zinc-700 text-zinc-100 transition hover:border-emerald-400 hover:text-emerald-200 focus:outline-none focus:ring-4 focus:ring-emerald-400/30"
				>
					<item.icon class="h-5 w-5" aria-hidden="true" />
				</a>
			{:else}
				<a
					href={item.href}
					class="rounded-md border border-zinc-700 px-2.5 py-1.5 text-sm font-semibold text-zinc-100 transition hover:border-emerald-400 hover:text-emerald-200 focus:outline-none focus:ring-4 focus:ring-emerald-400/30"
				>
					{item.label}
				</a>
			{/if}
		{/if}
	{/each}

	<button
		type="button"
		aria-label="Sign out"
		title="Sign out"
		onclick={signOut}
		class="grid h-8 w-8 place-items-center rounded-md border border-zinc-700 text-zinc-200 transition hover:border-zinc-500 hover:text-white focus:outline-none focus:ring-4 focus:ring-emerald-400/30"
	>
		<LogOut class="h-5 w-5" aria-hidden="true" />
	</button>
</nav>
