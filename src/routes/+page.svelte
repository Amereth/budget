<script lang="ts">
	import { goto } from '$app/navigation';
	import { authClient } from '$lib/auth-client';

	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const bucketKindLabels = {
		card: 'Card',
		cash: 'Cash',
		bank: 'Bank',
		crypto_wallet: 'Crypto wallet',
		exchange: 'Exchange',
		savings: 'Savings',
		other: 'Other'
	};

	const amountFormatter = new Intl.NumberFormat('en-US', {
		maximumFractionDigits: 8
	});

	function formatBalance(balance: { amount: number; assetCode: string; assetNetwork: string | null }) {
		const network = balance.assetNetwork ? ` ${balance.assetNetwork}` : '';

		return `${amountFormatter.format(balance.amount)} ${balance.assetCode}${network}`;
	}

	async function signOut() {
		await authClient.signOut();
		await goto('/login');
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

			{#if form?.error}
				<p class="mt-4 rounded-md border border-red-500/40 bg-red-950/50 px-3 py-2 text-sm text-red-100">
					{form.error}
				</p>
			{:else if form?.success}
				<p class="mt-4 rounded-md border border-emerald-500/40 bg-emerald-950/50 px-3 py-2 text-sm text-emerald-100">
					Bucket saved.
				</p>
			{/if}

			<label class="mt-4 grid gap-2 text-sm font-medium text-zinc-200">
				Name
				<input
					name="name"
					required
					value={form?.values?.name ?? ''}
					class="w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
					placeholder="Card, cash, Binance"
				/>
			</label>

			<label class="mt-4 grid gap-2 text-sm font-medium text-zinc-200">
				Type
				<select
					name="kind"
					value={form?.values?.kind ?? 'card'}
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

			<div class="mt-4 grid grid-cols-[minmax(0,1fr)_5.5rem] gap-3">
				<label class="grid min-w-0 gap-2 text-sm font-medium text-zinc-200">
					Balance
					<input
						name="initialBalance"
						type="number"
						step="0.01"
						value={form?.values?.initialBalance ?? '0'}
						class="w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
					/>
				</label>

				<label class="grid min-w-0 gap-2 text-sm font-medium text-zinc-200">
					Asset
					<input
						name="assetCode"
						required
						value={form?.values?.assetCode ?? 'USD'}
						class="w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white uppercase outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
					/>
				</label>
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

			{#if data.buckets.length === 0}
				<p class="px-4 py-8 text-sm text-zinc-400">No buckets yet.</p>
			{:else}
				<ul class="divide-y divide-zinc-800">
					{#each data.buckets as bucket}
						<li class="grid gap-4 px-4 py-4 sm:grid-cols-[1fr_auto] sm:items-center">
							<div>
								<div class="flex flex-wrap items-center gap-2">
									<p class="font-medium text-white">{bucket.name}</p>
									<span
										class="rounded-md border border-zinc-700 px-2 py-0.5 text-xs font-medium text-zinc-300"
									>
										{bucketKindLabels[bucket.kind]}
									</span>
								</div>
								<p class="mt-1 text-sm text-zinc-500">Created {bucket.createdAt}</p>
							</div>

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
						</li>
					{/each}
				</ul>
			{/if}
		</section>
	</section>
</main>
