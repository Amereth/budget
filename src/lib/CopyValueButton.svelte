<script lang="ts">
	import Check from 'lucide-svelte/icons/check'
	import Copy from 'lucide-svelte/icons/copy'
	import { onDestroy } from 'svelte'

	type Props = {
		value: string
		label: string
	}

	let { value, label }: Props = $props()
	let state = $state<'idle' | 'copied' | 'error'>('idle')
	let resetTimer: ReturnType<typeof setTimeout> | undefined

	onDestroy(() => {
		if (resetTimer) clearTimeout(resetTimer)
	})

	async function copyValue() {
		try {
			await navigator.clipboard.writeText(value)
			state = 'copied'
		} catch {
			state = 'error'
		}

		if (resetTimer) clearTimeout(resetTimer)
		resetTimer = setTimeout(() => (state = 'idle'), 2000)
	}
</script>

<button
	type="button"
	onclick={copyValue}
	disabled={!value}
	aria-label={`Copy ${label}`}
	class="inline-flex h-9 shrink-0 items-center gap-2 rounded-md border border-zinc-700 px-3 text-sm font-semibold text-zinc-200 transition hover:border-emerald-400 hover:text-emerald-200 focus:outline-none focus:ring-4 focus:ring-emerald-400/30 disabled:cursor-not-allowed disabled:opacity-50"
>
	{#if state === 'copied'}
		<Check class="h-4 w-4" aria-hidden="true" />
		<span aria-live="polite">Copied</span>
	{:else}
		<Copy class="h-4 w-4" aria-hidden="true" />
		<span aria-live="polite">{state === 'error' ? 'Copy failed' : 'Copy'}</span>
	{/if}
</button>
