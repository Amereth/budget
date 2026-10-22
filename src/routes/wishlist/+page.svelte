<script lang="ts">
	import { enhance } from '$app/forms'
	import AppNavigationLink from '$lib/AppNavigationLink.svelte'
	import AppPage from '$lib/AppPage.svelte'
	import AppPageHeader from '$lib/AppPageHeader.svelte'
	import ExternalLink from 'lucide-svelte/icons/external-link'
	import Lock from 'lucide-svelte/icons/lock'
	import Pencil from 'lucide-svelte/icons/pencil'
	import Trash2 from 'lucide-svelte/icons/trash-2'

	import type { ActionData, PageData } from './$types'

	let { data, form }: { data: PageData; form?: ActionData } = $props()
	let saving = $state(false)
	let deletingId = $state<number | null>(null)
	const values = $derived(
		form?.values ?? {
			name: data.editingWish?.name ?? '',
			link: data.editingWish?.link ?? '',
			tag: data.editingWish?.tag?.name ?? '',
			isPrivate: data.editingWish?.isPrivate ?? false
		}
	)
	const filteredWishes = $derived(
		data.activeTagId === null
			? data.wishes
			: data.wishes.filter((wish) => wish.tag?.id === data.activeTagId)
	)
	const wishlistHref = $derived(`/wishlist?user=${encodeURIComponent(data.selectedUser.id)}`)
</script>

<svelte:head>
	<title>
		{data.isOwnWishlist ? 'My wishlist' : `${data.selectedUser.name}’s wishlist`} · Wishlist
	</title>
	<meta name="description" content="Keep your wishes together and explore other wishlists." />
</svelte:head>

<AppPage>
	<AppPageHeader
		app="Wishlist"
		title={data.isOwnWishlist ? 'My wishlist' : `${data.selectedUser.name}’s wishlist`}
	/>

	<nav aria-label="User wishlists" class="flex flex-wrap items-center gap-2 justify-self-start">
		{#each data.users as user (user.id)}
			<AppNavigationLink
				href={`/wishlist?user=${encodeURIComponent(user.id)}`}
				label={user.name}
				active={data.selectedUser.id === user.id}
			>
				{user.name}{user.id === data.currentUserId ? ' (you)' : ''}
			</AppNavigationLink>
		{/each}
	</nav>

	{#if form?.error}
		<p
			role="alert"
			class="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800"
		>
			{form.error}
		</p>
	{/if}

	{#if data.isOwnWishlist}
		<form
			id="wish-form"
			method="POST"
			action={data.editingWish ? `?/save&edit=${data.editingWish.id}` : '?/save'}
			use:enhance={({ formElement }) => {
				saving = true
				return async ({ result, update }) => {
					try {
						if (result.type === 'redirect') formElement.reset()
						await update()
					} finally {
						saving = false
					}
				}
			}}
			aria-label={data.editingWish ? 'Edit wish' : 'Add a wish'}
			aria-describedby="wish-required-fields"
			class="rounded-lg border border-zinc-800 bg-zinc-900/80 p-5 shadow-xl shadow-black/20"
		>
			<p id="wish-required-fields" class="mb-4 text-sm text-zinc-400">Enter a name or a link.</p>
			{#if data.editingWish}
				<input type="hidden" name="id" value={data.editingWish.id} />
			{/if}

			<div class="grid gap-4 sm:grid-cols-2">
				<label class="grid gap-2 text-sm font-medium text-zinc-200">
					Name
					<input
						name="name"
						value={values.name}
						maxlength="200"
						placeholder="Something you’d love"
						class="w-full min-w-0 border px-3 py-2"
					/>
				</label>
				<label class="grid gap-2 text-sm font-medium text-zinc-200">
					Link
					<input
						name="link"
						type="url"
						value={values.link}
						maxlength="2048"
						placeholder="https://"
						class="w-full min-w-0 border px-3 py-2"
					/>
				</label>
				<label class="grid gap-2 text-sm font-medium text-zinc-200">
					Tag
					<input
						name="tag"
						value={values.tag}
						list="wishlist-tag-options"
						maxlength="80"
						autocomplete="off"
						placeholder="Choose or create a tag"
						class="w-full min-w-0 border px-3 py-2"
					/>
				</label>
				<label class="flex items-center gap-3 self-end py-2 text-sm text-zinc-200">
					<input
						name="isPrivate"
						type="checkbox"
						checked={values.isPrivate}
						class="h-4 w-4 accent-emerald-500"
					/>
					<span>
						<span class="font-medium">Private</span>
						<span class="ml-2 text-zinc-400">Only you can see this wish</span>
					</span>
				</label>
			</div>

			<datalist id="wishlist-tag-options">
				{#each data.tagSuggestions as tag (tag.id)}
					<option value={tag.name}></option>
				{/each}
			</datalist>

			<div class="mt-5 flex items-center gap-3">
				<button
					type="submit"
					disabled={saving}
					class="rounded-md border border-emerald-700 px-4 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-70"
				>
					{saving ? 'Saving…' : data.editingWish ? 'Save wish' : 'Add wish'}
				</button>
				{#if data.editingWish}
					<a
						href="/wishlist"
						class="rounded-md border border-zinc-700 px-4 py-2 text-sm font-semibold"
					>
						Cancel
					</a>
				{/if}
			</div>
		</form>
	{/if}

	<section
		aria-labelledby="wishes-title"
		class="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900"
	>
		<div class="grid gap-3 border-b border-zinc-800 px-5 py-4">
			<div class="flex items-center justify-between gap-3">
				<h2 id="wishes-title">Wishes</h2>
				<span class="text-sm text-zinc-400">{filteredWishes.length}</span>
			</div>
			<nav
				aria-label="Filter wishes by tag"
				class="flex flex-wrap items-center gap-2 justify-self-start"
			>
				<AppNavigationLink
					href={wishlistHref}
					label="All wishes"
					active={data.activeTagId === null}
				>
					All wishes
				</AppNavigationLink>
				{#each data.filterTags as tag (tag.id)}
					<AppNavigationLink
						href={`${wishlistHref}&tag=${tag.id}`}
						label={tag.name}
						active={data.activeTagId === tag.id}
					>
						{tag.name}
					</AppNavigationLink>
				{/each}
			</nav>
		</div>

		{#if filteredWishes.length === 0}
			<p class="px-5 py-8 text-sm text-zinc-400">
				{data.isOwnWishlist ? 'No wishes yet. Add your first wish above.' : 'No public wishes yet.'}
			</p>
		{:else}
			<ul class="divide-y divide-zinc-800">
				{#each filteredWishes as wish (wish.id)}
					<li class="flex items-start justify-between gap-4 px-5 py-4">
						<div class="min-w-0">
							<p class="break-words font-medium text-zinc-100 [overflow-wrap:anywhere]">
								{wish.name || 'Untitled wish'}
							</p>
							{#if wish.link}
								<a
									href={wish.link}
									target="_blank"
									rel="noopener noreferrer"
									class="mt-1 inline-flex max-w-full items-center gap-1.5 text-sm text-emerald-300 hover:underline"
								>
									<span class="truncate">{wish.link}</span>
									<ExternalLink class="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
								</a>
							{/if}
							{#if wish.tag || wish.isPrivate}
								<div class="mt-2 flex flex-wrap items-center gap-2 text-xs text-zinc-400">
									{#if wish.tag}
										<a
											href={`${wishlistHref}&tag=${wish.tag.id}`}
											class="rounded-md border border-zinc-700 px-2 py-1 hover:text-emerald-300"
										>
											{wish.tag.name}
										</a>
									{/if}
									{#if wish.isPrivate}
										<span class="inline-flex items-center gap-1">
											<Lock class="h-3.5 w-3.5" aria-hidden="true" />Private
										</span>
									{/if}
								</div>
							{/if}
						</div>
						{#if data.isOwnWishlist}
							<div class="flex shrink-0 gap-2">
								<a
									href={`/wishlist?edit=${wish.id}#wish-form`}
									aria-label={`Edit ${wish.name || 'wish'}`}
									class="grid h-9 w-9 place-items-center rounded-md border border-zinc-700 text-zinc-100 hover:border-emerald-400 hover:text-emerald-200"
								>
									<Pencil class="h-4 w-4" aria-hidden="true" />
								</a>
								<form
									method="POST"
									action="?/delete"
									use:enhance={() => {
										deletingId = wish.id
										return async ({ update }) => {
											try {
												await update()
											} finally {
												deletingId = null
											}
										}
									}}
								>
									<input type="hidden" name="id" value={wish.id} />
									<button
										type="submit"
										aria-label={`Delete ${wish.name || 'wish'}`}
										disabled={deletingId !== null}
										class="grid h-9 w-9 place-items-center rounded-md border border-red-800/70 text-red-800 hover:border-red-400 disabled:cursor-not-allowed disabled:opacity-70"
									>
										<Trash2 class="h-4 w-4" aria-hidden="true" />
									</button>
								</form>
							</div>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
	</section>
</AppPage>
