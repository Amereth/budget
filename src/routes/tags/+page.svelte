<script lang="ts">
	import { Check, Pencil, Trash2, X } from 'lucide-svelte'
	import { createTag, deleteTag, updateTag } from './tags.remote'

	import type { PageData } from './$types'

	let { data }: { data?: PageData } = $props()
	let editingTagId = $state<number | null>(null)
	let editingTagName = $state('')
	let formMessage = $state('')
	const tags = $derived(Array.isArray(data?.tags) ? data.tags : [])

	function clearFormMessage() {
		formMessage = ''
	}

	function startTagEdit(tag: PageData['tags'][number]) {
		editingTagId = tag.id
		editingTagName = tag.name
		clearFormMessage()
	}

	function cancelTagEdit() {
		editingTagId = null
		editingTagName = ''
		clearFormMessage()
	}
</script>

<svelte:head>
	<title>Tags · Budget</title>
	<meta name="description" content="Budget bucket tags" />
</svelte:head>

<main class="min-h-screen bg-zinc-950 text-zinc-100">
	<section class="mx-auto grid w-full max-w-4xl gap-6 px-5 py-8 md:px-8">
		<header class="flex flex-wrap items-center justify-between gap-3">
			<div>
				<p class="text-sm font-medium text-emerald-300">Budget</p>
				<h1 class="mt-1 text-3xl font-semibold tracking-normal text-white">Tags</h1>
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
					href="/settings"
					class="rounded-md border border-zinc-700 px-2.5 py-1.5 text-sm font-semibold text-zinc-100 transition hover:border-emerald-400 hover:text-emerald-200 focus:outline-none focus:ring-4 focus:ring-emerald-400/30"
				>
					Settings
				</a>
			</nav>
		</header>

		{#if editingTagId === null}
			<form
				{...createTag.enhance(async (tagForm) => {
					clearFormMessage()

					if ((await tagForm.submit()) && tagForm.result?.success) {
						tagForm.element.reset()
						createTag.fields.name.set('')
						formMessage = 'Tag saved.'
					}
				})}
				oninput={clearFormMessage}
				class="rounded-lg border border-zinc-800 bg-zinc-900/80 p-5 shadow-xl shadow-black/20"
			>
				{#if createTag.fields.allIssues()?.[0]}
					<p
						class="mt-4 rounded-md border border-red-500/40 bg-red-950/50 px-3 py-2 text-sm text-red-100"
					>
						{createTag.fields.allIssues()?.[0]?.message}
					</p>
				{/if}

				<div class="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
					<input
						{...createTag.fields.name.as('text')}
						required
						class="h-10 w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
					/>

					<button
						type="submit"
						aria-label={createTag.pending ? 'Saving tag' : 'Add tag'}
						disabled={!!createTag.pending}
						class="h-10 rounded-md border border-emerald-700 px-4 text-sm font-semibold text-zinc-100 transition hover:border-emerald-400 hover:text-emerald-200 focus:outline-none focus:ring-4 focus:ring-emerald-400/30 disabled:cursor-not-allowed disabled:opacity-70"
					>
						{createTag.pending ? 'Saving' : 'Add tag'}
					</button>
				</div>
			</form>
		{:else}
			{@const editTagForm = updateTag.for(editingTagId)}
			<form
				{...editTagForm.enhance(async (tagForm) => {
					clearFormMessage()

					if ((await tagForm.submit()) && tagForm.result?.success) {
						editingTagId = null
						editingTagName = ''
						formMessage = 'Tag saved.'
					}
				})}
				oninput={clearFormMessage}
				class="rounded-lg border border-zinc-800 bg-zinc-900/80 p-5 shadow-xl shadow-black/20"
			>
				{#if editTagForm.fields.allIssues()?.[0]}
					<p
						class="mt-4 rounded-md border border-red-500/40 bg-red-950/50 px-3 py-2 text-sm text-red-100"
					>
						{editTagForm.fields.allIssues()?.[0]?.message}
					</p>
				{/if}

				<input {...editTagForm.fields.id.as('hidden', editingTagId)} />

				<div class="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
					<input
						{...editTagForm.fields.name.as('text', editingTagName)}
						required
						class="h-10 w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
						placeholder="tenerife vacation"
					/>

					<div class="flex gap-2">
						<button
							type="submit"
							aria-label="Save tag"
							disabled={!!editTagForm.pending}
							class="grid h-10 min-w-10 place-items-center rounded-md bg-emerald-400 px-3 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-300 focus:outline-none focus:ring-4 focus:ring-emerald-400/40 disabled:cursor-not-allowed disabled:opacity-70"
						>
							{#if editTagForm.pending}
								Saving
							{:else}
								<Check class="h-4 w-4" aria-hidden="true" />
							{/if}
						</button>

						<button
							type="button"
							aria-label="Cancel tag edit"
							onclick={cancelTagEdit}
							class="grid h-10 w-10 place-items-center rounded-md border border-zinc-700 text-zinc-100 transition hover:border-zinc-500 hover:text-white focus:outline-none focus:ring-4 focus:ring-emerald-400/20"
						>
							<X class="h-4 w-4" aria-hidden="true" />
						</button>
					</div>
				</div>
			</form>
		{/if}

		<section class="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900">
			{#if tags.length === 0}
				<p class="px-4 py-8 text-sm text-zinc-400">No tags yet.</p>
			{:else}
				<ul class="divide-y divide-zinc-800">
					{#each tags as tag}
						{@const removeTagForm = deleteTag.for(tag.id)}
						<li class="grid gap-3 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
							<p class="min-w-0 truncate text-sm font-medium text-zinc-100">{tag.name}</p>

							<div class="flex flex-wrap gap-2 sm:justify-end">
								<button
									type="button"
									aria-label={`Edit ${tag.name}`}
									onclick={() => startTagEdit(tag)}
									class="grid h-9 w-9 place-items-center rounded-md border border-zinc-700 text-zinc-100 transition hover:border-emerald-400 hover:text-emerald-200 focus:outline-none focus:ring-4 focus:ring-emerald-400/30"
								>
									<Pencil class="h-4 w-4" aria-hidden="true" />
								</button>

								<form {...removeTagForm}>
									<input {...removeTagForm.fields.id.as('hidden', tag.id)} />
									<button
										type="submit"
										aria-label={`Delete ${tag.name}`}
										disabled={!!removeTagForm.pending}
										class="grid h-9 min-w-9 place-items-center rounded-md border border-red-800/70 px-2.5 text-sm font-semibold text-red-200 transition hover:border-red-400 hover:text-red-100 focus:outline-none focus:ring-4 focus:ring-red-400/20 disabled:cursor-not-allowed disabled:opacity-70"
									>
										{#if removeTagForm.pending}
											Deleting
										{:else}
											<Trash2 class="h-4 w-4" aria-hidden="true" />
										{/if}
									</button>
								</form>
							</div>

							{#if removeTagForm.fields.allIssues()?.[0]}
								<p
									class="rounded-md border border-red-500/40 bg-red-950/50 px-3 py-2 text-sm text-red-100 sm:col-span-2"
								>
									{removeTagForm.fields.allIssues()?.[0]?.message}
								</p>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
		</section>
	</section>
</main>
