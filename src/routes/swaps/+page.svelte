<script lang="ts">
	import { formatAmount as formatExactAmount, toAmount as parseExactAmount } from '$lib/amount'
	import AppNavigation from '$lib/AppNavigation.svelte'
	import { Equal, Minus, Plus } from 'lucide-svelte'
	import { onMount } from 'svelte'
	import { createSwap } from './swaps.remote'

	import type { PageData } from './$types'

	let { data }: { data?: PageData } = $props()
	let numberLocale = $state('en-US')
	let formMessage = $state('')
	const buckets = $derived(Array.isArray(data?.buckets) ? data.buckets : [])
	const bucketGroups = $derived(Array.isArray(data?.bucketGroups) ? data.bucketGroups : [])
	const swaps = $derived(Array.isArray(data?.swaps) ? data.swaps : [])

	type Bucket = PageData['buckets'][number]
	type BucketCurrency = NonNullable<Bucket['currency']>
	type BucketGroup = PageData['bucketGroups'][number]

	type BucketOptionGroup = {
		id: number | null
		label: string
		buckets: Bucket[]
	}

	function today() {
		return new Date().toISOString().slice(0, 10)
	}

	function getInitialFromBucketId() {
		return String(buckets[0]?.id ?? '')
	}

	function getInitialToBucketId(fromBucketId: string) {
		return String(buckets.find((bucket) => String(bucket.id) !== fromBucketId)?.id ?? '')
	}

	function getBucket(bucketId: string) {
		return buckets.find((bucket) => String(bucket.id) === bucketId)
	}

	const initialFromBucketId = getInitialFromBucketId()
	const initialToBucketId = getInitialToBucketId(initialFromBucketId)

	let fromBucketId = $state(initialFromBucketId)
	let toBucketId = $state(initialToBucketId)
	let fromAmount = $state('')
	let toAmount = $state('')
	let fromResultingAmount = $state('')
	let toResultingAmount = $state('')
	let occurredOn = $state(today())
	let previousFromBalanceKey = ''
	let previousToBalanceKey = ''

	const fromBucket = $derived(getBucket(fromBucketId))
	const toBucket = $derived(getBucket(toBucketId))
	const bucketOptionGroups = $derived(buildBucketOptionGroups(bucketGroups, buckets))
	const toResultingAmountIsLessThanCurrent = $derived(
		isResultingAmountLessThanCurrent(getBucketCurrentAmount(toBucket), toResultingAmount)
	)
	const dateFormatter = $derived(
		new Intl.DateTimeFormat(numberLocale, {
			dateStyle: 'medium'
		})
	)

	onMount(() => {
		numberLocale = window.navigator.language
	})

	$effect(() => {
		const balanceKey = getBucketBalanceKey(fromBucketId, fromBucket)

		if (balanceKey === previousFromBalanceKey) {
			return
		}

		previousFromBalanceKey = balanceKey
		fromResultingAmount = calculateResultingAmount(getBucketCurrentAmount(fromBucket), fromAmount, 'from')
	})

	$effect(() => {
		const balanceKey = getBucketBalanceKey(toBucketId, toBucket)

		if (balanceKey === previousToBalanceKey) {
			return
		}

		previousToBalanceKey = balanceKey
		toResultingAmount = calculateResultingAmount(getBucketCurrentAmount(toBucket), toAmount, 'to')
	})

	function clearFormMessage() {
		formMessage = ''
	}

	function getSelectValue(event: Event) {
		return (event.currentTarget as HTMLSelectElement).value
	}

	function getInputValue(event: Event) {
		return (event.currentTarget as HTMLInputElement).value
	}

	function handleFromBucketChange(event: Event) {
		fromBucketId = getSelectValue(event)

		if (fromBucketId === toBucketId) {
			toBucketId = getInitialToBucketId(fromBucketId)
		}
	}

	function handleToBucketChange(event: Event) {
		toBucketId = getSelectValue(event)
	}

	function handleFromAmountInput(event: Event) {
		fromAmount = getInputValue(event)
		fromResultingAmount = calculateResultingAmount(getBucketCurrentAmount(fromBucket), fromAmount, 'from')
	}

	function handleFromResultingAmountInput(event: Event) {
		fromResultingAmount = getInputValue(event)
		fromAmount = calculateSwapAmount(getBucketCurrentAmount(fromBucket), fromResultingAmount, 'from')
	}

	function handleToAmountInput(event: Event) {
		toAmount = getInputValue(event)
		toResultingAmount = calculateResultingAmount(getBucketCurrentAmount(toBucket), toAmount, 'to')
	}

	function handleToResultingAmountInput(event: Event) {
		toResultingAmount = getInputValue(event)
		toAmount = calculateSwapAmount(getBucketCurrentAmount(toBucket), toResultingAmount, 'to')
	}

	function resetSwapForm() {
		fromBucketId = getInitialFromBucketId()
		toBucketId = getInitialToBucketId(fromBucketId)
		fromAmount = ''
		toAmount = ''
		fromResultingAmount = calculateResultingAmount(
			getBucketCurrentAmount(getBucket(fromBucketId)),
			fromAmount,
			'from'
		)
		toResultingAmount = calculateResultingAmount(
			getBucketCurrentAmount(getBucket(toBucketId)),
			toAmount,
			'to'
		)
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

	function getBucketCurrentAmount(bucket: Bucket | undefined) {
		return bucket?.currency?.amount ?? ''
	}

	function getBucketBalanceKey(bucketId: string, bucket: Bucket | undefined) {
		return [bucketId, bucket?.currency?.assetId ?? '', bucket?.currency?.amount ?? ''].join(':')
	}

	function parseAmount(value: string) {
		const trimmedValue = value.trim()

		if (!trimmedValue) {
			return null
		}

		const amount = parseExactAmount(trimmedValue)

		return amount.isFinite() ? amount : null
	}

	function calculateResultingAmount(
		currentValue: string,
		amountValue: string,
		direction: 'from' | 'to'
	) {
		const currentAmount = parseAmount(currentValue)

		if (!currentAmount) {
			return ''
		}

		const swapAmount = parseAmount(amountValue)

		if (!swapAmount) {
			return currentAmount.toFixed()
		}

		return direction === 'from'
			? currentAmount.minus(swapAmount).toFixed()
			: currentAmount.plus(swapAmount).toFixed()
	}

	function calculateSwapAmount(
		currentValue: string,
		resultingValue: string,
		direction: 'from' | 'to'
	) {
		const currentAmount = parseAmount(currentValue)
		const resultingAmount = parseAmount(resultingValue)

		if (!currentAmount || !resultingAmount) {
			return ''
		}

		return direction === 'from'
			? currentAmount.minus(resultingAmount).toFixed()
			: resultingAmount.minus(currentAmount).toFixed()
	}

	function isResultingAmountLessThanCurrent(currentValue: string, resultingValue: string) {
		const currentAmount = parseAmount(currentValue)
		const resultingAmount = parseAmount(resultingValue)

		return Boolean(currentAmount && resultingAmount && resultingAmount.isLessThan(currentAmount))
	}

	function formatBucketOption(bucket: Bucket) {
		const parts = []

		if (bucket.owner) {
			parts.push(bucket.owner.name)
		}

		parts.push(bucket.name ?? '')

		if (bucket.currency) {
			parts.push(`${formatExactAmount(bucket.currency.amount)} ${formatAssetLabel(bucket.currency)}`)
		}

		return parts.filter(Boolean).join(' | ')
	}

	function formatAmount(amount: string) {
		return formatExactAmount(amount)
	}

	function formatDate(date: string) {
		return dateFormatter.format(new Date(`${date}T00:00:00`))
	}
</script>

{#snippet bucketOptions(disabledBucketId = '')}
	{#each bucketOptionGroups as group}
		<optgroup label={group.label}>
			{#each group.buckets as bucket}
				<option value={String(bucket.id)} disabled={String(bucket.id) === disabledBucketId}>
					{formatBucketOption(bucket)}
				</option>
			{/each}
		</optgroup>
	{/each}
{/snippet}

<svelte:head>
	<title>Swaps · Budget</title>
	<meta name="description" content="Budget bucket swaps" />
</svelte:head>

<main class="min-h-screen bg-zinc-950 text-zinc-100">
	<section class="mx-auto grid w-full max-w-5xl gap-6 px-5 py-8 md:px-8">
		<header class="flex flex-wrap items-center justify-between gap-3">
			<div>
				<p class="text-sm font-medium text-emerald-300">Budget</p>
				<h1 class="mt-1 text-3xl font-semibold tracking-normal text-white">Swaps</h1>
			</div>

			<AppNavigation />
		</header>

		<form
			{...createSwap.enhance(async (swapForm) => {
				clearFormMessage()

				if ((await swapForm.submit()) && swapForm.result?.success) {
					swapForm.element.reset()
					resetSwapForm()
					formMessage = 'Swap saved.'
				}
			})}
			oninput={clearFormMessage}
			class="rounded-lg border border-zinc-800 bg-zinc-900/80 p-5 shadow-xl shadow-black/20"
		>
			{#if createSwap.fields.allIssues()?.[0]}
				<p
					class="mt-4 rounded-md border border-red-500/40 bg-red-950/50 px-3 py-2 text-sm text-red-100"
				>
					{createSwap.fields.allIssues()?.[0]?.message}
				</p>
			{:else if formMessage}
				<p
					class="mt-4 rounded-md border border-emerald-500/40 bg-emerald-950/50 px-3 py-2 text-sm text-emerald-100"
				>
					{formMessage}
				</p>
			{/if}

			{#if buckets.length < 2}
				<p
					class="mt-4 rounded-md border border-zinc-800 bg-zinc-950 px-3 py-3 text-sm text-zinc-400"
				>
					Add at least two buckets before recording a swap.
				</p>
			{/if}

			<div class="mt-5 grid gap-4 lg:grid-cols-2">
				<section class="rounded-lg border border-zinc-800 bg-zinc-950/50 p-4">
					<p class="text-xs font-semibold uppercase tracking-wide text-zinc-500">From</p>

					<select
						name="fromBucketId"
						required
						value={fromBucketId}
						onchange={handleFromBucketChange}
						class="w-full mt-3 min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
					>
						<option value="">Choose bucket</option>
						{@render bucketOptions()}
					</select>

					<input type="hidden" name="fromAssetId" value={fromBucket?.currency?.assetId ?? ''} />
					{#if fromBucket?.currency}
						<p
							class="mt-3 rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-300"
						>
							{formatCurrencyOption(fromBucket.currency)}
						</p>
					{:else if fromBucket}
						<p
							class="mt-3 rounded-md border border-amber-500/30 bg-amber-950/30 px-3 py-2 text-sm text-amber-100"
						>
							This bucket has no currency to send.
						</p>
					{/if}

					<div class="mt-3 grid grid-cols-[2.25rem_minmax(0,1fr)_2.25rem_minmax(0,1fr)] items-center gap-2">
						<span
							class="flex h-9 w-9 items-center justify-center rounded-md border border-zinc-700 bg-zinc-950 text-zinc-400 shadow-[inset_0_1px_0_rgba(255,255,255,0.78)]"
						>
							<Minus class="h-4 w-4" aria-hidden="true" />
						</span>
						<input
							name="fromAmount"
							type="text"
							inputmode="decimal"
							required
							aria-label="Amount sent"
							value={fromAmount}
							oninput={handleFromAmountInput}
							class="w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
						/>

						<span
							class="flex h-9 w-9 items-center justify-center rounded-md border border-zinc-700 bg-zinc-950 text-zinc-400 shadow-[inset_0_1px_0_rgba(255,255,255,0.78)]"
						>
							<Equal class="h-4 w-4" aria-hidden="true" />
						</span>
						<input
							type="text"
							inputmode="decimal"
							aria-label="From balance after swap"
							value={fromResultingAmount}
							oninput={handleFromResultingAmountInput}
							class="w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
						/>
					</div>
				</section>

				<section class="rounded-lg border border-zinc-800 bg-zinc-950/50 p-4">
					<p class="text-xs font-semibold uppercase tracking-wide text-zinc-500">To</p>

					<select
						name="toBucketId"
						required
						value={toBucketId}
						onchange={handleToBucketChange}
						class="w-full mt-3 min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
					>
						<option value="">Choose bucket</option>
						{@render bucketOptions(fromBucketId)}
					</select>

					{#if toBucket?.currency}
						<p
							class="mt-3 rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-300"
						>
							{formatCurrencyOption(toBucket.currency)}
						</p>
					{:else if toBucket}
						<p
							class="mt-3 rounded-md border border-amber-500/30 bg-amber-950/30 px-3 py-2 text-sm text-amber-100"
						>
							This bucket has no currency to receive.
						</p>
					{/if}

					<div class="mt-3 grid gap-2">
						<div class="grid grid-cols-[2.25rem_minmax(0,1fr)_2.25rem_minmax(0,1fr)] items-center gap-2">
							<span
								class={toResultingAmountIsLessThanCurrent
									? 'flex h-9 w-9 items-center justify-center rounded-md border border-red-900 bg-red-950/20 text-zinc-400 shadow-[inset_0_1px_0_rgba(255,255,255,0.78)]'
									: 'flex h-9 w-9 items-center justify-center rounded-md border border-zinc-700 bg-zinc-950 text-zinc-400 shadow-[inset_0_1px_0_rgba(255,255,255,0.78)]'}
							>
								<Plus class="h-4 w-4" aria-hidden="true" />
							</span>
							<input
								name="toAmount"
								type="text"
								inputmode="decimal"
								required
								aria-label="Amount received"
								value={toAmount}
								oninput={handleToAmountInput}
								aria-invalid={toResultingAmountIsLessThanCurrent}
								class={toResultingAmountIsLessThanCurrent
									? 'w-full min-w-0 rounded-md border border-red-900 bg-red-950/20 px-3 py-2 text-white outline-none ring-red-950/60 transition focus:border-red-800 focus:ring-4'
									: 'w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4'}
							/>

							<span
								class={toResultingAmountIsLessThanCurrent
									? 'flex h-9 w-9 items-center justify-center rounded-md border border-red-900 bg-red-950/20 text-zinc-400 shadow-[inset_0_1px_0_rgba(255,255,255,0.78)]'
									: 'flex h-9 w-9 items-center justify-center rounded-md border border-zinc-700 bg-zinc-950 text-zinc-400 shadow-[inset_0_1px_0_rgba(255,255,255,0.78)]'}
							>
								<Equal class="h-4 w-4" aria-hidden="true" />
							</span>
							<input
								type="text"
								inputmode="decimal"
								aria-label="To balance after swap"
								value={toResultingAmount}
								oninput={handleToResultingAmountInput}
								aria-invalid={toResultingAmountIsLessThanCurrent}
								class={toResultingAmountIsLessThanCurrent
									? 'w-full min-w-0 rounded-md border border-red-900 bg-red-950/20 px-3 py-2 text-white outline-none ring-red-950/60 transition focus:border-red-800 focus:ring-4'
									: 'w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4'}
							/>
						</div>
					</div>
				</section>
			</div>

			<div class="mt-4 grid gap-4 md:grid-cols-[minmax(0,1fr)_12rem]">
				<label class="grid gap-2 text-sm font-medium text-zinc-200">
					Description
					<input
						name="description"
						class="w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
					/>
				</label>

				<label class="grid gap-2 text-sm font-medium text-zinc-200">
					Swap date
					<input
						name="occurredOn"
						type="date"
						required
						bind:value={occurredOn}
						class="w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
					/>
				</label>
			</div>

			<button
				type="submit"
				aria-label={createSwap.pending ? 'Saving swap' : 'Add swap'}
				disabled={buckets.length < 2 || !!createSwap.pending}
				class="mt-5 w-full rounded-md border border-emerald-700 px-4 py-2.5 text-sm font-semibold text-zinc-100 transition hover:border-emerald-400 hover:text-emerald-200 focus:outline-none focus:ring-4 focus:ring-emerald-400/30 disabled:cursor-not-allowed disabled:opacity-70"
			>
				{createSwap.pending ? 'Saving' : 'Add swap'}
			</button>
		</form>

		<section class="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900">
			<div class="flex items-center justify-between gap-3 border-b border-zinc-800 px-4 py-3">
				<h2 class="text-base font-semibold text-white">Previous swaps</h2>
				<span class="text-sm text-zinc-400">{swaps.length}</span>
			</div>

			{#if swaps.length === 0}
				<p class="px-4 py-8 text-sm text-zinc-400">No swaps yet.</p>
			{:else}
				<ul class="divide-y divide-zinc-800">
					{#each swaps as swap}
						<li class="grid gap-3 px-4 py-4 lg:grid-cols-[8rem_minmax(0,1fr)_auto] lg:items-center">
							<div>
								<p class="text-sm font-semibold text-white">{formatDate(swap.occurredOn)}</p>
								<p class="text-xs text-zinc-500">{swap.description}</p>
							</div>

							<div class="grid gap-2 sm:grid-cols-2">
								<div class="rounded-md border border-zinc-800 bg-zinc-950/70 px-3 py-2">
									<p class="truncate text-xs font-semibold uppercase tracking-wide text-zinc-500">
										From
									</p>
									<p class="mt-1 truncate text-sm font-medium text-zinc-100">
										{swap.fromBucketName}
									</p>
									<p class="text-sm text-zinc-400">
										{formatAmount(swap.fromAmount)}
										{swap.fromAssetLabel}
									</p>
								</div>

								<div class="rounded-md border border-zinc-800 bg-zinc-950/70 px-3 py-2">
									<p class="truncate text-xs font-semibold uppercase tracking-wide text-zinc-500">
										To
									</p>
									<p class="mt-1 truncate text-sm font-medium text-zinc-100">{swap.toBucketName}</p>
									<p class="text-sm text-zinc-400">
										{formatAmount(swap.toAmount)}
										{swap.toAssetLabel}
									</p>
								</div>
							</div>

							<p class="text-sm font-semibold text-zinc-500 lg:text-right">
								#{swap.id}
							</p>
						</li>
					{/each}
				</ul>
			{/if}
		</section>
	</section>
</main>
