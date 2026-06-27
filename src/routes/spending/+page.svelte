<script lang="ts">
	import { formatAmount as formatExactAmount } from '$lib/amount'
	import { onMount } from 'svelte'
	import { createSpendings } from './spending.remote'

	import type { PageData } from './$types'

	type Bucket = PageData['buckets'][number]
	type BucketCurrency = NonNullable<Bucket['currency']>
	type BucketGroup = PageData['bucketGroups'][number]

	type BucketOptionGroup = {
		id: number | null
		label: string
		buckets: Bucket[]
	}

	type SpendingRow = {
		id: number
		amount: string
		category: string
		description: string
		occurredOn: string
		detailsOpen: boolean
	}

	type SpendingDraft = {
		bucketId: string
		spendings: Omit<SpendingRow, 'id'>[]
	}

	const draftStorageKey = 'budget.spending.draft'

	let { data }: { data?: PageData } = $props()
	let numberLocale = $state('en-US')
	let bucketId = $state('')
	let nextSpendingRowId = 1
	let spendings = $state<SpendingRow[]>([createSpendingRow()])
	let formMessage = $state('')
	let draftReady = $state(false)

	const buckets = $derived(Array.isArray(data?.buckets) ? data.buckets : [])
	const bucketGroups = $derived(Array.isArray(data?.bucketGroups) ? data.bucketGroups : [])
	const spendingHistory = $derived(Array.isArray(data?.spendings) ? data.spendings : [])
	const categories = $derived(Array.isArray(data?.categories) ? data.categories : [])
	const selectedBucket = $derived(buckets.find((bucket) => String(bucket.id) === bucketId))
	const selectedBucketSpendings = $derived(
		spendingHistory.filter((spending) => String(spending.bucketId) === bucketId)
	)
	const bucketOptionGroups = $derived(buildBucketOptionGroups(bucketGroups, buckets))
	const categoryOptions = $derived(buildCategoryOptions(categories, spendings))
	const dateFormatter = $derived(
		new Intl.DateTimeFormat(numberLocale, {
			dateStyle: 'medium'
		})
	)
	const dateTimeFormatter = $derived(
		new Intl.DateTimeFormat(numberLocale, {
			dateStyle: 'medium',
			timeStyle: 'short'
		})
	)

	onMount(() => {
		numberLocale = window.navigator.language
		loadStoredDraft()
		draftReady = true
	})

	$effect(() => {
		if (!draftReady) {
			return
		}

		const draft = getDraft()

		if (isEmptyDraft(draft)) {
			localStorage.removeItem(draftStorageKey)
			return
		}

		localStorage.setItem(draftStorageKey, JSON.stringify(draft))
	})

	function createSpendingRow(values: Partial<Omit<SpendingRow, 'id'>> = {}): SpendingRow {
		return {
			id: nextSpendingRowId++,
			amount: values.amount ?? '',
			category: values.category ?? '',
			description: values.description ?? '',
			occurredOn: values.occurredOn ?? '',
			detailsOpen: values.detailsOpen ?? false
		}
	}

	function clearFormMessage() {
		formMessage = ''
	}

	function getDraft(): SpendingDraft {
		return {
			bucketId,
			spendings: spendings.map(({ amount, category, description, occurredOn, detailsOpen }) => ({
				amount,
				category,
				description,
				occurredOn,
				detailsOpen
			}))
		}
	}

	function isEmptyDraft(draft: SpendingDraft) {
		return (
			draft.bucketId === '' &&
			draft.spendings.length === 1 &&
			draft.spendings[0]?.amount === '' &&
			draft.spendings[0]?.category === '' &&
			draft.spendings[0]?.description === '' &&
			draft.spendings[0]?.occurredOn === '' &&
			!draft.spendings[0]?.detailsOpen
		)
	}

	function isStoredDraft(value: unknown): value is SpendingDraft {
		if (!value || typeof value !== 'object') {
			return false
		}

		const draft = value as Partial<SpendingDraft>

		return (
			typeof draft.bucketId === 'string' &&
			Array.isArray(draft.spendings) &&
			draft.spendings.every(
				(spending) =>
					spending &&
					typeof spending === 'object' &&
					typeof spending.amount === 'string' &&
					typeof spending.category === 'string' &&
					typeof spending.description === 'string' &&
					typeof spending.occurredOn === 'string' &&
					typeof spending.detailsOpen === 'boolean'
			)
		)
	}

	function loadStoredDraft() {
		const rawDraft = localStorage.getItem(draftStorageKey)

		if (!rawDraft) {
			return
		}

		try {
			const draft = JSON.parse(rawDraft) as unknown

			if (!isStoredDraft(draft)) {
				return
			}

			bucketId = draft.bucketId
			spendings = draft.spendings.length
				? draft.spendings.map((spending) => createSpendingRow(spending))
				: [createSpendingRow()]
		} catch {
			localStorage.removeItem(draftStorageKey)
		}
	}

	function resetSpendingForm() {
		bucketId = ''
		spendings = [createSpendingRow()]
	}

	function clearSpendingForm() {
		resetSpendingForm()
		clearFormMessage()
		localStorage.removeItem(draftStorageKey)
	}

	function addSpendingRow() {
		spendings = [...spendings, createSpendingRow()]
	}

	function removeSpendingRow(id: number) {
		if (spendings.length === 1) {
			return
		}

		spendings = spendings.filter((spending) => spending.id !== id)
	}

	function buildBucketGroupPath(group: BucketGroup, groupsById: Map<number, BucketGroup>) {
		const names = [group.name]
		const seenGroupIds = new Set([group.id])
		let parentGroupId = group.parentGroupId

		while (parentGroupId !== null) {
			const parent = groupsById.get(parentGroupId)

			if (!parent || seenGroupIds.has(parent.id)) {
				break
			}

			names.unshift(parent.name)
			seenGroupIds.add(parent.id)
			parentGroupId = parent.parentGroupId
		}

		return names.join(' / ')
	}

	function buildBucketOptionGroups(groups: BucketGroup[], buckets: Bucket[]): BucketOptionGroup[] {
		const groupsById = new Map(groups.map((group) => [group.id, group]))
		const bucketsByGroupId = new Map<number | null, Bucket[]>()

		for (const bucket of buckets) {
			const groupId = bucket.groupId ?? null
			const groupBuckets = bucketsByGroupId.get(groupId) ?? []
			groupBuckets.push(bucket)
			bucketsByGroupId.set(groupId, groupBuckets)
		}

		const optionGroups: BucketOptionGroup[] = groups
			.map((group) => ({
				id: group.id,
				label: buildBucketGroupPath(group, groupsById),
				buckets: bucketsByGroupId.get(group.id) ?? []
			}))
			.filter((group) => group.buckets.length > 0)
			.sort((a, b) => a.label.localeCompare(b.label))

		const ungroupedBuckets = bucketsByGroupId.get(null) ?? []

		if (ungroupedBuckets.length > 0) {
			optionGroups.push({
				id: null,
				label: 'No group',
				buckets: ungroupedBuckets
			})
		}

		return optionGroups
	}

	function buildCategoryOptions(
		categories: PageData['categories'],
		spendingRows: SpendingRow[]
	) {
		const categoryNames = new Map<string, string>()

		for (const category of categories) {
			const name = category.name.trim()

			if (name) {
				categoryNames.set(name.toLowerCase(), name)
			}
		}

		for (const spending of spendingRows) {
			const name = spending.category.trim()

			if (name && !categoryNames.has(name.toLowerCase())) {
				categoryNames.set(name.toLowerCase(), name)
			}
		}

		return [...categoryNames.values()].sort((a, b) => a.localeCompare(b))
	}

	function formatAssetLabel(currency: Pick<BucketCurrency, 'assetCode' | 'assetNetwork'>) {
		return currency.assetNetwork
			? `${currency.assetCode} ${currency.assetNetwork}`
			: currency.assetCode
	}

	function formatCurrencyOption(currency: BucketCurrency) {
		return `${formatAssetLabel(currency)} · ${formatExactAmount(currency.amount)}`
	}

	function formatAmount(amount: string) {
		return formatExactAmount(amount)
	}

	function formatDateTime(dateTime: string) {
		return dateTimeFormatter.format(new Date(dateTime.replace(' ', 'T')))
	}

	function formatSpendingAsset(spending: PageData['spendings'][number]) {
		if (!spending.assetCode) {
			return ''
		}

		return spending.assetNetwork ? `${spending.assetCode} ${spending.assetNetwork}` : spending.assetCode
	}
</script>

{#snippet bucketOptions()}
	{#each bucketOptionGroups as group}
		<optgroup label={group.label}>
			{#each group.buckets as bucket}
				<option value={String(bucket.id)}>
					{bucket.name}
				</option>
			{/each}
		</optgroup>
	{/each}
{/snippet}

<svelte:head>
	<title>Spending · Budget</title>
	<meta name="description" content="Add budget spendings" />
</svelte:head>

<main class="min-h-screen bg-zinc-950 text-zinc-100">
	<section class="mx-auto grid w-full max-w-5xl gap-6 px-5 py-8 md:px-8">
		<header class="flex flex-wrap items-center justify-between gap-3">
			<div>
				<p class="text-sm font-medium text-emerald-300">Budget</p>
				<h1 class="mt-1 text-3xl font-semibold tracking-normal text-white">Spending</h1>
			</div>

			<nav class="flex flex-wrap items-center gap-2">
				<a
					href="/"
					class="rounded-md border border-zinc-700 px-2.5 py-1.5 text-sm font-semibold text-zinc-100 transition hover:border-emerald-400 hover:text-emerald-200 focus:outline-none focus:ring-4 focus:ring-emerald-400/30"
				>
					Buckets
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

				<a
					href="/settings"
					class="rounded-md border border-zinc-700 px-2.5 py-1.5 text-sm font-semibold text-zinc-100 transition hover:border-emerald-400 hover:text-emerald-200 focus:outline-none focus:ring-4 focus:ring-emerald-400/30"
				>
					Settings
				</a>
			</nav>
		</header>

		<form
			{...createSpendings.enhance(async (spendingForm) => {
				clearFormMessage()

				if ((await spendingForm.submit()) && spendingForm.result?.success) {
					spendingForm.element.reset()
					resetSpendingForm()
					localStorage.removeItem(draftStorageKey)
					formMessage =
						spendingForm.result.count === 1
							? 'Spending saved.'
							: `${spendingForm.result.count} spendings saved.`
				}
			})}
			oninput={clearFormMessage}
			class="rounded-lg border border-zinc-800 bg-zinc-900/80 p-5 shadow-xl shadow-black/20"
		>
			{#if createSpendings.fields.allIssues()?.[0]}
				<p
					class="rounded-md border border-red-500/40 bg-red-950/50 px-3 py-2 text-sm text-red-100"
				>
					{createSpendings.fields.allIssues()?.[0]?.message}
				</p>
			{:else if formMessage}
				<p
					class="rounded-md border border-emerald-500/40 bg-emerald-950/50 px-3 py-2 text-sm text-emerald-100"
				>
					{formMessage}
				</p>
			{/if}

			{#if buckets.length === 0}
				<p class="mt-4 rounded-md border border-zinc-800 bg-zinc-950 px-3 py-3 text-sm text-zinc-400">
					Add a bucket before recording spending.
				</p>
			{/if}

			<label class="mt-4 grid gap-2 text-sm font-medium text-zinc-200">
				Bucket
				<select
					name="bucketId"
					required
					bind:value={bucketId}
					class="w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
				>
					<option value="">Choose bucket</option>
					{@render bucketOptions()}
				</select>
			</label>

			{#if selectedBucket?.currency}
				<p class="mt-3 rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-300">
					{formatCurrencyOption(selectedBucket.currency)}
				</p>
			{:else if selectedBucket}
				<p
					class="mt-3 rounded-md border border-amber-500/30 bg-amber-950/30 px-3 py-2 text-sm text-amber-100"
				>
					This bucket has no currency to spend.
				</p>
			{/if}

			<datalist id="tx-category-options">
				{#each categoryOptions as category}
					<option value={category}></option>
				{/each}
			</datalist>

			<div class="mt-5 grid gap-4">
				{#each spendings as spending, index (spending.id)}
					<section class="rounded-lg border border-zinc-800 bg-zinc-950/50 p-4">
						<div class="flex items-start justify-between gap-3">
							<p class="text-xs font-semibold uppercase tracking-wide text-zinc-500">
								Spending {index + 1}
							</p>

							{#if spendings.length > 1}
								<button
									type="button"
									onclick={() => removeSpendingRow(spending.id)}
									class="rounded-md border border-red-800/70 px-2.5 py-1 text-xs font-semibold text-red-200 transition hover:border-red-400 hover:text-red-100 focus:outline-none focus:ring-4 focus:ring-red-400/20"
								>
									Remove
								</button>
							{/if}
						</div>

						<div class="mt-3 grid gap-4 md:grid-cols-[12rem_minmax(0,1fr)]">
							<label class="grid gap-2 text-sm font-medium text-zinc-200">
								Amount
								<input
									name="amount[]"
									type="text"
									inputmode="decimal"
									required
									bind:value={spending.amount}
									class="w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
									placeholder="25.50"
								/>
							</label>

							<label class="grid gap-2 text-sm font-medium text-zinc-200">
								Category (optional)
								<input
									name="category[]"
									list="tx-category-options"
									bind:value={spending.category}
									class="w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
									placeholder="Groceries"
								/>
							</label>
						</div>

						<details class="mt-4 group" bind:open={spending.detailsOpen}>
							<summary
								class="cursor-pointer list-none text-sm font-semibold text-emerald-200 transition hover:text-emerald-100 focus:outline-none focus:ring-4 focus:ring-emerald-400/20 [&::-webkit-details-marker]:hidden"
							>
								<span class="inline-flex items-center gap-2">
									<span class="grid h-6 w-6 place-items-center rounded-md border border-zinc-700 text-xs text-zinc-400 transition group-open:rotate-90">
										&gt;
									</span>
									Optional details
								</span>
							</summary>

							<div class="mt-3 grid gap-4 md:grid-cols-[minmax(0,1fr)_12rem]">
								<label class="grid gap-2 text-sm font-medium text-zinc-200">
									Description
									<textarea
										name="description[]"
										bind:value={spending.description}
										class="min-h-24 w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
										placeholder="Optional note"
									></textarea>
								</label>

								<label class="grid gap-2 text-sm font-medium text-zinc-200">
									Date
									<input
										name="occurredOn[]"
										type="date"
										bind:value={spending.occurredOn}
										class="w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
									/>
								</label>
							</div>
						</details>
					</section>
				{/each}
			</div>

			<div class="mt-5 flex flex-wrap gap-3">
				<button
					type="button"
					onclick={addSpendingRow}
					class="rounded-md border border-zinc-700 px-4 py-2.5 text-sm font-semibold text-zinc-100 transition hover:border-emerald-400 hover:text-emerald-200 focus:outline-none focus:ring-4 focus:ring-emerald-400/30"
				>
					Add spending
				</button>

				<button
					type="button"
					onclick={clearSpendingForm}
					class="rounded-md border border-zinc-700 px-4 py-2.5 text-sm font-semibold text-zinc-100 transition hover:border-zinc-500 hover:text-white focus:outline-none focus:ring-4 focus:ring-emerald-400/20"
				>
					Clear
				</button>

				<button
					type="submit"
					aria-label={createSpendings.pending ? 'Saving spending' : 'Add spending'}
					disabled={buckets.length === 0 || !selectedBucket?.currency || !!createSpendings.pending}
					class="ml-auto rounded-md border border-emerald-700 px-5 py-2.5 text-sm font-semibold text-zinc-100 transition hover:border-emerald-400 hover:text-emerald-200 focus:outline-none focus:ring-4 focus:ring-emerald-400/30 disabled:cursor-not-allowed disabled:opacity-70"
				>
					{createSpendings.pending ? 'Saving' : 'Add spending'}
				</button>
			</div>
		</form>

		{#if selectedBucket}
			<section class="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900">
				<div class="flex items-center justify-between gap-3 border-b border-zinc-800 px-4 py-3">
					<div>
						<h2 class="text-base font-semibold text-white">Previous spendings</h2>
						<p class="mt-1 text-sm text-zinc-500">{selectedBucket.name}</p>
					</div>
					<span class="text-sm text-zinc-400">{selectedBucketSpendings.length}</span>
				</div>

				{#if selectedBucketSpendings.length === 0}
					<p class="px-4 py-8 text-sm text-zinc-400">No spendings for this bucket yet.</p>
				{:else}
					<ul class="divide-y divide-zinc-800">
						{#each selectedBucketSpendings as spending (spending.id)}
							<li class="grid gap-3 px-4 py-4 lg:grid-cols-[9rem_minmax(0,1fr)_auto] lg:items-center">
								<div>
									{#if spending.occurredOn}
										<p class="text-sm font-semibold text-white">
											{dateFormatter.format(new Date(`${spending.occurredOn}T00:00:00`))}
										</p>
									{/if}
									<p class="text-xs text-zinc-500">Created {formatDateTime(spending.createdAt)}</p>
								</div>

								<div class="min-w-0">
									{#if spending.categoryName}
										<p class="truncate text-sm font-medium text-zinc-100">
											{spending.categoryName}
										</p>
									{/if}
									{#if spending.description}
										<p class="mt-1 whitespace-pre-wrap text-sm text-zinc-400">{spending.description}</p>
									{/if}
								</div>

								<p class="text-sm font-semibold text-zinc-100 lg:text-right">
									{formatAmount(spending.amount)}
									{formatSpendingAsset(spending)}
								</p>
							</li>
						{/each}
					</ul>
				{/if}
			</section>
		{/if}
	</section>
</main>
