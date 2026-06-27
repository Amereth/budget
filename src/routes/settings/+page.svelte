<script lang="ts">
	import { Check, X } from 'lucide-svelte'

	import { nipponColors } from '$lib/nippon-colors'
	import { updateSettings } from './settings.remote'

	import type { PageData } from './$types'

	let { data }: { data?: PageData } = $props()

	const sortedNipponColors = [...nipponColors].sort((firstColor, secondColor) => {
		return firstColor.hex.localeCompare(secondColor.hex) || Number(firstColor.id) - Number(secondColor.id)
	})

	function getInitialColorIndex(color: string | null) {
		if (!color) {
			return null
		}

		const normalizedColor = color.trim().toUpperCase()
		const colorIndex = sortedNipponColors.findIndex(
			(nipponColor) => nipponColor.hex === normalizedColor
		)

		return colorIndex === -1 ? null : colorIndex
	}

	const getInitialName = () => data?.user?.name ?? ''
	const getInitialColorIndexFromData = () => getInitialColorIndex(data?.user?.color ?? null)

	let savedName = $state(getInitialName())
	let savedColorIndex = $state<number | null>(getInitialColorIndexFromData())
	let name = $state(getInitialName())
	let selectedColorIndex = $state<number | null>(getInitialColorIndexFromData())
	let formMessage = $state('')

	let selectedColor = $derived(
		selectedColorIndex === null ? null : (sortedNipponColors[selectedColorIndex] ?? null)
	)

	function clearFormMessage() {
		formMessage = ''
	}

	function resetForm() {
		name = savedName
		selectedColorIndex = savedColorIndex
		clearFormMessage()
	}

	function saveFormState() {
		savedName = name.trim()
		name = savedName
		savedColorIndex = selectedColorIndex
	}
</script>

<svelte:head>
	<title>Settings · Budget</title>
	<meta name="description" content="Budget settings" />
</svelte:head>

<main class="min-h-screen bg-zinc-950 text-zinc-100">
	<section class="mx-auto grid w-full max-w-4xl gap-6 px-5 py-8 md:px-8">
		<header class="flex flex-wrap items-center justify-between gap-3">
			<div>
				<p class="text-sm font-medium text-emerald-300">Budget</p>
				<h1 class="mt-1 text-3xl font-semibold tracking-normal text-white">Settings</h1>
			</div>

			<nav class="flex flex-wrap items-center gap-2">
				<a
					href="/"
					class="rounded-md border border-zinc-700 px-2.5 py-1.5 text-sm font-semibold text-zinc-100 transition hover:border-emerald-400 hover:text-emerald-200 focus:outline-none focus:ring-4 focus:ring-emerald-400/30"
				>
					Buckets
				</a>

				<a
					href="/spending"
					class="rounded-md border border-zinc-700 px-2.5 py-1.5 text-sm font-semibold text-zinc-100 transition hover:border-emerald-400 hover:text-emerald-200 focus:outline-none focus:ring-4 focus:ring-emerald-400/30"
				>
					Spending
				</a>

				<a
					href="/incomes"
					class="rounded-md border border-zinc-700 px-2.5 py-1.5 text-sm font-semibold text-zinc-100 transition hover:border-emerald-400 hover:text-emerald-200 focus:outline-none focus:ring-4 focus:ring-emerald-400/30"
				>
					Incomes
				</a>

				<a
					href="/swaps"
					class="rounded-md border border-zinc-700 px-2.5 py-1.5 text-sm font-semibold text-zinc-100 transition hover:border-emerald-400 hover:text-emerald-200 focus:outline-none focus:ring-4 focus:ring-emerald-400/30"
				>
					Swaps
				</a>

				<a
					href="/tags"
					class="rounded-md border border-zinc-700 px-2.5 py-1.5 text-sm font-semibold text-zinc-100 transition hover:border-emerald-400 hover:text-emerald-200 focus:outline-none focus:ring-4 focus:ring-emerald-400/30"
				>
					Tags
				</a>
			</nav>
		</header>

		<form
			{...updateSettings.enhance(async (settingsForm) => {
				clearFormMessage()

				if ((await settingsForm.submit()) && settingsForm.result?.success) {
					saveFormState()
					formMessage = 'Settings saved.'
				}
			})}
			oninput={clearFormMessage}
			class="rounded-lg border border-zinc-800 bg-zinc-900/80 p-5 shadow-xl shadow-black/20"
		>
			<input type="hidden" name="color" value={selectedColor?.hex ?? ''} />

			{#if updateSettings.fields.allIssues()?.[0]}
				<p class="rounded-md border border-red-500/40 bg-red-950/50 px-3 py-2 text-sm text-red-100">
					{updateSettings.fields.allIssues()?.[0]?.message}
				</p>
			{/if}

			{#if formMessage}
				<p class="rounded-md border border-emerald-500/40 bg-emerald-950/40 px-3 py-2 text-sm text-emerald-100">
					{formMessage}
				</p>
			{/if}

			<div class="grid gap-5">
				<label class="grid gap-2">
					<span class="text-sm font-semibold text-zinc-200">Name</span>
					<input
						type="text"
						name="name"
						required
						bind:value={name}
						class="h-10 w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
					/>
				</label>

				<div class="grid gap-2">
					<span class="text-sm font-semibold text-zinc-200">Color</span>
					<div
						class="grid max-h-[28rem] grid-cols-[repeat(auto-fill,2.5rem)] gap-2 overflow-y-auto rounded-lg border border-zinc-800 bg-zinc-950 p-3"
					>
						{#each sortedNipponColors as nipponColor, nipponColorIndex}
							<button
								type="button"
								aria-label={`${nipponColor.name} ${nipponColor.romanizedName} ${nipponColor.hex}`}
								title={`${nipponColor.name} · ${nipponColor.romanizedName} · ${nipponColor.hex}`}
								onclick={() => {
									selectedColorIndex = nipponColorIndex
									clearFormMessage()
								}}
								class={`relative grid h-10 w-10 place-items-center rounded-md border transition focus:outline-none focus:ring-4 focus:ring-emerald-400/30 ${
									selectedColorIndex === nipponColorIndex
										? 'border-white ring-2 ring-emerald-300 ring-offset-2 ring-offset-zinc-950'
										: 'border-transparent hover:border-zinc-100'
								}`}
								style={`background-color: ${nipponColor.hex}`}
							>
								{#if selectedColorIndex === nipponColorIndex}
									<span class="grid h-6 w-6 place-items-center rounded-full bg-zinc-950/85 text-white shadow">
										<Check class="h-4 w-4" aria-hidden="true" />
									</span>
								{/if}
							</button>
						{/each}
					</div>
				</div>
			</div>

			<div class="mt-5 flex flex-wrap justify-end gap-2">
				<button
					type="button"
					onclick={resetForm}
					class="inline-flex h-10 items-center gap-2 rounded-md border border-zinc-700 px-3 text-sm font-semibold text-zinc-100 transition hover:border-zinc-500 hover:text-white focus:outline-none focus:ring-4 focus:ring-emerald-400/20"
				>
					<X class="h-4 w-4" aria-hidden="true" />
					Cancel
				</button>

				<button
					type="submit"
					disabled={!!updateSettings.pending}
					class="inline-flex h-10 items-center gap-2 rounded-md bg-emerald-400 px-3 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-300 focus:outline-none focus:ring-4 focus:ring-emerald-400/40 disabled:cursor-not-allowed disabled:opacity-70"
				>
					{#if updateSettings.pending}
						Saving
					{:else}
						<Check class="h-4 w-4" aria-hidden="true" />
						OK
					{/if}
				</button>
			</div>
		</form>
	</section>
</main>
