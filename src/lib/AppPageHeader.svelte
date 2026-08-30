<script lang="ts">
	import AppNavigation from '$lib/AppNavigation.svelte'

	type Props = {
		app: string
		title: string
		description?: string
	}

	let { app, title, description }: Props = $props()
</script>

<header class="grid gap-2">
	<div class="flex flex-wrap items-center justify-between gap-3">
		<div>
			<p class="text-sm font-medium text-emerald-300">{app}</p>
			<h1 class="mt-1 text-3xl font-semibold tracking-normal text-white">{title}</h1>
		</div>

		<AppNavigation />
	</div>

	{#if description}
		<p class="text-sm text-zinc-400">{description}</p>
	{/if}
</header>
