<script lang="ts">
	import { formatAmount as formatExactAmount } from '$lib/amount'
	import { onMount } from 'svelte'
	import { createIncome } from './incomes.remote'

	import type { PageData } from './$types'

	type Bucket = PageData['buckets'][number]
	type BucketCurrency = NonNullable<Bucket['currency']>
	type BucketGroup = PageData['bucketGroups'][number]

	type BucketOptionGroup = {
		id: number | null
		label: string
		buckets: Bucket[]
	}

	let { data }: { data?: PageData } = $props()
	let numberLocale = $state('en-US')
	let bucketId = $state('')
	let amount = $state('')
	let description = $state('')
	let occurredOn = $state(today())
	let formMessage = $state('')

	const buckets = $derived(Array.isArray(data?.buckets) ? data.buckets : [])
	const bucketGroups = $derived(Array.isArray(data?.bucketGroups) ? data.bucketGroups : [])
	const incomes = $derived(Array.isArray(data?.incomes) ? data.incomes : [])
	const selectedBucket = $derived(buckets.find((bucket) => String(bucket.id) === bucketId))
	const selectedBucketIncomes = $derived(
		incomes.filter((income) => String(income.bucketId) === bucketId)
	)
	const bucketOptionGroups = $derived(buildBucketOptionGroups(bucketGroups, buckets))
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
	})

	function today() {
		return new Date().toISOString().slice(0, 10)
	}

	function clearFormMessage() {
		formMessage = ''
	}

	function resetIncomeForm(activeBucketId = '') {
		bucketId = activeBucketId
		amount = ''
		description = ''
		occurredOn = today()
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

	function formatAssetLabel(currency: Pick<BucketCurrency, 'assetCode' | 'assetNetwork'>) {
		return currency.assetNetwork
			? `${currency.assetCode} ${currency.assetNetwork}`
			: currency.assetCode
	}

	function formatCurrencyOption(currency: BucketCurrency) {
		return `${formatAssetLabel(currency)} · ${formatExactAmount(currency.amount)}`
	}

	function formatAmount(value: string) {
		return formatExactAmount(value)
	}

	function formatDate(date: string | null) {
		return date ? dateFormatter.format(new Date(`${date}T00:00:00`)) : ''
	}

	function formatDateTime(dateTime: string) {
		return dateTimeFormatter.format(new Date(dateTime.replace(' ', 'T')))
	}

	function formatIncomeAsset(income: PageData['incomes'][number]) {
		if (!income.assetCode) {
			return ''
		}

		return income.assetNetwork ? `${income.assetCode} ${income.assetNetwork}` : income.assetCode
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
	<title>Incomes · Budget</title>
	<meta name="description" content="Add budget incomes" />
</svelte:head>

<main class="min-h-screen bg-zinc-950 text-zinc-100">
	<section class="mx-auto grid w-full max-w-5xl gap-6 px-5 py-8 md:px-8">
		<header class="flex flex-wrap items-center justify-between gap-3">
			<div>
				<p class="text-sm font-medium text-emerald-300">Budget</p>
				<h1 class="mt-1 text-3xl font-semibold tracking-normal text-white">Incomes</h1>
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
			{...createIncome.enhance(async (incomeForm) => {
				clearFormMessage()
				const activeBucketId = bucketId

				if ((await incomeForm.submit()) && incomeForm.result?.success) {
					incomeForm.element.reset()
					resetIncomeForm(activeBucketId)
					formMessage = 'Income saved.'
				}
			})}
			oninput={clearFormMessage}
			class="rounded-lg border border-zinc-800 bg-zinc-900/80 p-5 shadow-xl shadow-black/20"
		>
			{#if createIncome.fields.allIssues()?.[0]}
				<p
					class="rounded-md border border-red-500/40 bg-red-950/50 px-3 py-2 text-sm text-red-100"
				>
					{createIncome.fields.allIssues()?.[0]?.message}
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
					Add a bucket before recording income.
				</p>
			{/if}

			<div class="mt-4 grid gap-4 md:grid-cols-[minmax(0,1fr)_12rem_12rem]">
				<label class="grid gap-2 text-sm font-medium text-zinc-200">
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

				<label class="grid gap-2 text-sm font-medium text-zinc-200">
					Date
					<input
						name="occurredOn"
						type="date"
						required
						bind:value={occurredOn}
						class="w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
					/>
				</label>

				<label class="grid gap-2 text-sm font-medium text-zinc-200">
					Sum
						<input
							name="amount"
							type="text"
							inputmode="decimal"
							required
							bind:value={amount}
						class="w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
						placeholder="1000"
					/>
				</label>
			</div>

			{#if selectedBucket?.currency}
				<p class="mt-3 rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-300">
					{formatCurrencyOption(selectedBucket.currency)}
				</p>
			{:else if selectedBucket}
				<p
					class="mt-3 rounded-md border border-amber-500/30 bg-amber-950/30 px-3 py-2 text-sm text-amber-100"
				>
					This bucket has no currency to receive income.
				</p>
			{/if}

			<label class="mt-4 grid gap-2 text-sm font-medium text-zinc-200">
				Description (optional)
				<textarea
					name="description"
					bind:value={description}
					class="min-h-24 w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
					placeholder="Salary, refund, gift"
				></textarea>
			</label>

			<button
				type="submit"
				aria-label={createIncome.pending ? 'Saving income' : 'Add income'}
				disabled={buckets.length === 0 || !selectedBucket?.currency || !!createIncome.pending}
				class="mt-5 w-full rounded-md border border-emerald-700 px-4 py-2.5 text-sm font-semibold text-zinc-100 transition hover:border-emerald-400 hover:text-emerald-200 focus:outline-none focus:ring-4 focus:ring-emerald-400/30 disabled:cursor-not-allowed disabled:opacity-70"
			>
				{createIncome.pending ? 'Saving' : 'Add income'}
			</button>
		</form>

		{#if selectedBucket}
			<section class="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900">
				<div class="flex items-center justify-between gap-3 border-b border-zinc-800 px-4 py-3">
					<div>
						<h2 class="text-base font-semibold text-white">Previous incomes</h2>
						<p class="mt-1 text-sm text-zinc-500">{selectedBucket.name}</p>
					</div>
					<span class="text-sm text-zinc-400">{selectedBucketIncomes.length}</span>
				</div>

				{#if selectedBucketIncomes.length === 0}
					<p class="px-4 py-8 text-sm text-zinc-400">No incomes for this bucket yet.</p>
				{:else}
					<ul class="divide-y divide-zinc-800">
						{#each selectedBucketIncomes as income (income.id)}
							<li class="grid gap-3 px-4 py-4 lg:grid-cols-[9rem_minmax(0,1fr)_auto] lg:items-center">
								<div>
									{#if income.occurredOn}
										<p class="text-sm font-semibold text-white">{formatDate(income.occurredOn)}</p>
									{/if}
									<p class="text-xs text-zinc-500">Created {formatDateTime(income.createdAt)}</p>
								</div>

								<div class="min-w-0">
									{#if income.description}
										<p class="whitespace-pre-wrap text-sm text-zinc-400">{income.description}</p>
									{/if}
								</div>

								<p class="text-sm font-semibold text-emerald-100 lg:text-right">
									{formatAmount(income.amount)}
									{formatIncomeAsset(income)}
								</p>
							</li>
						{/each}
					</ul>
				{/if}
			</section>
		{/if}
	</section>
</main>
