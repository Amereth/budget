<script lang="ts">
	import AppPage from '$lib/AppPage.svelte'
	import AppPageHeader from '$lib/AppPageHeader.svelte'
	import { onMount } from 'svelte'

	import type { ActionData, PageData } from './$types'

	let { data, form }: { data: PageData; form?: ActionData } = $props()
	let today = $state('')

	onMount(() => {
		const now = new Date()
		today = new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
	})

	function carLabel(car: PageData['cars'][number]) {
		return `${car.model} · ${car.year}${car.registrationNumber ? ` · ${car.registrationNumber}` : ''}`
	}
</script>

<svelte:head>
	<title>Maintenance · Auto</title>
	<meta name="description" content="Record car maintenance and keep track of service costs." />
</svelte:head>

<AppPage>
	<AppPageHeader app="Auto" title="Maintenance" />

	{#if data.cars.length === 0}
		<section class="rounded-lg border border-zinc-800 bg-zinc-900/80 p-5 shadow-xl shadow-black/20">
			<h2>No car added</h2>
			<p class="mt-2 text-sm text-zinc-400">Add a car before recording maintenance.</p>
			<a href="/auto/edit" class="mt-3 inline-block font-semibold text-emerald-300 underline">
				Add car
			</a>
		</section>
	{:else}
		<form
			method="POST"
			action="?/createMaintenance"
			aria-labelledby="add-maintenance-title"
			class="rounded-lg border border-zinc-800 bg-zinc-900/80 p-5 shadow-xl shadow-black/20"
		>
			<h2 id="add-maintenance-title">Add maintenance event</h2>

			{#if form?.error}
				<p role="alert" class="mt-4 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
					{form.error}
				</p>
			{:else if form?.success}
				<p role="status" class="mt-4 rounded-md border border-emerald-500/40 bg-emerald-950/50 px-3 py-2 text-sm text-emerald-100">
					{form.success}
				</p>
			{/if}

			<div class="mt-4 grid gap-4 sm:grid-cols-2">
				<label class="grid gap-2 text-sm font-medium text-zinc-200">
					Date
					<input
						name="occurredOn"
						type="date"
						required
						value={form?.values?.occurredOn ?? today}
						class="w-full min-w-0 border px-3 py-2"
					/>
				</label>
				<label class="grid gap-2 text-sm font-medium text-zinc-200">
					Car
					<select
						name="carId"
						required
						value={form?.values?.carId ?? data.selectedCarId}
						class="w-full min-w-0 border px-3 py-2"
					>
						<option value="" disabled>Choose a car</option>
						{#each data.cars as car (car.id)}
							<option value={String(car.id)}>{carLabel(car)}</option>
						{/each}
					</select>
				</label>
				<label class="grid gap-2 text-sm font-medium text-zinc-200">
					Total spent (optional)
					<input
						name="totalSpent"
						inputmode="decimal"
						value={form?.values?.totalSpent ?? ''}
						placeholder="0.00"
						class="w-full min-w-0 border px-3 py-2"
					/>
				</label>
				<label class="grid gap-2 text-sm font-medium text-zinc-200">
					Currency
					<select
						name="currency"
						value={form?.values?.currency ?? 'RON'}
						class="w-full min-w-0 border px-3 py-2"
					>
						<option value="RON">RON</option>
						<option value="EUR">EUR</option>
						<option value="UAH">UAH</option>
					</select>
				</label>
				<label class="grid gap-2 text-sm font-medium text-zinc-200">
					Mileage (optional)
					<input
						name="mileage"
						type="number"
						min="0"
						step="any"
						inputmode="decimal"
						value={form?.values?.mileage ?? ''}
						placeholder="123456"
						class="w-full min-w-0 border px-3 py-2"
					/>
				</label>
				<label class="grid gap-2 text-sm font-medium text-zinc-200 sm:col-span-2">
					Description
					<textarea
						name="description"
						required
						rows="3"
						value={form?.values?.description ?? ''}
						placeholder="Oil and filter change"
						class="w-full min-w-0 border px-3 py-2"
					></textarea>
				</label>
			</div>

			<button
				type="submit"
				class="mt-5 rounded-md bg-emerald-500 px-4 py-2 text-sm font-semibold !text-white transition hover:bg-emerald-600"
			>
				Add maintenance
			</button>
		</form>
	{/if}

	<section
		aria-labelledby="maintenance-history-title"
		class="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900/80 shadow-xl shadow-black/20"
	>
		<div class="border-b border-zinc-800 px-5 py-4">
			<h2 id="maintenance-history-title">Maintenance history</h2>
		</div>
		{#if data.maintenance.length === 0}
			<p class="px-5 py-8 text-center text-sm text-zinc-400">No maintenance events recorded yet.</p>
		{:else}
			<table class="maintenance-table w-full text-left text-sm">
				<thead class="bg-zinc-800/70 text-zinc-300">
					<tr>
						<th scope="col" class="px-5 py-3 font-medium">Date</th>
						<th scope="col" class="px-5 py-3 font-medium">Car</th>
						<th scope="col" class="px-5 py-3 font-medium">Description</th>
						<th scope="col" class="px-5 py-3 font-medium">Mileage</th>
						<th scope="col" class="px-5 py-3 text-right font-medium">Total spent</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-zinc-800">
					{#each data.maintenance as { event, car } (event.id)}
						<tr class="align-top">
							<td data-label="Date" class="whitespace-nowrap px-5 py-4">
								<time datetime={event.occurredOn}>{event.occurredOn}</time>
							</td>
							<td data-label="Car" class="px-5 py-4">{carLabel(car)}</td>
							<td data-label="Description" class="whitespace-pre-wrap break-words px-5 py-4 [overflow-wrap:anywhere]">{event.description}</td>
							<td data-label="Mileage" class="whitespace-nowrap px-5 py-4 font-mono">{event.mileage ?? '—'}</td>
							<td data-label="Total spent" class="px-5 py-4 text-right font-mono [overflow-wrap:anywhere]">
								{event.totalSpent !== null ? `${event.totalSpent} ${event.currency}` : '—'}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		{/if}
	</section>
</AppPage>

<style>
	@media (max-width: 767px) {
		.maintenance-table,
		.maintenance-table tbody {
			display: block;
		}

		.maintenance-table thead {
			display: none;
		}

		.maintenance-table tr {
			display: grid;
			gap: 0.75rem;
			padding: 1rem 1.25rem;
		}

		.maintenance-table td {
			display: block;
			min-width: 0;
			padding: 0;
			text-align: left;
		}

		.maintenance-table td::before {
			content: attr(data-label);
			display: block;
			margin-bottom: 0.25rem;
			font-family: var(--font-sans);
			font-size: 0.75rem;
			font-weight: 600;
			color: var(--app-muted);
		}
	}
</style>
