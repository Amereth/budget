<script lang="ts">
	import { onMount } from 'svelte'
	import { createSwap } from './swaps.remote'

	import type { PageData } from './$types'

	let { data }: { data: PageData } = $props()
	let numberLocale = $state('en-US')
	let formMessage = $state('')

	type Bucket = PageData['buckets'][number]
	type BucketCurrency = Bucket['currencies'][number]

	function today() {
		return new Date().toISOString().slice(0, 10)
	}

	function getInitialFromBucketId() {
		return String(data.buckets[0]?.id ?? '')
	}

	function getInitialToBucketId(fromBucketId: string) {
		return String(data.buckets.find((bucket) => String(bucket.id) !== fromBucketId)?.id ?? '')
	}

	function getBucket(bucketId: string) {
		return data.buckets.find((bucket) => String(bucket.id) === bucketId)
	}

	function getFirstCurrencyId(bucketId: string) {
		return String(getBucket(bucketId)?.currencies[0]?.assetId ?? '')
	}

	const initialFromBucketId = getInitialFromBucketId()
	const initialToBucketId = getInitialToBucketId(initialFromBucketId)

	let fromBucketId = $state(initialFromBucketId)
	let toBucketId = $state(initialToBucketId)
	let fromAssetId = $state(getFirstCurrencyId(initialFromBucketId))
	let toAssetId = $state(getFirstCurrencyId(initialToBucketId))
	let occurredOn = $state(today())

	const fromBucket = $derived(getBucket(fromBucketId))
	const toBucket = $derived(getBucket(toBucketId))
	const amountFormatter = $derived(
		new Intl.NumberFormat(numberLocale, {
			maximumFractionDigits: 8
		})
	)
	const dateFormatter = $derived(
		new Intl.DateTimeFormat(numberLocale, {
			dateStyle: 'medium'
		})
	)

	onMount(() => {
		numberLocale = window.navigator.language
	})

	function clearFormMessage() {
		formMessage = ''
	}

	function getSelectValue(event: Event) {
		return (event.currentTarget as HTMLSelectElement).value
	}

	function handleFromBucketChange(event: Event) {
		fromBucketId = getSelectValue(event)
		fromAssetId = getFirstCurrencyId(fromBucketId)

		if (fromBucketId === toBucketId) {
			toBucketId = getInitialToBucketId(fromBucketId)
			toAssetId = getFirstCurrencyId(toBucketId)
		}
	}

	function handleToBucketChange(event: Event) {
		toBucketId = getSelectValue(event)
		toAssetId = getFirstCurrencyId(toBucketId)
	}

	function handleFromAssetChange(event: Event) {
		fromAssetId = getSelectValue(event)
	}

	function handleToAssetChange(event: Event) {
		toAssetId = getSelectValue(event)
	}

	function resetSwapForm() {
		fromBucketId = getInitialFromBucketId()
		toBucketId = getInitialToBucketId(fromBucketId)
		fromAssetId = getFirstCurrencyId(fromBucketId)
		toAssetId = getFirstCurrencyId(toBucketId)
		occurredOn = today()
	}

	function formatAssetLabel(currency: Pick<BucketCurrency, 'assetCode' | 'assetNetwork'>) {
		return currency.assetNetwork
			? `${currency.assetCode} ${currency.assetNetwork}`
			: currency.assetCode
	}

	function formatCurrencyOption(currency: BucketCurrency) {
		return `${formatAssetLabel(currency)} · ${amountFormatter.format(currency.amount)}`
	}

	function formatAmount(amount: string) {
		return amountFormatter.format(Number(amount))
	}

	function formatDate(date: string) {
		return dateFormatter.format(new Date(`${date}T00:00:00`))
	}
</script>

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

			<nav class="flex items-center gap-2">
				<a
					href="/"
					class="rounded-md border border-zinc-700 px-2.5 py-1.5 text-sm font-semibold text-zinc-100 transition hover:border-emerald-400 hover:text-emerald-200 focus:outline-none focus:ring-4 focus:ring-emerald-400/30"
				>
					Buckets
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

			{#if data.buckets.length < 2}
				<p
					class="mt-4 rounded-md border border-zinc-800 bg-zinc-950 px-3 py-3 text-sm text-zinc-400"
				>
					Add at least two buckets before recording a swap.
				</p>
			{/if}

			<div class="mt-5 grid gap-4 lg:grid-cols-2">
				<section class="rounded-lg border border-zinc-800 bg-zinc-950/50 p-4">
					<p class="text-xs font-semibold uppercase tracking-wide text-zinc-500">From</p>

					<label class="mt-3 grid gap-2 text-sm font-medium text-zinc-200">
						Bucket
						<select
							name="fromBucketId"
							required
							value={fromBucketId}
							onchange={handleFromBucketChange}
							class="w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
						>
							<option value="">Choose bucket</option>
							{#each data.buckets as bucket}
								<option value={String(bucket.id)}>{bucket.name}</option>
							{/each}
						</select>
					</label>

					{#if fromBucket && fromBucket.currencies.length > 1}
						<label class="mt-3 grid gap-2 text-sm font-medium text-zinc-200">
							Currency
							<select
								name="fromAssetId"
								required
								value={fromAssetId}
								onchange={handleFromAssetChange}
								class="w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
							>
								{#each fromBucket.currencies as currency}
									<option value={String(currency.assetId)}>{formatCurrencyOption(currency)}</option>
								{/each}
							</select>
						</label>
					{:else}
						<input
							type="hidden"
							name="fromAssetId"
							value={fromBucket?.currencies[0]?.assetId ?? ''}
						/>
						{#if fromBucket?.currencies.length === 1}
							<p
								class="mt-3 rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-300"
							>
								{formatCurrencyOption(fromBucket.currencies[0])}
							</p>
						{/if}
					{/if}

					<label class="mt-3 grid gap-2 text-sm font-medium text-zinc-200">
						New currency
						<input
							name="fromAssetCode"
							required={fromBucket?.currencies.length === 0}
							class="w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
							placeholder={fromBucket && fromBucket.currencies.length > 0
								? 'Optional, e.g. EUR'
								: 'USD'}
						/>
						<span class="text-xs font-normal text-zinc-500">
							Use this when the bucket does not have that currency yet.
						</span>
					</label>

					<label class="mt-3 grid gap-2 text-sm font-medium text-zinc-200">
						Amount sent
						<input
							name="fromAmount"
							type="number"
							step="any"
							min="0"
							required
							class="w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
							placeholder="100"
						/>
					</label>
				</section>

				<section class="rounded-lg border border-zinc-800 bg-zinc-950/50 p-4">
					<p class="text-xs font-semibold uppercase tracking-wide text-zinc-500">To</p>

					<label class="mt-3 grid gap-2 text-sm font-medium text-zinc-200">
						Bucket
						<select
							name="toBucketId"
							required
							value={toBucketId}
							onchange={handleToBucketChange}
							class="w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
						>
							<option value="">Choose bucket</option>
							{#each data.buckets as bucket}
								<option value={String(bucket.id)} disabled={String(bucket.id) === fromBucketId}>
									{bucket.name}
								</option>
							{/each}
						</select>
					</label>

					{#if toBucket && toBucket.currencies.length > 1}
						<label class="mt-3 grid gap-2 text-sm font-medium text-zinc-200">
							Currency
							<select
								name="toAssetId"
								required
								value={toAssetId}
								onchange={handleToAssetChange}
								class="w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
							>
								{#each toBucket.currencies as currency}
									<option value={String(currency.assetId)}>{formatCurrencyOption(currency)}</option>
								{/each}
							</select>
						</label>
					{:else}
						<input type="hidden" name="toAssetId" value={toBucket?.currencies[0]?.assetId ?? ''} />
						{#if toBucket?.currencies.length === 1}
							<p
								class="mt-3 rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-300"
							>
								{formatCurrencyOption(toBucket.currencies[0])}
							</p>
						{/if}
					{/if}

					<label class="mt-3 grid gap-2 text-sm font-medium text-zinc-200">
						New currency
						<input
							name="toAssetCode"
							required={toBucket?.currencies.length === 0}
							class="w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
							placeholder={toBucket && toBucket.currencies.length > 0
								? 'Optional, e.g. EUR'
								: 'USD'}
						/>
						<span class="text-xs font-normal text-zinc-500">
							Use this when the bucket does not have that currency yet.
						</span>
					</label>

					<label class="mt-3 grid gap-2 text-sm font-medium text-zinc-200">
						Amount received
						<input
							name="toAmount"
							type="number"
							step="any"
							min="0"
							required
							class="w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
							placeholder="98.50"
						/>
					</label>
				</section>
			</div>

			<div class="mt-4 grid gap-4 md:grid-cols-[minmax(0,1fr)_12rem]">
				<label class="grid gap-2 text-sm font-medium text-zinc-200">
					Description
					<input
						name="description"
						required
						class="w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
						placeholder="Move cash to card"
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
				disabled={data.buckets.length < 2 || !!createSwap.pending}
				class="mt-5 w-full rounded-md bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-300 focus:outline-none focus:ring-4 focus:ring-emerald-400/40 disabled:cursor-not-allowed disabled:opacity-70"
			>
				{createSwap.pending ? 'Saving' : 'Add swap'}
			</button>
		</form>

		<section class="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900">
			<div class="flex items-center justify-between gap-3 border-b border-zinc-800 px-4 py-3">
				<h2 class="text-base font-semibold text-white">Previous swaps</h2>
				<span class="text-sm text-zinc-400">{data.swaps.length}</span>
			</div>

			{#if data.swaps.length === 0}
				<p class="px-4 py-8 text-sm text-zinc-400">No swaps yet.</p>
			{:else}
				<ul class="divide-y divide-zinc-800">
					{#each data.swaps as swap}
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
