<script lang="ts">
	import AppPage from '$lib/AppPage.svelte'
	import AppPageHeader from '$lib/AppPageHeader.svelte'
	import { getMileageBounds } from '$lib/refuel'
	import { onMount } from 'svelte'

	import type { ActionData, PageData } from './$types'

	type Refuel = PageData['refuels'][number]
	type EditableField = 'fuelType' | 'fuelPrice' | 'currency' | 'occurredAt' | 'mileage'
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
		const fields: EditableField[] = ['fuelType', 'fuelPrice', 'currency', 'occurredAt', 'mileage']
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
			method="POST"
			action="?/createRefuel"
			class="rounded-lg border border-zinc-800 bg-zinc-900/80 p-5 shadow-xl shadow-black/20"
		>
			<h2>Заправка</h2>
			{#if form?.action === 'createRefuel' && form.error}<p
					class="mt-4 rounded-md border border-red-500/40 bg-red-950/50 px-3 py-2 text-sm text-red-100"
				>
					{form.error}
				</p>{:else if form?.action === 'createRefuel' && form.success}<p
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
					<span>Цена за литр</span>
					<input name="fuelPrice" inputmode="decimal" placeholder="0.00" class="border px-3 py-2" />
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
						type="number"
						required
						min={data.minimumMileage ?? '0'}
						step="any"
						inputmode="decimal"
						placeholder={data.minimumMileage ?? '123456'}
						class="border px-3 py-2"
					/>
					{#if data.minimumMileage}
						<span class="text-xs font-normal text-zinc-400">
							Must be at least {data.minimumMileage} miles.
						</span>
					{/if}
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
				<table class="w-full min-w-[64rem] text-left text-sm">
					<thead class="bg-zinc-800/70 text-zinc-300">
						<tr>
							<th class="px-5 py-3 font-medium">Date & time</th>
							<th class="px-5 py-3 font-medium">Fuel</th>
							<th class="px-5 py-3 font-medium">Price</th>
							<th class="px-5 py-3 font-medium">Mileage</th>
							<th class="px-5 py-3 text-right font-medium">
								<span class="sr-only">Actions</span>
							</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-zinc-800">
						{#each data.refuels as refuel}
							{#if editingRefuelId === refuel.id}
								<tr class="bg-zinc-950/30 align-top">
									<td class="px-3 py-3">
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
											class="w-full min-w-44 border px-2 py-1.5"
										/>
									</td>
									<td class="px-3 py-3">
										<label class="sr-only" for={`edit-fuel-${refuel.id}`}>Fuel type</label>
										<select
											id={`edit-fuel-${refuel.id}`}
											name="fuelType"
											form={editFormId(refuel.id)}
											value={editValue(refuel, 'fuelType')}
											class="w-full min-w-28 border px-2 py-1.5"
										>
											<option value="benzine">Benzine</option>
											<option value="lpg">LPG</option>
										</select>
									</td>
									<td class="px-3 py-3">
										<div class="grid min-w-52 grid-cols-[minmax(6rem,1fr)_5rem] gap-2">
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
									<td class="px-3 py-3">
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
											class="w-full min-w-28 border px-2 py-1.5"
										/>
										{#if editingMileageBounds.minimum || editingMileageBounds.maximum}
											<p class="mt-1 text-xs text-zinc-400">
												{editingMileageBounds.minimum ?? '0'}–{editingMileageBounds.maximum ?? '∞'} mi
											</p>
										{/if}
									</td>
									<td class="px-3 py-3 text-right">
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
										<td colspan="5" class="bg-red-950/30 px-5 py-3 text-sm text-red-100">
											{updateFailure.error}
										</td>
									</tr>
								{/if}
							{:else}
								<tr>
									<td class="px-5 py-3 text-zinc-300">{displayDateTime(refuel.occurredAt)}</td>
									<td class="px-5 py-3 uppercase">{refuel.fuelType}</td>
									<td class="px-5 py-3 font-mono">
										{refuel.fuelPrice ? `${refuel.fuelPrice} ${refuel.currency}` : '—'}
									</td>
									<td class="px-5 py-3 font-mono">{refuel.mileage}</td>
									<td class="px-5 py-3 text-right">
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
					</tbody>
				</table>
			</div>
		{/if}
	</section>
</AppPage>
