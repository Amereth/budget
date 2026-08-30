<script lang="ts">
	import type { Snippet } from 'svelte'

	const widthClasses = {
		'4xl': 'max-w-4xl',
		'5xl': 'max-w-5xl',
		'6xl': 'max-w-6xl'
	} as const

	type Props = {
		children: Snippet
		maxWidth?: keyof typeof widthClasses
		contentClass?: string
	}

	let { children, maxWidth = '6xl', contentClass = '' }: Props = $props()
</script>

<main class="min-h-screen bg-zinc-950 text-zinc-100">
	<section
		class={`mx-auto grid w-full gap-6 px-5 py-8 md:px-8 ${widthClasses[maxWidth]} ${contentClass}`}
	>
		{@render children()}
	</section>
</main>
