<script lang="ts">
	import AppPage from '$lib/AppPage.svelte'
	import AppPageHeader from '$lib/AppPageHeader.svelte'
	import { getMileageBounds } from '$lib/refuel'
	import { onMount } from 'svelte'

	import type { ActionData, PageData } from './$types'

	type Refuel = PageData['refuels'][number]
	type EditableField = 'fuelType' | 'fuelPrice' | 'volume' | 'currency' | 'occurredAt' | 'mileage'
	type UpdateValues = Record<EditableField, string>
	type UpdateFailure = {
		refuelId: number
		error: string
		values: UpdateValues
	}

	let { data, form }: { data: PageData; form?: ActionData } = $props()
	const initialFailedUpdate = (() => getUpdateFailure(form))()
	const updateFailure = $derived(getUpdateFailure(form))
	let occurredAt = $state('')
	let fuelType = $state('lpg')
	let editingRefuelId = $state<number | null>(initialFailedUpdate?.refuelId ?? null)
	let editingOccurredAt = $state(initialFailedUpdate?.values.occurredAt ?? '')
	let editingFuelType = $state(initialFailedUpdate?.values.fuelType ?? '')
	let showUpdateFailure = $state(initialFailedUpdate !== null)

	const lpgMinimumDateTime = $derived(
		data.car?.lpgInstalledOn ? `${data.car.lpgInstalledOn}T00:00` : undefined
	)

	const mileageBounds = $derived(
		occurredAt
			? getMileageBounds(data.refuels, occurredAt)
			: { minimum: null, maximum: null }
	)
	const editingMileageBounds = $derived(
		editingRefuelId === null || !editingOccurredAt
			? { minimum: null, maximum: null }
			: getMileageBounds(data.refuels, editingOccurredAt, editingRefuelId)
	)

	onMount(() => {
		const now = new Date()
		const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString()
		occurredAt = local.slice(0, 16)
	})

	function displayDateTime(value: string) {
		const [datePart, timePart] = value.split('T')
		return `${datePart} ${timePart}`
	}

	function startEditing(refuel: Refuel) {
		showUpdateFailure = false
		editingRefuelId = refuel.id
		editingOccurredAt = refuel.occurredAt
		editingFuelType = refuel.fuelType
	}

	function stopEditing() {
		showUpdateFailure = false
		editingRefuelId = null
		editingOccurredAt = ''
		editingFuelType = ''
	}

	function editFormId(refuelId: number) {
		return `edit-refuel-${refuelId}`
	}

	function editValue(refuel: Refuel, field: EditableField) {
		if (showUpdateFailure && updateFailure?.refuelId === refuel.id) {
			return updateFailure.values[field]
		}

		return String(refuel[field] ?? '')
	}

	function getUpdateFailure(actionData: ActionData | undefined): UpdateFailure | null {
		if (!actionData) return null

		const candidate = actionData as Record<string, unknown>
		if (
			candidate.action !== 'updateRefuel' ||
			typeof candidate.refuelId !== 'number' ||
			typeof candidate.error !== 'string' ||
			typeof candidate.values !== 'object' ||
			candidate.values === null
		) {
			return null
		}

		const values = candidate.values as Record<string, unknown>
		const fields: EditableField[] = [
			'fuelType',
			'fuelPrice',
			'volume',
			'currency',
			'occurredAt',
			'mileage'
		]
		if (fields.some((field) => typeof values[field] !== 'string')) return null

		return {
			refuelId: candidate.refuelId,
			error: candidate.error,
			values: values as UpdateValues
		}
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
		<section class="rounded-lg border border-amber-500/30 bg-amber-950/30 p-5 text-amber-900">
			<p>Add a car before recording fuel.</p>
			<a href="/auto/edit" class="mt-3 inline-block font-semibold underline">Set up the car</a>
		</section>
	{:else}
		<form
			id="create-refuel"
			method="POST"
			action="?/createRefuel"
			aria-labelledby="add-refuel-title"
			class="min-w-0 rounded-lg border border-zinc-800 bg-zinc-900/80 p-5 shadow-xl shadow-black/20"
		>
			<h2 id="add-refuel-title">Add refuel</h2>

			{#if form?.action === 'createRefuel' && form.error}
				<p role="alert" class="mt-4 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
					{form.error}
				</p>
			{/if}

			<div
				class="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-[17rem_minmax(0,1fr)_11rem_repeat(2,minmax(0,1fr))_auto] lg:gap-3"
			>
				<div class="min-w-0">
					<label class="mb-2 block text-sm font-medium text-zinc-200" for="create-occurred-at">
						Date and time
					</label>
					<div class="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
						<input
							id="create-occurred-at"
							name="occurredAt"
							type="datetime-local"
							min={fuelType === 'lpg' ? lpgMinimumDateTime : undefined}
							bind:value={occurredAt}
							class="w-full min-w-0 border px-3 py-2"
						/>
						<button
							type="button"
							aria-label="Clear date and time"
							title="Clear date and time"
							onclick={() => (occurredAt = '')}
							class="rounded-md border border-zinc-700 px-3 font-semibold text-zinc-300 hover:border-zinc-500"
						>
							X
						</button>
					</div>
				</div>
				<div class="min-w-0">
					<label class="mb-2 block text-sm font-medium text-zinc-200" for="create-fuel-type">
						Fuel type
					</label>
					<select id="create-fuel-type" name="fuelType" bind:value={fuelType} class="w-full min-w-0 border px-3 py-2">
						<option value="lpg">LPG</option>
						<option value="benzine">Benzine</option>
					</select>
				</div>
				<div class="grid min-w-0 grid-cols-[minmax(0,1fr)_5.5rem] gap-2">
					<div class="min-w-0">
						<label class="mb-2 block text-sm font-medium text-zinc-200" for="create-fuel-price">
							Price
						</label>
						<input
							id="create-fuel-price"
							name="fuelPrice"
							inputmode="decimal"
							placeholder="Optional"
							class="w-full min-w-0 border px-3 py-2"
						/>
					</div>
					<div>
						<label class="mb-2 block text-sm font-medium text-zinc-200" for="create-currency">
							Currency
						</label>
						<select id="create-currency" name="currency" class="w-full border px-3 py-2">
							<option value="RON">RON</option>
							<option value="EUR">EUR</option>
							<option value="UAH">UAH</option>
						</select>
					</div>
				</div>
				<div class="min-w-0">
					<label class="mb-2 block text-sm font-medium text-zinc-200" for="create-volume">
						Volume in litres
					</label>
					<input
						id="create-volume"
						name="volume"
						required
						inputmode="decimal"
						placeholder="0.00 L"
						class="w-full min-w-0 border px-3 py-2"
					/>
				</div>
				<div class="min-w-0">
					<label class="mb-2 block text-sm font-medium text-zinc-200" for="create-mileage">
						Mileage
					</label>
					<input
						id="create-mileage"
						name="mileage"
						type="number"
						required
						min={mileageBounds.minimum ?? '0'}
						max={mileageBounds.maximum ?? undefined}
						step="any"
						inputmode="decimal"
						placeholder={mileageBounds.minimum ?? mileageBounds.maximum ?? '123456'}
						class="w-full min-w-0 border px-3 py-2"
					/>
					{#if mileageBounds.minimum || mileageBounds.maximum}
						<p class="mt-1 text-xs text-zinc-400">
							{mileageBounds.minimum ?? '0'}–{mileageBounds.maximum ?? '∞'} mi
						</p>
					{/if}
				</div>
				<div class="flex items-end justify-end">
					<button
						type="submit"
						class="rounded-md bg-emerald-500 px-4 py-2 text-sm font-semibold !text-white hover:bg-emerald-600"
					>
						Add refuel
					</button>
				</div>
			</div>
		</form>
	{/if}

	{#if data.car}
		<section
			aria-labelledby="consumption-summary-title"
			class="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900/80 shadow-xl shadow-black/20"
		>
			<div class="border-b border-zinc-800 px-5 py-4">
				<h2 id="consumption-summary-title">Average fuel consumption</h2>
				<p class="mt-1 text-sm text-zinc-400">Litres per 100 km, by refuel year and fuel type.</p>
			</div>
			<table class="w-full text-left text-sm" aria-labelledby="consumption-summary-title">
				<thead class="bg-zinc-800/70 text-zinc-300">
					<tr>
						<th scope="col" class="px-3 py-3 font-medium">Year</th>
						<th scope="col" class="px-3 py-3 text-right font-medium">LPG</th>
						<th scope="col" class="px-3 py-3 text-right font-medium">Benzine</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-zinc-800">
					<tr class="bg-zinc-950/30 font-semibold">
						<th scope="row" class="px-3 py-3">All time</th>
						<td class="px-3 py-3 text-right font-mono">{data.consumptionSummary.allTime.lpg ?? '—'}</td>
						<td class="px-3 py-3 text-right font-mono">{data.consumptionSummary.allTime.benzine ?? '—'}</td>
					</tr>
					{#each data.consumptionSummary.years as { year, averages } (year)}
						<tr>
							<th scope="row" class="px-3 py-3 font-medium">{year}</th>
							<td class="px-3 py-3 text-right font-mono">{averages.lpg ?? '—'}</td>
							<td class="px-3 py-3 text-right font-mono">{averages.benzine ?? '—'}</td>
						</tr>
					{:else}
						<tr>
							<td colspan="3" class="px-3 py-6 text-center text-zinc-400">No refuels recorded yet.</td>
						</tr>
					{/each}
				</tbody>
			</table>
			<p class="border-t border-zinc-800 px-5 py-3 text-xs text-zinc-400">
				Averages use total fuel and distance for refuels with a recorded volume and positive distance
				since the previous refuel of the same fuel type. Intervals count toward the year they end.
				{#if data.car.lpgInstalledOn}
					LPG calculations start with the first refuel on or after {data.car.lpgInstalledOn};
					that refuel establishes the mileage baseline.
				{/if}
				— means there is not enough data.
			</p>
		</section>
	{/if}

	<section
		class="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900/80 shadow-xl shadow-black/20"
	>
		<div class="border-b border-zinc-800 px-5 py-4"><h2>Refuel history</h2></div>
		<div class="overflow-x-auto">
			<table class="refuel-table w-full text-left text-sm">
				<thead class="bg-zinc-800/70 text-zinc-300">
					<tr>
						<th class="w-[10.25rem] px-3 py-3 font-medium">Date & time</th>
						<th class="px-3 py-3 font-medium">Fuel</th>
						<th class="w-[7.5rem] px-3 py-3 font-medium">Price</th>
						<th class="px-3 py-3 font-medium">Volume</th>
						<th class="px-3 py-3 font-medium">Mileage</th>
						<th
							class="w-[11.5rem] px-3 py-3 font-medium"
							title="Miles since the previous refuel of the same fuel type"
						>
							Distance since refuel
						</th>
						<th
							class="px-3 py-3 font-medium"
							title="Current refuel volume divided by the distance since the previous refuel of the same fuel type, converted to kilometers, times 100"
						>
							Consumption <span class="whitespace-nowrap">(L/100 km)</span>
						</th>
						<th class="px-3 py-3 text-right font-medium">
							<span class="sr-only">Actions</span>
						</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-zinc-800">
					{#if data.refuels.length === 0}
						<tr>
							<td colspan="8" class="px-3 py-8 text-center text-sm text-zinc-400">
								No refuels recorded yet.
							</td>
						</tr>
					{:else}
						{#each data.refuels as refuel}
							{#if editingRefuelId === refuel.id}
								<tr class="form-row bg-zinc-950/30 align-top">
									<td data-label="Date & time" class="px-3 py-3">
										<label class="sr-only" for={`edit-occurred-at-${refuel.id}`}>
											Date and time
										</label>
										<input
											id={`edit-occurred-at-${refuel.id}`}
											name="occurredAt"
											form={editFormId(refuel.id)}
											type="datetime-local"
											required
											min={editingFuelType === 'lpg' ? lpgMinimumDateTime : undefined}
											bind:value={editingOccurredAt}
											class="w-full min-w-0 border px-2 py-1.5 md:min-w-44"
										/>
									</td>
									<td data-label="Fuel" class="px-3 py-3">
										<label class="sr-only" for={`edit-fuel-${refuel.id}`}>Fuel type</label>
										<select
											id={`edit-fuel-${refuel.id}`}
											name="fuelType"
											form={editFormId(refuel.id)}
											bind:value={editingFuelType}
											class="w-full min-w-0 border px-2 py-1.5 md:min-w-28"
										>
											<option value="benzine">Benzine</option>
											<option value="lpg">LPG</option>
										</select>
									</td>
									<td data-label="Price" class="px-3 py-3">
										<div class="grid min-w-0 grid-cols-[minmax(6rem,1fr)_5rem] gap-2 md:min-w-52">
											<div>
												<label class="sr-only" for={`edit-price-${refuel.id}`}>Price</label>
												<input
													id={`edit-price-${refuel.id}`}
													name="fuelPrice"
													form={editFormId(refuel.id)}
													inputmode="decimal"
													value={editValue(refuel, 'fuelPrice')}
													placeholder="Optional"
													class="w-full border px-2 py-1.5"
												/>
											</div>
											<div>
												<label class="sr-only" for={`edit-currency-${refuel.id}`}>Currency</label>
												<select
													id={`edit-currency-${refuel.id}`}
													name="currency"
													form={editFormId(refuel.id)}
													value={editValue(refuel, 'currency')}
													class="w-full border px-2 py-1.5"
												>
													<option value="RON">RON</option>
													<option value="EUR">EUR</option>
													<option value="UAH">UAH</option>
												</select>
											</div>
										</div>
									</td>
									<td data-label="Volume" class="px-3 py-3">
										<label class="sr-only" for={`edit-volume-${refuel.id}`}>Volume in litres</label>
										<input
											id={`edit-volume-${refuel.id}`}
											name="volume"
											form={editFormId(refuel.id)}
											required={refuel.volume !== null}
											inputmode="decimal"
											value={editValue(refuel, 'volume')}
											placeholder={refuel.volume === null ? 'Unknown' : '0.00 L'}
											class="w-full min-w-0 border px-2 py-1.5 md:min-w-28"
										/>
									</td>
									<td data-label="Mileage" class="px-3 py-3">
										<label class="sr-only" for={`edit-mileage-${refuel.id}`}>Mileage</label>
										<input
											id={`edit-mileage-${refuel.id}`}
											name="mileage"
											form={editFormId(refuel.id)}
											type="number"
											required
											min={editingMileageBounds.minimum ?? '0'}
											max={editingMileageBounds.maximum ?? undefined}
											step="any"
											inputmode="decimal"
											value={editValue(refuel, 'mileage')}
											class="w-full min-w-0 border px-2 py-1.5 md:min-w-28"
										/>
										{#if editingMileageBounds.minimum || editingMileageBounds.maximum}
											<p class="mt-1 text-xs text-zinc-400">
												{editingMileageBounds.minimum ?? '0'}–{editingMileageBounds.maximum ?? '∞'} mi
											</p>
										{/if}
									</td>
									<td colspan="2" data-calculated="true" aria-label="Calculated after saving"></td>
									<td data-actions="true" class="px-3 py-3 text-right">
										<form
											id={editFormId(refuel.id)}
											method="POST"
											action="?/updateRefuel"
											class="flex justify-end gap-2"
										>
											<input type="hidden" name="refuelId" value={refuel.id} />
											<button
												type="submit"
												class="h-9 rounded-md bg-emerald-400 px-3 font-semibold !text-white hover:bg-emerald-500"
											>
												Save
											</button>
											<button
												type="button"
												onclick={stopEditing}
												class="h-9 rounded-md border border-zinc-700 px-3 font-semibold text-zinc-300 hover:border-zinc-500"
											>
												Cancel
											</button>
										</form>
									</td>
								</tr>
								{#if showUpdateFailure && updateFailure?.refuelId === refuel.id}
									<tr>
										<td colspan="8" class="bg-red-950/30 px-3 py-3 text-sm text-red-100">
											{updateFailure.error}
										</td>
									</tr>
								{/if}
							{:else}
								<tr>
									<td data-label="Date & time" class="px-3 py-3 text-zinc-300">
										{displayDateTime(refuel.occurredAt)}
									</td>
									<td data-label="Fuel" class="px-3 py-3 uppercase">{refuel.fuelType}</td>
									<td data-label="Price" class="px-3 py-3 font-mono">
										{refuel.fuelPrice ? `${refuel.fuelPrice} ${refuel.currency}` : '—'}
									</td>
									<td data-label="Volume" class="px-3 py-3 font-mono">
										{refuel.volume ? `${refuel.volume} L` : '—'}
									</td>
									<td data-label="Mileage" class="px-3 py-3 font-mono">{refuel.mileage}</td>
									<td data-label="Distance since refuel" class="px-3 py-3 font-mono">
										{refuel.distanceMiles !== null ? `${refuel.distanceMiles} mi` : '—'}
									</td>
									<td data-label="Consumption (L/100 km)" class="px-3 py-3 font-mono">
										{refuel.litersPer100Km ?? '—'}
									</td>
									<td data-actions="true" class="px-3 py-3 text-right">
										<button
											type="button"
											onclick={() => startEditing(refuel)}
											class="h-9 rounded-md border border-zinc-700 px-3 font-semibold text-zinc-200 transition hover:border-emerald-400 hover:text-emerald-200"
										>
											Edit
										</button>
									</td>
								</tr>
							{/if}
						{/each}
					{/if}
				</tbody>
			</table>
		</div>
	</section>
</AppPage>

<style>
	@media (max-width: 1149px) {
		.refuel-table,
		.refuel-table tbody {
			display: block;
			min-width: 0;
			width: 100%;
		}

		.refuel-table thead {
			display: none;
		}

		.refuel-table tbody {
			display: flex;
			flex-direction: column;
		}

		.refuel-table tbody > tr {
			display: flex;
			flex-wrap: wrap;
			gap: 0.75rem;
			padding: 0.75rem;
		}

		.refuel-table tbody > tr > td {
			display: flex;
			min-width: 0;
			flex: 1 1 calc(50% - 0.375rem);
			flex-direction: column;
			padding: 0;
			text-align: left;
		}

		.refuel-table tbody > tr.form-row > td[data-label],
		.refuel-table tbody > tr > td[data-actions],
		.refuel-table tbody > tr > td[colspan] {
			flex-basis: 100%;
		}

		.refuel-table tbody > tr > td[data-actions] {
			align-items: flex-end;
		}

		.refuel-table tbody > tr > td[data-calculated] {
			display: none;
		}

		.refuel-table tbody > tr:not(.form-row) > td[data-label]::before {
			content: attr(data-label);
			margin-bottom: 0.25rem;
			font-family: var(--font-sans);
			font-size: 0.75rem;
			color: var(--color-zinc-400);
			text-transform: none;
		}

		.refuel-table tbody > tr > td[colspan] {
			padding: 0.625rem 0.75rem;
		}
	}

	@media (min-width: 1150px) {
		.refuel-table {
			min-width: 66rem;
		}

		.refuel-table th:last-child,
		.refuel-table td[data-actions] {
			position: sticky;
			right: 0;
			z-index: 1;
			background-color: var(--app-surface-solid);
			box-shadow: -1px 0 0 var(--app-border);
		}

		.refuel-table thead,
		.refuel-table th:last-child {
			background-color: #f4f3ef;
		}
	}
</style>
