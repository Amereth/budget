<script lang="ts">
	import { goto } from '$app/navigation';
	import { authClient } from '$lib/auth-client';

	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const money = new Intl.NumberFormat('en-US', {
		style: 'currency',
		currency: 'USD'
	});

	const formatMoney = (amount: number | string) => money.format(Number(amount));

	const balanceAmount = $derived(data.totals.incomeAmount - data.totals.expenseAmount);

	async function signOut() {
		await authClient.signOut();
		await goto('/login');
	}
</script>

<svelte:head>
	<title>Budget</title>
	<meta
		name="description"
		content="A SvelteKit budget tracker backed by Bun SQLite, Drizzle, Tailwind, and ArkType."
	/>
</svelte:head>

<main class="min-h-screen bg-zinc-950 text-zinc-100">
	<section class="mx-auto grid w-full max-w-6xl gap-8 px-5 py-8 md:grid-cols-[22rem_1fr] md:px-8">
		<form
			method="POST"
			action="?/create"
			class="h-fit rounded-lg border border-zinc-800 bg-zinc-900/80 p-5 shadow-xl shadow-black/20"
		>
			<div class="mb-6">
				<p class="text-sm font-medium text-emerald-300">Budget</p>
				<div class="mt-1 flex items-center justify-between gap-3">
					<h1 class="text-3xl font-semibold tracking-normal text-white">Transactions</h1>
					<button
						type="button"
						onclick={signOut}
						class="rounded-md border border-zinc-700 px-2.5 py-1.5 text-sm font-medium text-zinc-200 transition hover:border-zinc-500 hover:text-white focus:outline-none focus:ring-4 focus:ring-emerald-400/30"
					>
						Sign out
					</button>
				</div>
			</div>

			{#if form?.error}
				<p class="mb-4 rounded-md border border-red-500/40 bg-red-950/50 px-3 py-2 text-sm text-red-100">
					{form.error}
				</p>
			{:else if form?.success}
				<p class="mb-4 rounded-md border border-emerald-500/40 bg-emerald-950/50 px-3 py-2 text-sm text-emerald-100">
					Transaction saved.
				</p>
			{/if}

			<label class="grid gap-2 text-sm font-medium text-zinc-200">
				Description
				<input
					name="description"
					required
					value={form?.values?.description ?? ''}
					class="rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
					placeholder="Coffee, salary, rent"
				/>
			</label>

			<div class="mt-4 grid grid-cols-2 gap-3">
				<label class="grid gap-2 text-sm font-medium text-zinc-200">
					Amount
					<input
						name="amount"
						type="number"
						min="0.01"
						step="0.01"
						required
						value={form?.values?.amount ?? ''}
						class="rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
					/>
				</label>

				<label class="grid gap-2 text-sm font-medium text-zinc-200">
					Type
					<select
						name="kind"
						value={form?.values?.kind ?? 'expense'}
						class="rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
					>
						<option value="expense">Expense</option>
						<option value="income">Income</option>
					</select>
				</label>
			</div>

			<div class="mt-4 grid grid-cols-2 gap-3">
				<label class="grid gap-2 text-sm font-medium text-zinc-200">
					Category
					<input
						name="category"
						value={form?.values?.category ?? 'General'}
						class="rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
					/>
				</label>

				<label class="grid gap-2 text-sm font-medium text-zinc-200">
					Date
					<input
						name="occurredOn"
						type="date"
						required
						value={form?.values?.occurredOn ?? data.today}
						class="rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
					/>
				</label>
			</div>

			<button
				type="submit"
				class="mt-5 w-full rounded-md bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-300 focus:outline-none focus:ring-4 focus:ring-emerald-400/40"
			>
				Add transaction
			</button>
		</form>

		<div class="grid gap-5">
			<div class="grid gap-3 sm:grid-cols-3">
				<div class="rounded-lg border border-zinc-800 bg-zinc-900 p-4">
					<p class="text-sm text-zinc-400">Balance</p>
					<p class="mt-2 text-2xl font-semibold text-white">{formatMoney(balanceAmount)}</p>
				</div>
				<div class="rounded-lg border border-zinc-800 bg-zinc-900 p-4">
					<p class="text-sm text-zinc-400">Income</p>
					<p class="mt-2 text-2xl font-semibold text-emerald-300">
						{formatMoney(data.totals.incomeAmount)}
					</p>
				</div>
				<div class="rounded-lg border border-zinc-800 bg-zinc-900 p-4">
					<p class="text-sm text-zinc-400">Expenses</p>
					<p class="mt-2 text-2xl font-semibold text-red-300">
						{formatMoney(data.totals.expenseAmount)}
					</p>
				</div>
			</div>

			<section class="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900">
				<div class="border-b border-zinc-800 px-4 py-3">
					<h2 class="text-base font-semibold text-white">Recent activity</h2>
				</div>

				{#if data.transactions.length === 0}
					<p class="px-4 py-8 text-sm text-zinc-400">No transactions yet.</p>
				{:else}
					<ul class="divide-y divide-zinc-800">
						{#each data.transactions as transaction}
							<li class="grid gap-3 px-4 py-4 sm:grid-cols-[1fr_auto] sm:items-center">
								<div>
									<p class="font-medium text-white">{transaction.description}</p>
									<p class="mt-1 text-sm text-zinc-400">
										{transaction.category ?? 'Uncategorized'} · {transaction.bucket} · {transaction.asset} · {transaction.occurredOn}
									</p>
								</div>
								<p
									class={[
										'text-lg font-semibold',
										transaction.kind === 'income' ? 'text-emerald-300' : 'text-red-300'
									]}
								>
									{transaction.kind === 'income' ? '+' : '-'}{formatMoney(transaction.amount)}
								</p>
							</li>
						{/each}
					</ul>
				{/if}
			</section>
		</div>
	</section>
</main>
