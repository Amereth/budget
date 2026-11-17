<script lang="ts">
	import { goto } from '$app/navigation'
	import { page } from '$app/state'
	import AppNavigationLink from '$lib/AppNavigationLink.svelte'
	import ThemeSwitcher from '$lib/ThemeSwitcher.svelte'
	import { authClient } from '$lib/auth-client'
	import Cog from 'lucide-svelte/icons/cog'
	import LogOut from 'lucide-svelte/icons/log-out'

	const apps = [
		{ href: '/budget', label: 'Budget', prefix: '/budget' },
		{ href: '/auto/fuel', label: 'Auto', prefix: '/auto' },
		{ href: '/wishlist', label: 'Wishlist', prefix: '/wishlist' }
	]

	const budgetItems = [
		{ href: '/budget', label: 'Buckets' },
		{ href: '/budget/spending', label: 'Spending' },
		{ href: '/budget/incomes', label: 'Incomes' },
		{ href: '/budget/swaps', label: 'Swaps' },
		{ href: '/budget/tags', label: 'Tags' },
		{ href: '/budget/settings', label: 'Settings', icon: Cog }
	]
	const autoItems = [
		{ href: '/auto', label: 'Car', icon: undefined },
		{ href: '/auto/edit', label: 'Edit', icon: undefined },
		{ href: '/auto/fuel', label: 'Fuel', icon: undefined },
		{ href: '/auto/maintenance', label: 'Maintenance', icon: undefined },
		{ href: '/auto/parts', label: 'Parts', icon: undefined }
	]
	const activeApp = $derived(apps.find((app) => page.url.pathname.startsWith(app.prefix)) ?? apps[0])
	const navItems = $derived(
		activeApp.prefix === '/wishlist' ? [] : activeApp.prefix === '/auto' ? autoItems : budgetItems
	)

	function isCurrentPath(href: string) {
		return page.url.pathname === href
	}

	async function signOut() {
		await authClient.signOut()
		await goto('/login', { invalidateAll: true })
	}
</script>

<div class="grid justify-items-start gap-2 sm:justify-items-end">
	<nav aria-label="Apps" class="flex flex-wrap items-center gap-2">
		{#each apps as app}
			<AppNavigationLink
				href={app.href}
				label={app.label}
				active={activeApp.href === app.href}
			>
				{app.label}
			</AppNavigationLink>
		{/each}

		<span class="hidden h-5 w-px bg-[var(--app-border)] sm:block" aria-hidden="true"></span>

		<!-- Kept together so the theme and sign-out controls wrap as one row on phones. -->
		<div class="flex items-center gap-2">
			<ThemeSwitcher />
			<span class="h-5 w-px bg-[var(--app-border)]" aria-hidden="true"></span>

			<button
				type="button"
				aria-label="Sign out"
				title="Sign out"
				onclick={signOut}
				class="grid h-8 w-8 place-items-center rounded-md border border-zinc-700 text-zinc-200 transition hover:border-zinc-500 hover:text-white focus:outline-none focus:ring-4 focus:ring-emerald-400/30"
			>
				<LogOut class="h-5 w-5" aria-hidden="true" />
			</button>
		</div>
	</nav>

	{#if navItems.length > 0}
		<nav aria-label={`${activeApp.label} pages`} class="flex flex-wrap items-center gap-2">
			{#each navItems as item}
				{#if item.icon}
					<AppNavigationLink
						href={item.href}
						label={item.label}
						active={isCurrentPath(item.href)}
						iconOnly
					>
						<item.icon class="h-5 w-5" aria-hidden="true" />
					</AppNavigationLink>
				{:else}
					<AppNavigationLink
						href={item.href}
						label={item.label}
						active={isCurrentPath(item.href)}
					>
						{item.label}
					</AppNavigationLink>
				{/if}
			{/each}
		</nav>
	{/if}
</div>
