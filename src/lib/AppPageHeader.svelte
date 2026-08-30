<script lang="ts">
	import AppNavigation from '$lib/AppNavigation.svelte'

	type Props = {
		app: string
		title: string
		description?: string
	}

	let { app, title, description }: Props = $props()
</script>

<header class="flex flex-wrap items-center justify-between gap-3">
	<div>
		<p class="text-sm font-medium text-emerald-300">{app}</p>
		<h1 class="mt-1 text-3xl font-semibold tracking-normal text-white">{title}</h1>
		{#if description}
			<p class="mt-2 text-sm text-zinc-400">{description}</p>
		{/if}
	</div>

	<AppNavigation />
</header>
