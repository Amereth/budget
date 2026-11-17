<script lang="ts">
	import { browser } from '$app/environment'
	import { page } from '$app/state'
	import {
		applyThemePreference,
		parseThemePreference,
		readThemePreference,
		type ThemePreference
	} from '$lib/theme'
	import Monitor from 'lucide-svelte/icons/monitor'
	import Moon from 'lucide-svelte/icons/moon'
	import Sun from 'lucide-svelte/icons/sun'

	const options = [
		{ value: 'light', label: 'Light theme', icon: Sun },
		{ value: 'dark', label: 'Dark theme', icon: Moon },
		{ value: 'system', label: 'System theme', icon: Monitor }
	] as const

	let preference = $state<ThemePreference>(
		browser ? readThemePreference() : parseThemePreference(page.data.theme)
	)

	function select(value: ThemePreference) {
		preference = value
		applyThemePreference(value)
	}
</script>

<div role="group" aria-label="Theme" class="flex items-center gap-1">
	{#each options as option (option.value)}
		<button
			type="button"
			aria-label={option.label}
			aria-pressed={preference === option.value}
			title={option.label}
			onclick={() => select(option.value)}
			class="grid h-8 w-8 place-items-center rounded-md border border-transparent text-zinc-200 transition hover:text-white focus:outline-none"
		>
			<option.icon class="h-4 w-4" aria-hidden="true" />
		</button>
	{/each}
</div>

<style>
	button[aria-pressed='true'] {
		border-color: var(--app-purple-border);
		background: var(--app-purple-soft);
		color: var(--app-purple-text);
	}
</style>
