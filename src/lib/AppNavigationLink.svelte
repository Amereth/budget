<script lang="ts">
	import type { Snippet } from 'svelte'

	type Props = {
		href: string
		label: string
		children: Snippet
		active?: boolean
		iconOnly?: boolean
	}

	let { href, label, children, active = false, iconOnly = false }: Props = $props()
</script>

<a
	{href}
	aria-current={active ? 'page' : undefined}
	aria-label={iconOnly ? label : undefined}
	title={iconOnly ? label : undefined}
	class={`${iconOnly ? 'grid w-8 place-items-center' : 'inline-flex px-2.5 text-sm font-semibold'} h-8 items-center rounded-md border border-zinc-700 text-zinc-100 transition hover:border-emerald-400 hover:text-emerald-200 focus:outline-none focus:ring-4 focus:ring-emerald-400/30`}
>
	{@render children()}
</a>

<style>
	a[aria-current='page'] {
		border-color: var(--app-purple);
		background: var(--app-purple);
		color: white;
	}

	a[aria-current='page']:hover {
		border-color: var(--app-purple-deep);
		background: var(--app-purple-deep);
		color: white;
	}
</style>
