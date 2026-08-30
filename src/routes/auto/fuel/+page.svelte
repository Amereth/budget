<script lang="ts">
	import AppPage from '$lib/AppPage.svelte'
	import AppPageHeader from '$lib/AppPageHeader.svelte'
	import { onMount } from 'svelte'

	import type { ActionData, PageData } from './$types'

	let { data, form }: { data: PageData; form?: ActionData } = $props()
	let occurredAt = $state('')

	onMount(() => {
		const now = new Date()
		const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString()
		occurredAt = local.slice(0, 16)
	})

	function displayDateTime(value: string) {
		const [datePart, timePart] = value.split('T')
		return `${datePart} ${timePart}`
	}
</script>

<svelte:head><title>Fuel · Auto</title></svelte:head>

<AppPage>
	<AppPageHeader
		app="Auto"
		title="Fuel"
		description={data.car
			? `${data.car.model} · ${data.car.year}${data.car.registrationNumber ? ` · ${data.car.registrationNumber}` : ''}`
			: undefined}
	/>

		{#if !data.car}
			<section
				class="rounded-lg border border-amber-500/30 bg-amber-950/30 p-5 text-amber-900"
			>
				<p>Add a car before recording fuel.</p>
				<a href="/auto" class="mt-3 inline-block font-semibold underline">Set up the car</a>
			</section>
		{:else}
			<form
				method="POST"
				class="rounded-lg border border-zinc-800 bg-zinc-900/80 p-5 shadow-xl shadow-black/20"
			>
				<h2>Заправка</h2>
				{#if form?.error}<p
						class="mt-4 rounded-md border border-red-500/40 bg-red-950/50 px-3 py-2 text-sm text-red-100"
					>
						{form.error}
					</p>{:else if form?.success}<p
						class="mt-4 rounded-md border border-emerald-500/40 bg-emerald-950/50 px-3 py-2 text-sm text-emerald-100"
					>
						{form.success}
					</p>{/if}

				<div class="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
					<label class="grid gap-2 text-sm font-medium">
						Топливо
						<select name="fuelType" class="border px-3 py-2">
							<option value="benzine">Benzine</option>
							<option value="lpg">LPG</option>
						</select>
					</label>
					<label class="grid gap-2 text-sm font-medium">
						Цена
						<input
							name="fuelPrice"
							required
							inputmode="decimal"
							placeholder="0.00"
							class="border px-3 py-2"
						/>
					</label>
					<label class="grid gap-2 text-sm font-medium">
						Валюта
						<select name="currency" class="border px-3 py-2">
							<option value="RON">RON</option>
							<option value="EUR">EUR</option>
							<option value="UAH">UAH</option>
						</select>
					</label>
					<div class="grid gap-2 text-sm font-medium">
						<label for="occurredAt">Дата и время</label>
						<div class="flex gap-2">
							<input
								id="occurredAt"
								name="occurredAt"
								type="datetime-local"
								bind:value={occurredAt}
								class="min-w-0 flex-1 border px-3 py-2"
							/>
							<button
								type="button"
								onclick={() => (occurredAt = '')}
								class="rounded-md border border-zinc-700 px-3 py-2 font-semibold text-zinc-300 hover:bg-zinc-800"
							>
								Clear
							</button>
						</div>
					</div>
					<label class="grid gap-2 text-sm font-medium">
						Пробег (мили)
						<input
							name="mileage"
							required
							inputmode="decimal"
							placeholder="123456"
							class="border px-3 py-2"
						/>
					</label>
				</div>
				<button
					type="submit"
					class="mt-5 rounded-md bg-emerald-500 px-4 py-2 text-sm font-semibold !text-white hover:bg-emerald-600"
				>
					Add refuel
				</button>
			</form>
		{/if}

		<section
			class="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900/80 shadow-xl shadow-black/20"
		>
			<div class="border-b border-zinc-800 px-5 py-4"><h2>Refuel history</h2></div>
			{#if data.refuels.length === 0}
				<p class="px-5 py-8 text-center text-sm text-zinc-400">No refuels recorded yet.</p>
			{:else}
				<div class="overflow-x-auto">
					<table class="w-full min-w-[42rem] text-left text-sm">
						<thead class="bg-zinc-800/70 text-zinc-300">
							<tr>
								<th class="px-5 py-3 font-medium">Date & time</th>
								<th class="px-5 py-3 font-medium">Fuel</th>
								<th class="px-5 py-3 font-medium">Price</th>
								<th class="px-5 py-3 font-medium">Mileage</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-zinc-800">
							{#each data.refuels as refuel}
								<tr>
									<td class="px-5 py-3 text-zinc-300">{displayDateTime(refuel.occurredAt)}</td>
									<td class="px-5 py-3 uppercase">{refuel.fuelType}</td>
									<td class="px-5 py-3 font-mono">{refuel.fuelPrice} {refuel.currency}</td>
									<td class="px-5 py-3 font-mono">{refuel.mileage}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			{/if}
		</section>
</AppPage>
