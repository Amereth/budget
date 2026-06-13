<script lang="ts">
	import { goto } from '$app/navigation';
	import { authClient } from '$lib/auth-client';
	import { onMount } from 'svelte';

	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();
	let numberLocale = $state('en-US');
	let nextBalanceRowId = 0;

	type BalanceFormValue = {
		initialBalance: string;
		assetCode: string;
	};

	type BalanceFormRow = BalanceFormValue & {
		id: number;
	};

	function createBalanceRow(balance?: Partial<BalanceFormValue>): BalanceFormRow {
		return {
			id: nextBalanceRowId++,
			initialBalance: balance?.initialBalance ?? '0',
			assetCode: balance?.assetCode ?? 'USD'
		};
	}

	function createBalanceRows(values: { balances?: BalanceFormValue[] } | undefined) {
		if (!values?.balances?.length) {
			return [createBalanceRow()];
		}

		return values.balances.map((balance) => createBalanceRow(balance));
	}

	let balanceRows = $state<BalanceFormRow[]>([createBalanceRow()]);

	const bucketKindLabels = {
		card: 'Card',
		cash: 'Cash',
		bank: 'Bank',
		crypto_wallet: 'Crypto wallet',
		exchange: 'Exchange',
		savings: 'Savings',
		other: 'Other'
	};

	type CreateBucketFormValues = {
		name?: string;
		kind?: keyof typeof bucketKindLabels;
		balances?: BalanceFormValue[];
	};

	const createBucketValues = $derived(
		form?.action === 'createBucket' && form.values && 'kind' in form.values
			? (form.values as CreateBucketFormValues)
			: undefined
	);

	const amountFormatter = $derived(new Intl.NumberFormat(numberLocale, {
		maximumFractionDigits: 8
	}));

	onMount(() => {
		numberLocale = window.navigator.language;
	});

	$effect(() => {
		if (form?.action === 'createBucket') {
			balanceRows = createBalanceRows(createBucketValues);
		}
	});

	function formatBalance(balance: { amount: number; assetCode: string; assetNetwork: string | null }) {
		const network = balance.assetNetwork ? ` ${balance.assetNetwork}` : '';

		return `${amountFormatter.format(balance.amount)} ${balance.assetCode}${network}`;
	}

	async function signOut() {
		await authClient.signOut();
		await goto('/login');
	}

	function addBalanceRow() {
		balanceRows = [
			...balanceRows,
			createBalanceRow({
				initialBalance: '0',
				assetCode: balanceRows.at(-1)?.assetCode ?? 'USD'
			})
		];
	}

	function removeBalanceRow(id: number) {
		if (balanceRows.length === 1) {
			return;
		}

		balanceRows = balanceRows.filter((row) => row.id !== id);
	}
</script>

<svelte:head>
	<title>Buckets · Budget</title>
	<meta name="description" content="Budget buckets" />
</svelte:head>

<main class="min-h-screen bg-zinc-950 text-zinc-100">
	<section class="mx-auto grid w-full max-w-6xl gap-6 px-5 py-8 md:grid-cols-[20rem_1fr] md:px-8">
		<div class="md:col-span-2">
			<div class="flex flex-wrap items-center justify-between gap-3">
				<div>
					<p class="text-sm font-medium text-emerald-300">Budget</p>
					<h1 class="mt-1 text-3xl font-semibold tracking-normal text-white">Buckets</h1>
				</div>

				<button
					type="button"
					onclick={signOut}
					class="rounded-md border border-zinc-700 px-2.5 py-1.5 text-sm font-medium text-zinc-200 transition hover:border-zinc-500 hover:text-white focus:outline-none focus:ring-4 focus:ring-emerald-400/30"
				>
					Sign out
				</button>
			</div>
		</div>

		<form
			method="POST"
			action="?/createBucket"
			class="h-fit rounded-lg border border-zinc-800 bg-zinc-900/80 p-5 shadow-xl shadow-black/20"
		>
			<h2 class="text-base font-semibold text-white">New bucket</h2>

			{#if form?.action === 'createBucket' && form?.error}
				<p class="mt-4 rounded-md border border-red-500/40 bg-red-950/50 px-3 py-2 text-sm text-red-100">
					{form.error}
				</p>
			{:else if form?.action === 'createBucket' && form?.success}
				<p class="mt-4 rounded-md border border-emerald-500/40 bg-emerald-950/50 px-3 py-2 text-sm text-emerald-100">
					Bucket saved.
				</p>
			{/if}

			<label class="mt-4 grid gap-2 text-sm font-medium text-zinc-200">
				Name
				<input
					name="name"
					required
					value={createBucketValues?.name ?? ''}
					class="w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
					placeholder="Card, cash, Binance"
				/>
			</label>

			<label class="mt-4 grid gap-2 text-sm font-medium text-zinc-200">
				Type
				<select
					name="kind"
					value={createBucketValues?.kind ?? 'card'}
					class="w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
				>
					<option value="card">Card</option>
					<option value="cash">Cash</option>
					<option value="bank">Bank</option>
					<option value="crypto_wallet">Crypto wallet</option>
					<option value="exchange">Exchange</option>
					<option value="savings">Savings</option>
					<option value="other">Other</option>
				</select>
			</label>

			<div class="mt-4 grid gap-3">
				<div class="flex items-center justify-between gap-3">
					<p class="text-sm font-medium text-zinc-200">Balances</p>
					<button
						type="button"
						onclick={addBalanceRow}
						class="rounded-md border border-zinc-700 px-2 py-1 text-xs font-semibold text-zinc-100 transition hover:border-emerald-400 hover:text-emerald-200 focus:outline-none focus:ring-4 focus:ring-emerald-400/30"
					>
						Add
					</button>
				</div>

				{#each balanceRows as balanceRow, index (balanceRow.id)}
					<div class="grid gap-2">
						<div class="grid grid-cols-[minmax(0,1fr)_5.5rem] gap-3">
							<label class="grid min-w-0 gap-2 text-sm font-medium text-zinc-200">
								Balance {index + 1}
								<input
									name="initialBalance"
									type="number"
									step="0.01"
									value={balanceRow.initialBalance}
									class="w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
								/>
							</label>

							<label class="grid min-w-0 gap-2 text-sm font-medium text-zinc-200">
								Asset
								<input
									name="assetCode"
									required
									value={balanceRow.assetCode}
									class="w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
								/>
							</label>
						</div>

						{#if balanceRows.length > 1}
							<button
								type="button"
								onclick={() => removeBalanceRow(balanceRow.id)}
								class="justify-self-start rounded-md px-2 py-1 text-xs font-semibold text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100 focus:outline-none focus:ring-4 focus:ring-emerald-400/20"
							>
								Remove balance
							</button>
						{/if}
					</div>
				{/each}
			</div>

			<button
				type="submit"
				class="mt-5 w-full rounded-md bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-300 focus:outline-none focus:ring-4 focus:ring-emerald-400/40"
			>
				Add bucket
			</button>
		</form>

		<section class="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900">
			<div class="flex items-center justify-between gap-3 border-b border-zinc-800 px-4 py-3">
				<h2 class="text-base font-semibold text-white">All buckets</h2>
				<p class="text-sm text-zinc-400">{data.buckets.length}</p>
			</div>

			{#if form?.action === 'renameBucket' && form?.success}
				<p class="border-b border-emerald-500/30 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-100">
					Bucket renamed.
				</p>
			{:else if form?.action === 'deleteBucket' && form?.success}
				<p class="border-b border-emerald-500/30 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-100">
					Bucket deleted.
				</p>
			{/if}

			{#if data.buckets.length === 0}
				<p class="px-4 py-8 text-sm text-zinc-400">No buckets yet.</p>
			{:else}
				<ul class="divide-y divide-zinc-800">
					{#each data.buckets as bucket}
						<li class="grid gap-4 px-4 py-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
							<div class="min-w-0">
								<form
									method="POST"
									action="?/renameBucket"
									class="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-end"
								>
									<input type="hidden" name="id" value={bucket.id} />

									<label class="grid min-w-0 gap-2 text-sm font-medium text-zinc-200">
										Name
										<input
											name="name"
											required
											value={bucket.name}
											class="w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
										/>
									</label>

									<span
										class="mb-px h-10 rounded-md border border-zinc-700 px-2.5 py-2 text-sm font-medium text-zinc-300"
									>
										{bucketKindLabels[bucket.kind]}
									</span>

									<button
										type="submit"
										class="h-10 rounded-md border border-zinc-700 px-3 text-sm font-semibold text-zinc-100 transition hover:border-emerald-400 hover:text-emerald-200 focus:outline-none focus:ring-4 focus:ring-emerald-400/30"
									>
										Rename
									</button>
								</form>

								{#if form?.bucketId === bucket.id && form?.error && (form.action === 'renameBucket' || form.action === 'deleteBucket')}
									<p class="mt-2 rounded-md border border-red-500/40 bg-red-950/50 px-3 py-2 text-sm text-red-100">
										{form.error}
									</p>
								{/if}

								<p class="mt-1 text-sm text-zinc-500">Created {bucket.createdAt}</p>
							</div>

							<div class="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] lg:min-w-80">
								<div class="flex flex-wrap gap-2 sm:justify-end">
									{#if bucket.balances.length === 0}
										<span class="text-sm text-zinc-500">No balance</span>
									{:else}
										{#each bucket.balances as balance}
											<span
												class="rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-sm font-medium text-zinc-100"
											>
												{formatBalance(balance)}
											</span>
										{/each}
									{/if}
								</div>

								<form method="POST" action="?/deleteBucket" class="sm:justify-self-end">
									<input type="hidden" name="id" value={bucket.id} />
									<button
										type="submit"
										disabled={!bucket.canDelete}
										title={bucket.deleteBlockReason || 'Delete bucket'}
										class="h-10 rounded-md border border-red-800/70 px-3 text-sm font-semibold text-red-200 transition hover:border-red-400 hover:text-red-100 focus:outline-none focus:ring-4 focus:ring-red-400/20 disabled:cursor-not-allowed disabled:border-zinc-800 disabled:text-zinc-600"
									>
										Delete
									</button>
								</form>
							</div>
						</li>
					{/each}
				</ul>
			{/if}
		</section>
	</section>
</main>
