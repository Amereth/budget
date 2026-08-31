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
	let editingRefuelId = $state<number | null>(initialFailedUpdate?.refuelId ?? null)
	let editingOccurredAt = $state(initialFailedUpdate?.values.occurredAt ?? '')
	let showUpdateFailure = $state(initialFailedUpdate !== null)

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
	}

	function stopEditing() {
		showUpdateFailure = false
		editingRefuelId = null
		editingOccurredAt = ''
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
	{/if}

	<section
		class="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900/80 shadow-xl shadow-black/20"
	>
		<div class="border-b border-zinc-800 px-5 py-4"><h2>Refuel history</h2></div>
		<div>
			<table class="refuel-table w-full text-left text-sm">
				<thead class="bg-zinc-800/70 text-zinc-300">
					<tr>
						<th class="px-5 py-3 font-medium">Date & time</th>
						<th class="px-5 py-3 font-medium">Fuel</th>
						<th class="px-5 py-3 font-medium">Price</th>
						<th class="px-5 py-3 font-medium">Volume</th>
						<th class="px-5 py-3 font-medium">Mileage</th>
						<th class="px-5 py-3 text-right font-medium">
							<span class="sr-only">Actions</span>
						</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-zinc-800">
					{#if data.car}
						<tr class="form-row bg-zinc-950/30 align-top">
							<td data-label="Date & time" class="px-3 py-3">
								<label class="sr-only" for="create-occurred-at">Date and time</label>
								<div
									class="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-2 md:min-w-72 md:grid-cols-[minmax(11rem,1fr)_auto]"
								>
									<input
										id="create-occurred-at"
										name="occurredAt"
										form="create-refuel"
										type="datetime-local"
										bind:value={occurredAt}
										class="w-full border px-2 py-1.5"
									/>
									<button
										type="button"
										aria-label="Clear date and time"
										title="Clear date and time"
										onclick={() => (occurredAt = '')}
										class="h-9 rounded-md border border-zinc-700 px-3 font-semibold text-zinc-300 hover:border-zinc-500"
									>
										X
									</button>
								</div>
							</td>
							<td data-label="Fuel" class="px-3 py-3">
								<label class="sr-only" for="create-fuel-type">Fuel type</label>
								<select
									id="create-fuel-type"
									name="fuelType"
									form="create-refuel"
									class="w-full min-w-0 border px-2 py-1.5 md:min-w-28"
								>
									<option value="lpg">LPG</option>
									<option value="benzine">Benzine</option>
								</select>
							</td>
							<td data-label="Price" class="px-3 py-3">
								<div class="grid min-w-0 grid-cols-[minmax(6rem,1fr)_5rem] gap-2 md:min-w-52">
									<div>
										<label class="sr-only" for="create-fuel-price">Price</label>
										<input
											id="create-fuel-price"
											name="fuelPrice"
											form="create-refuel"
											inputmode="decimal"
											placeholder="Optional"
											class="w-full border px-2 py-1.5"
										/>
									</div>
									<div>
										<label class="sr-only" for="create-currency">Currency</label>
										<select
											id="create-currency"
											name="currency"
											form="create-refuel"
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
								<label class="sr-only" for="create-volume">Volume in litres</label>
								<input
									id="create-volume"
									name="volume"
									form="create-refuel"
									required
									inputmode="decimal"
									placeholder="0.00 L"
									class="w-full min-w-0 border px-2 py-1.5 md:min-w-28"
								/>
							</td>
							<td data-label="Mileage" class="px-3 py-3">
								<label class="sr-only" for="create-mileage">Mileage</label>
								<input
									id="create-mileage"
									name="mileage"
									form="create-refuel"
									type="number"
									required
									min={data.minimumMileage ?? '0'}
									step="any"
									inputmode="decimal"
									placeholder={data.minimumMileage ?? '123456'}
									class="w-full min-w-0 border px-2 py-1.5 md:min-w-28"
								/>
								{#if data.minimumMileage}
									<p class="mt-1 text-xs text-zinc-400">min {data.minimumMileage} mi</p>
								{/if}
							</td>
							<td data-actions="true" class="px-3 py-3 text-right">
								<form id="create-refuel" method="POST" action="?/createRefuel">
									<button
										type="submit"
										class="h-9 whitespace-nowrap rounded-md bg-emerald-500 px-3 font-semibold !text-white hover:bg-emerald-600"
									>
										Add refuel
									</button>
								</form>
							</td>
						</tr>
						{#if form?.action === 'createRefuel' && form.error}
							<tr>
								<td colspan="6" class="bg-red-950/30 px-5 py-3 text-sm text-red-100">
									{form.error}
								</td>
							</tr>
						{/if}
					{/if}
					{#if data.refuels.length === 0}
						<tr>
							<td colspan="6" class="px-5 py-8 text-center text-sm text-zinc-400">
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
											value={editValue(refuel, 'fuelType')}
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
										<td colspan="6" class="bg-red-950/30 px-5 py-3 text-sm text-red-100">
											{updateFailure.error}
										</td>
									</tr>
								{/if}
							{:else}
								<tr>
									<td data-label="Date & time" class="px-5 py-3 text-zinc-300">
										{displayDateTime(refuel.occurredAt)}
									</td>
									<td data-label="Fuel" class="px-5 py-3 uppercase">{refuel.fuelType}</td>
									<td data-label="Price" class="px-5 py-3 font-mono">
										{refuel.fuelPrice ? `${refuel.fuelPrice} ${refuel.currency}` : '—'}
									</td>
									<td data-label="Volume" class="px-5 py-3 font-mono">
										{refuel.volume ? `${refuel.volume} L` : '—'}
									</td>
									<td data-label="Mileage" class="px-5 py-3 font-mono">{refuel.mileage}</td>
									<td data-actions="true" class="px-5 py-3 text-right">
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

		.refuel-table tbody > tr > td[colspan] {
			padding: 0.625rem 0.75rem;
		}
	}

	@media (min-width: 1150px) {
		.refuel-table {
			min-width: 67rem;
		}
	}
</style>
