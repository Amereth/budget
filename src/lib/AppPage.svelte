<script lang="ts">
	import type { Snippet } from 'svelte'

	type Props = {
		children: Snippet
		contentClass?: string
	}

	let { children, contentClass = '' }: Props = $props()
</script>

<main class="min-h-screen bg-zinc-950 text-zinc-100">
	<section class={`mx-auto grid w-full max-w-6xl gap-6 px-5 py-8 md:px-8 ${contentClass}`}>
		{@render children()}
	</section>
</main>
