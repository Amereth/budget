<script lang="ts">
	import { enhance } from '$app/forms'
	import AppPage from '$lib/AppPage.svelte'
	import AppPageHeader from '$lib/AppPageHeader.svelte'
	import {
		findTransitionWindow,
		getFuelHistory,
		getFuelPriceFromPerLitre,
		getFuelPricePerLitre,
		getMileageBounds,
		getTransitionWindows,
		type FuelContext,
		type FuelCostPerKm
	} from '$lib/refuel'
	import Pencil from 'lucide-svelte/icons/pencil'
	import Trash2 from 'lucide-svelte/icons/trash-2'
	import { onMount } from 'svelte'

	import type { ActionData, PageData } from './$types'

	type Refuel = PageData['refuels'][number]
	type Transition = PageData['transitions'][number]
	type EditableField = 'fuelType' | 'fuelPrice' | 'volume' | 'currency' | 'occurredAt' | 'mileage'
	type UpdateValues = Record<EditableField, string>
	type UpdateFailure = {
		refuelId: number
		error: string
		values: UpdateValues
	}
	type TransitionUpdateFailure = { transitionId: number; error: string; mileage: string }
	type RefuelDraft = {
		occurredAt: string
		fuelType: string
		fuelPrice: string
		fuelPricePerLitre: string
		currency: string
		volume: string
		mileage: string
	}
	type DraftName = 'refuel' | 'transition' | 'bulk'

	let { data, form }: { data: PageData; form?: ActionData } = $props()
	const initialFailedUpdate = (() => getUpdateFailure(form))()
	const updateFailure = $derived(getUpdateFailure(form))
	const initialFailedTransitionUpdate = (() => getTransitionUpdateFailure(form))()
	const transitionUpdateFailure = $derived(getTransitionUpdateFailure(form))
	let refuelDraft = $state<RefuelDraft>(emptyRefuelDraft(''))
	let hasRefuelDraft = false
	let refuelDialog: HTMLDialogElement | undefined = $state()
	let refuelError = $state('')
	let refuelPending = $state(false)
	let transitionDialog: HTMLDialogElement | undefined = $state()
	let transitionMileage = $state('')
	let transitionError = $state('')
	let transitionPending = $state(false)
	let notice = $state('')
	let editingRefuelId = $state<number | null>(initialFailedUpdate?.refuelId ?? null)
	let editingOccurredAt = $state(initialFailedUpdate?.values.occurredAt ?? '')
	let editingFuelType = $state(initialFailedUpdate?.values.fuelType ?? '')
	let showUpdateFailure = $state(initialFailedUpdate !== null)
	let editingTransitionId = $state<number | null>(initialFailedTransitionUpdate?.transitionId ?? null)
	let showTransitionUpdateFailure = $state(initialFailedTransitionUpdate !== null)
	let deletingRefuelId = $state<number | null>(null)
	let deletingTransitionId = $state<number | null>(null)
	let bulkDialog: HTMLDialogElement | undefined = $state()
	let bulkJson = $state('')
	let bulkError = $state('')
	let bulkPending = $state(false)
	const bulkExample = JSON.stringify([
		{
			fuelType: 'lpg',
			occurredAt: '2026-09-30T12:00',
			volume: '35.5',
			mileage: '123456',
			fuelPrice: '122.48',
			currency: 'RON'
		}
	], null, 2)

	// The price typed first drives the other one; clearing it unlocks both fields.
	const fuelPriceSource = $derived(
		refuelDraft.fuelPrice.trim() ? 'total' : refuelDraft.fuelPricePerLitre.trim() ? 'perLitre' : null
	)

	const lpgMinimumDateTime = $derived(
		data.car?.lpgInstalledOn ? `${data.car.lpgInstalledOn}T00:00` : undefined
	)

	const mileageBounds = $derived(
		refuelDraft.occurredAt
			? getMileageBounds(data.refuels, refuelDraft.occurredAt)
			: { minimum: null, maximum: null }
	)
	const editingMileageBounds = $derived(
		editingRefuelId === null || !editingOccurredAt
			? { minimum: null, maximum: null }
			: getMileageBounds(data.refuels, editingOccurredAt, editingRefuelId)
	)

	const fuelContext = $derived<FuelContext>({
		lpgInstalledOn: data.car?.lpgInstalledOn,
		lpgInstalledMileage: data.car?.lpgInstalledMileage,
		transitions: data.transitions
	})
	const history = $derived(getFuelHistory(data.refuels, data.transitions))
	// New transitions normally follow the latest LPG refuel.
	const latestTransitionWindow = $derived(getTransitionWindows(data.refuels, fuelContext).at(-1) ?? null)
	const editingTransitionWindow = $derived.by(() => {
		const transition = data.transitions.find((transition) => transition.id === editingTransitionId)
		if (!transition) return null
		return findTransitionWindow(getTransitionWindows(data.refuels, fuelContext, transition.id), transition.mileage)
	})

	onMount(() => {
		const savedRefuel = readDraft('refuel')
		refuelDraft = { ...emptyRefuelDraft(localNow()), ...savedRefuel }
		hasRefuelDraft = savedRefuel !== null
		transitionMileage = readDraft('transition')?.mileage ?? ''
		bulkJson = readDraft('bulk')?.json ?? ''
	})

	const lowerBoundTitle = 'Lower bound: a fuel burned over this distance has no priced refill covering it yet'

	function localNow() {
		const now = new Date()
		return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
	}

	function emptyRefuelDraft(occurredAt: string): RefuelDraft {
		return {
			occurredAt,
			fuelType: 'lpg',
			fuelPrice: '',
			fuelPricePerLitre: '',
			currency: 'RON',
			volume: '',
			mileage: ''
		}
	}

	// Drafts live in this browser until they are submitted or reset, one set per car.
	function draftKey(name: DraftName) {
		return `auto-fuel-draft:${data.car?.id ?? 'none'}:${name}`
	}

	function readDraft(name: DraftName): Record<string, string> | null {
		try {
			const parsed: unknown = JSON.parse(localStorage.getItem(draftKey(name)) ?? 'null')
			if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
			return Object.fromEntries(
				Object.entries(parsed).filter((entry): entry is [string, string] => typeof entry[1] === 'string')
			)
		} catch {
			return null
		}
	}

	function writeDraft(name: DraftName, value: Record<string, string>) {
		try {
			localStorage.setItem(draftKey(name), JSON.stringify(value))
		} catch {
			// Storage can be full or blocked; the form still works without a draft.
		}
	}

	function removeDraft(name: DraftName) {
		try {
			localStorage.removeItem(draftKey(name))
		} catch {
			// See writeDraft.
		}
	}

	function saveRefuelDraft() {
		writeDraft('refuel', $state.snapshot(refuelDraft))
		hasRefuelDraft = true
	}

	function resetRefuelDraft() {
		refuelDraft = emptyRefuelDraft(localNow())
		hasRefuelDraft = false
		refuelError = ''
		removeDraft('refuel')
	}

	function resetTransitionDraft() {
		transitionMileage = ''
		transitionError = ''
		removeDraft('transition')
	}

	function resetBulkDraft() {
		bulkJson = ''
		bulkError = ''
		removeDraft('bulk')
	}

	function openRefuelDialog() {
		notice = ''
		// Without a draft, the date starts at the moment the dialog opens.
		if (!hasRefuelDraft) refuelDraft = emptyRefuelDraft(localNow())
		refuelError = ''
		refuelDialog?.showModal()
	}

	function actionMessage(result: { type: string; data?: Record<string, unknown> }, fallback: string) {
		return typeof result.data?.error === 'string' ? result.data.error : fallback
	}

	function displayCostPerKm(cost: FuelCostPerKm | null) {
		if (!cost) return '—'
		return cost.complete ? cost.eurPerKm : `≥ ${cost.eurPerKm}`
	}

	function displayDateTime(value: string) {
		const [datePart, timePart] = value.split('T')
		return `${datePart} ${timePart}`
	}

	function startEditing(refuel: Refuel) {
		stopEditingTransition()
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

	function startEditingTransition(transition: Transition) {
		stopEditing()
		showTransitionUpdateFailure = false
		editingTransitionId = transition.id
	}

	function stopEditingTransition() {
		showTransitionUpdateFailure = false
		editingTransitionId = null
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

	function editTransitionMileage(transition: Transition) {
		if (showTransitionUpdateFailure && transitionUpdateFailure?.transitionId === transition.id) {
			return transitionUpdateFailure.mileage
		}
		return transition.mileage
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

	function getTransitionUpdateFailure(actionData: ActionData | undefined): TransitionUpdateFailure | null {
		if (!actionData) return null

		const candidate = actionData as Record<string, unknown>
		const values = candidate.values as Record<string, unknown> | null | undefined
		if (
			candidate.action !== 'updateTransition' ||
			typeof candidate.transitionId !== 'number' ||
			typeof candidate.error !== 'string' ||
			typeof values?.mileage !== 'string'
		) {
			return null
		}

		return { transitionId: candidate.transitionId, error: candidate.error, mileage: values.mileage }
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
		<section
			aria-label="Add fuel entries"
			class="flex flex-wrap items-center gap-3 rounded-lg border border-zinc-800 bg-zinc-900/80 p-4 shadow-xl shadow-black/20"
		>
			<button
				type="button"
				aria-haspopup="dialog"
				onclick={openRefuelDialog}
				class="rounded-md bg-emerald-500 px-4 py-2 text-sm font-semibold !text-white hover:bg-emerald-600"
			>
				Add refuel
			</button>
			<button
				type="button"
				aria-haspopup="dialog"
				onclick={() => {
					notice = ''
					transitionError = ''
					transitionDialog?.showModal()
				}}
				class="rounded-md border border-zinc-700 px-3 py-2 text-sm font-semibold text-zinc-200 transition hover:border-amber-500 hover:text-amber-800"
			>
				Transitioned to benzine
			</button>
			<button
				type="button"
				aria-haspopup="dialog"
				onclick={() => {
					notice = ''
					bulkError = ''
					bulkDialog?.showModal()
				}}
				class="rounded-md border border-zinc-700 px-3 py-2 text-sm font-semibold text-zinc-200 transition hover:border-emerald-400 hover:text-emerald-200"
			>
				Add in bulk
			</button>
			{#if notice}
				<p role="status" class="rounded-md border border-emerald-500/40 bg-emerald-950/50 px-3 py-2 text-sm text-emerald-700">
					{notice}
				</p>
			{/if}
		</section>

		<dialog
			bind:this={refuelDialog}
			aria-labelledby="add-refuel-title"
			oncancel={(event) => {
				if (refuelPending) event.preventDefault()
			}}
			class="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-lg border border-zinc-800 bg-[var(--app-surface-solid)] p-0 text-zinc-100 shadow-xl backdrop:bg-black/50"
		>
			<form
				method="POST"
				action="?/createRefuel"
				class="p-5"
				oninput={saveRefuelDraft}
				onchange={saveRefuelDraft}
				use:enhance={({ cancel }) => {
					if (refuelPending) {
						cancel()
						return
					}
					refuelPending = true
					refuelError = ''
					return async ({ result, update }) => {
						try {
							if (result.type === 'failure') {
								refuelError = actionMessage(result, 'The refuel could not be saved.')
								return
							}
							if (result.type === 'error') {
								refuelError = 'Could not confirm the refuel was saved. Check the refuel history before retrying.'
								return
							}
							if (result.type === 'success') {
								resetRefuelDraft()
								refuelDialog?.close()
								notice = 'Refuel saved.'
							}
							await update({ reset: false })
						} finally {
							refuelPending = false
						}
					}
				}}
			>
				<h2 id="add-refuel-title">Add refuel</h2>

				{#if refuelError}
					<p role="alert" class="mt-4 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
						{refuelError}
					</p>
				{/if}

				<div class="mt-4 grid gap-4 sm:grid-cols-2">
					<div class="min-w-0">
						<label class="mb-2 block text-sm font-medium text-zinc-200" for="create-occurred-at">
							Date and time
						</label>
						<div class="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
							<input
								id="create-occurred-at"
								name="occurredAt"
								type="datetime-local"
								min={refuelDraft.fuelType === 'lpg' ? lpgMinimumDateTime : undefined}
								bind:value={refuelDraft.occurredAt}
								class="w-full min-w-0 border px-3 py-2"
							/>
							<button
								type="button"
								aria-label="Clear date and time"
								title="Clear date and time"
								onclick={() => {
									refuelDraft.occurredAt = ''
									saveRefuelDraft()
								}}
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
						<select id="create-fuel-type" name="fuelType" bind:value={refuelDraft.fuelType} class="w-full min-w-0 border px-3 py-2">
							<option value="lpg">LPG</option>
							<option value="benzine">Benzine</option>
						</select>
					</div>
					<div class="grid min-w-0 grid-cols-[minmax(0,1fr)_5.5rem] gap-2">
						<div class="min-w-0">
							<label class="mb-2 block text-sm font-medium text-zinc-200" for="create-fuel-price">
								Total price
							</label>
							<input
								id="create-fuel-price"
								name="fuelPrice"
								inputmode="decimal"
								value={fuelPriceSource === 'perLitre'
									? (getFuelPriceFromPerLitre(refuelDraft.fuelPricePerLitre, refuelDraft.volume) ?? '')
									: refuelDraft.fuelPrice}
								oninput={(event) => (refuelDraft.fuelPrice = event.currentTarget.value)}
								disabled={fuelPriceSource === 'perLitre'}
								placeholder={fuelPriceSource === 'perLitre' ? 'Needs volume' : 'Optional'}
								class="w-full min-w-0 border px-3 py-2 disabled:cursor-not-allowed disabled:opacity-60"
							/>
						</div>
						<div>
							<label class="mb-2 block text-sm font-medium text-zinc-200" for="create-currency">
								Currency
							</label>
							<select id="create-currency" name="currency" bind:value={refuelDraft.currency} class="w-full border px-3 py-2">
								<option value="RON">RON</option>
								<option value="EUR">EUR</option>
								<option value="UAH">UAH</option>
								<option value="TRY">TRY</option>
							</select>
						</div>
					</div>
					<div class="min-w-0">
						<label class="mb-2 block text-sm font-medium text-zinc-200" for="create-fuel-price-per-litre">
							Price per litre
						</label>
						<input
							id="create-fuel-price-per-litre"
							name="fuelPricePerLitre"
							inputmode="decimal"
							value={fuelPriceSource === 'total'
								? (getFuelPricePerLitre(refuelDraft.fuelPrice, refuelDraft.volume) ?? '')
								: refuelDraft.fuelPricePerLitre}
							oninput={(event) => (refuelDraft.fuelPricePerLitre = event.currentTarget.value)}
							disabled={fuelPriceSource === 'total'}
							placeholder={fuelPriceSource === 'total' ? 'Needs volume' : 'Optional'}
							class="w-full min-w-0 border px-3 py-2 disabled:cursor-not-allowed disabled:opacity-60"
						/>
					</div>
					<div class="min-w-0">
						<label class="mb-2 block text-sm font-medium text-zinc-200" for="create-volume">
							Volume in litres
						</label>
						<input
							id="create-volume"
							name="volume"
							bind:value={refuelDraft.volume}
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
							value={refuelDraft.mileage}
							oninput={(event) => (refuelDraft.mileage = event.currentTarget.value)}
							placeholder={mileageBounds.minimum ?? mileageBounds.maximum ?? '123456'}
							class="w-full min-w-0 border px-3 py-2"
						/>
						{#if mileageBounds.minimum || mileageBounds.maximum}
							<p class="mt-1 text-xs text-zinc-400">
								{mileageBounds.minimum ?? '0'}–{mileageBounds.maximum ?? '∞'} mi
							</p>
						{/if}
					</div>
				</div>

				<div class="mt-5 flex flex-wrap justify-between gap-2">
					<button
						type="button"
						onclick={resetRefuelDraft}
						disabled={refuelPending}
						class="rounded-md border border-zinc-700 px-4 py-2 text-sm font-semibold text-zinc-300 hover:border-zinc-500 disabled:opacity-70"
					>
						Reset
					</button>
					<div class="flex gap-2">
						<button
							type="button"
							onclick={() => refuelDialog?.close()}
							disabled={refuelPending}
							class="rounded-md border border-zinc-700 px-4 py-2 text-sm font-semibold disabled:opacity-70"
						>
							Cancel
						</button>
						<button
							type="submit"
							disabled={refuelPending}
							class="rounded-md bg-emerald-500 px-4 py-2 text-sm font-semibold !text-white hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-70"
						>
							{refuelPending ? 'Adding…' : 'Add refuel'}
						</button>
					</div>
				</div>
			</form>
		</dialog>

		<dialog
			bind:this={transitionDialog}
			aria-labelledby="transition-title"
			aria-describedby="transition-description"
			oncancel={(event) => {
				if (transitionPending) event.preventDefault()
			}}
			class="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-lg border border-zinc-800 bg-[var(--app-surface-solid)] p-0 text-zinc-100 shadow-xl backdrop:bg-black/50"
		>
			<form
				method="POST"
				action="?/createTransition"
				class="p-5"
				use:enhance={({ cancel }) => {
					if (transitionPending) {
						cancel()
						return
					}
					transitionPending = true
					transitionError = ''
					return async ({ result, update }) => {
						try {
							if (result.type === 'failure') {
								transitionError = actionMessage(result, 'The transition could not be saved.')
								return
							}
							if (result.type === 'error') {
								transitionError = 'Could not confirm the transition was saved. Check the refuel history before retrying.'
								return
							}
							if (result.type === 'success') {
								resetTransitionDraft()
								transitionDialog?.close()
								notice = 'Transition to benzine saved.'
							}
							await update({ reset: false })
						} finally {
							transitionPending = false
						}
					}
				}}
			>
				<h2 id="transition-title">Transitioned to benzine</h2>
				<p id="transition-description" class="mt-2 text-sm text-zinc-400">
					The mileage where LPG ran out. Until the next LPG refuel the car runs on benzine only, and
					those miles are left out of LPG consumption.
				</p>

				{#if transitionError}
					<p role="alert" class="mt-4 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
						{transitionError}
					</p>
				{/if}

				<label class="mb-2 mt-4 block text-sm font-medium text-zinc-200" for="transition-mileage">Mileage</label>
				<input
					id="transition-mileage"
					name="mileage"
					type="number"
					required
					min="0"
					step="any"
					inputmode="decimal"
					value={transitionMileage}
					oninput={(event) => {
						transitionMileage = event.currentTarget.value
						writeDraft('transition', { mileage: transitionMileage })
					}}
					aria-describedby="transition-mileage-hint"
					class="w-full min-w-0 border px-3 py-2"
				/>
				<p id="transition-mileage-hint" class="mt-1 text-xs text-zinc-400">
					{#if !latestTransitionWindow}
						Add an LPG refuel first: a transition to benzine follows an LPG refuel.
					{:else}
						Between two LPG refuels, or above the last one at {latestTransitionWindow.after} mi{#if latestTransitionWindow.occupiedBy}, where
							the car is already on benzine from {latestTransitionWindow.occupiedBy} mi{/if}.
					{/if}
				</p>

				<div class="mt-5 flex flex-wrap justify-between gap-2">
					<button
						type="button"
						onclick={resetTransitionDraft}
						disabled={transitionPending}
						class="rounded-md border border-zinc-700 px-4 py-2 text-sm font-semibold text-zinc-300 hover:border-zinc-500 disabled:opacity-70"
					>
						Reset
					</button>
					<div class="flex gap-2">
						<button
							type="button"
							onclick={() => transitionDialog?.close()}
							disabled={transitionPending}
							class="rounded-md border border-zinc-700 px-4 py-2 text-sm font-semibold disabled:opacity-70"
						>
							Cancel
						</button>
						<button
							type="submit"
							disabled={transitionPending || !transitionMileage.trim()}
							class="rounded-md bg-emerald-500 px-4 py-2 text-sm font-semibold !text-white hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-70"
						>
							{transitionPending ? 'Saving…' : 'Save'}
						</button>
					</div>
				</div>
			</form>
		</dialog>

		<dialog
			bind:this={bulkDialog}
			aria-labelledby="bulk-refuels-title"
			aria-describedby="bulk-refuels-description"
			oncancel={(event) => {
				if (bulkPending) event.preventDefault()
			}}
			class="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-lg border border-zinc-800 bg-[var(--app-surface-solid)] p-0 text-zinc-100 shadow-xl backdrop:bg-black/50"
		>
			<form
				method="POST"
				action="?/bulkCreateRefuels"
				class="p-5"
				use:enhance={({ cancel }) => {
					if (bulkPending) {
						cancel()
						return
					}
					bulkPending = true
					bulkError = ''
					return async ({ result, update }) => {
						try {
							if (result.type === 'failure') {
								bulkError = actionMessage(result, 'The import failed. No refuels were added.')
								return
							}
							if (result.type === 'error') {
								bulkError = 'Could not confirm the import. Check the refuel history before retrying.'
								return
							}
							if (result.type === 'success') {
								resetBulkDraft()
								bulkDialog?.close()
								notice = typeof result.data?.success === 'string' ? result.data.success : 'Refuels added.'
							}
							await update({ reset: false })
						} finally {
							bulkPending = false
						}
					}
				}}
			>
				<h2 id="bulk-refuels-title">Add refuels in bulk</h2>
				<p id="bulk-refuels-description" class="mt-2 text-sm text-zinc-400">
					Paste a JSON array of refuel objects. All entries are saved together; if one fails,
					none are added.
				</p>
				<p id="bulk-refuels-format" class="mt-3 text-sm text-zinc-400">
					Required: <code>fuelType</code> (lpg or benzine), <code>occurredAt</code>
					(YYYY-MM-DDTHH:mm, local time), <code>volume</code> (litres), and <code>mileage</code>
					(miles). Optional: <code>fuelPrice</code> (total paid) and <code>currency</code> (RON, EUR, UAH, or TRY;
					defaults to RON). Amounts can be numbers or quoted decimal strings.
				</p>
				<label for="bulk-refuels-json" class="mb-2 mt-4 block text-sm font-medium">Refuels JSON</label>
				<textarea
					id="bulk-refuels-json"
					name="json"
					bind:value={bulkJson}
					oninput={() => writeDraft('bulk', { json: bulkJson })}
					placeholder={bulkExample}
					required
					readonly={bulkPending}
					rows="12"
					spellcheck="false"
					aria-describedby={bulkError ? 'bulk-refuels-format bulk-refuels-error' : 'bulk-refuels-format'}
					aria-invalid={bulkError ? true : undefined}
					class="w-full resize-y border px-3 py-2 font-mono text-sm"
				></textarea>
				{#if bulkError}
					<p id="bulk-refuels-error" role="alert" class="mt-3 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
						{bulkError}
					</p>
				{/if}
				<div class="mt-4 flex flex-wrap justify-between gap-2">
					<button
						type="button"
						onclick={resetBulkDraft}
						disabled={bulkPending}
						class="rounded-md border border-zinc-700 px-4 py-2 text-sm font-semibold text-zinc-300 hover:border-zinc-500 disabled:opacity-70"
					>
						Reset
					</button>
					<div class="flex gap-2">
						<button
							type="button"
							onclick={() => bulkDialog?.close()}
							disabled={bulkPending}
							class="rounded-md border border-zinc-700 px-4 py-2 text-sm font-semibold disabled:opacity-70"
						>
							Cancel
						</button>
						<button
							type="submit"
							disabled={bulkPending || !bulkJson.trim()}
							class="rounded-md bg-emerald-500 px-4 py-2 text-sm font-semibold !text-white hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-70"
						>
							{bulkPending ? 'Adding…' : 'Add refuels'}
						</button>
					</div>
				</div>
			</form>
		</dialog>
	{/if}

	{#if data.car}
		<section
			aria-labelledby="consumption-summary-title"
			class="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900/80 shadow-xl shadow-black/20"
		>
			<div class="border-b border-zinc-800 px-5 py-4">
				<h2 id="consumption-summary-title">Average fuel consumption</h2>
				<p class="mt-1 text-sm text-zinc-400">
					Litres per 100 km in each driving mode, and the cost of both fuels per km, by refuel year.
				</p>
				{#if data.exchangeRatesUnavailable}
					<p role="status" class="mt-2 text-sm text-amber-700">
						Exchange rates could not be loaded, so some EUR costs are missing. Reload to try again.
					</p>
				{/if}
			</div>
			<div class="overflow-x-auto">
				<table class="w-full text-left text-sm" aria-labelledby="consumption-summary-title">
					<thead class="bg-zinc-800/70 text-zinc-300">
						<tr>
							<th scope="col" rowspan="2" class="px-3 py-3 align-bottom font-medium">Year</th>
							<th scope="colgroup" colspan="2" class="border-b border-zinc-700 px-3 pt-3 pb-1 text-center font-medium">
								LPG + benzine
							</th>
							<th scope="col" class="border-b border-zinc-700 px-3 pt-3 pb-1 text-center font-medium">Benzine only</th>
							<th
								scope="col"
								rowspan="2"
								class="px-3 py-3 text-right align-bottom font-medium"
								title="Cost of all fuel burned per km, in EUR"
							>
								EUR / km
							</th>
						</tr>
						<tr>
							<th scope="col" class="px-3 pt-1 pb-3 text-right font-medium">LPG</th>
							<th scope="col" class="px-3 pt-1 pb-3 text-right font-medium">Benzine</th>
							<th scope="col" class="px-3 pt-1 pb-3 text-right font-medium">Benzine</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-zinc-800">
						{#snippet averageCells(averages: PageData['consumptionSummary']['allTime'])}
							<td class="px-3 py-3 text-right font-mono">{averages.lpgMode.lpg ?? '—'}</td>
							<td class="px-3 py-3 text-right font-mono">
								{averages.lpgMode.benzine ?? '—'}
								{#if averages.lpgMode.measuredBenzineShare !== null}
									<span
										class="block text-xs font-normal text-zinc-400"
										title={`Measured from benzine refuels: ${averages.lpgMode.measuredBenzine} L/100 km`}
									>
										measured {averages.lpgMode.measuredBenzineShare}%
									</span>
								{/if}
							</td>
							<td class="px-3 py-3 text-right font-mono">{averages.benzineOnly ?? '—'}</td>
						{/snippet}
						<tr class="bg-zinc-950/30 font-semibold">
							<th scope="row" class="px-3 py-3">All time</th>
							{@render averageCells(data.consumptionSummary.allTime)}
							<td
								class="whitespace-nowrap px-3 py-3 text-right font-mono"
								title={data.costSummary.allTime?.complete === false ? lowerBoundTitle : undefined}
							>
								{displayCostPerKm(data.costSummary.allTime)}
							</td>
						</tr>
						{#each data.consumptionSummary.years as { year, averages } (year)}
							<tr>
								<th scope="row" class="px-3 py-3 font-medium">{year}</th>
								{@render averageCells(averages)}
								<td
									class="whitespace-nowrap px-3 py-3 text-right font-mono"
									title={data.costSummary.years[year]?.complete === false ? lowerBoundTitle : undefined}
								>
									{displayCostPerKm(data.costSummary.years[year] ?? null)}
								</td>
							</tr>
						{:else}
							<tr>
								<td colspan="5" class="px-3 py-6 text-center text-zinc-400">No refuels recorded yet.</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
			<p class="border-t border-zinc-800 px-5 py-3 text-xs text-zinc-400">
				Averages divide all litres refilled by the distance they covered, so they get more accurate
				the longer the distance; single refuels are rough when fills are partial. Each stretch counts
				toward the year of the refuel that ends it.
				{#if data.car.lpgInstalledMileage}
					The car runs on benzine only before LPG was installed at {data.car.lpgInstalledMileage} mi,
				{:else}
					The car runs on benzine only before its first LPG refuel,
				{/if}
				and from each transition to benzine until the next LPG refuel; otherwise it runs on LPG + benzine.
				LPG counts only miles driven on LPG + benzine, starting with the first LPG refuel
				{#if data.car.lpgInstalledOn}on or after {data.car.lpgInstalledOn}{/if}. Benzine only uses stretches
				between benzine refuels driven entirely on benzine.
				{#if data.car.lpgModeBenzineShare}
					Benzine on LPG + benzine is LPG × {data.car.lpgModeBenzineShare} ÷ (100 − {data.car.lpgModeBenzineShare}),
					from the car's benzine share; the measured share is shown below it.
				{:else}
					Benzine on LPG + benzine is measured from benzine refuels, charging benzine-only miles at the
					benzine-only rate; set a benzine share on the car to use a fixed split instead.
				{/if}
				EUR / km adds up both fuels burned over the same distance, each refill converted at the rate
				for its date (ECB; National Bank of Ukraine for UAH); LPG costs nothing on benzine-only miles.
				Refills without a price count at the same fuel's priced cost; ≥ marks a lower bound where a
				fuel has no priced refill covering part of the distance yet, such as benzine burned since its
				last refill. — means there is not enough data.
			</p>
		</section>
	{/if}

	<section
		class="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900/80 shadow-xl shadow-black/20"
	>
		<div class="border-b border-zinc-800 px-5 py-4"><h2>Refuel history</h2></div>
		{#if (form?.action === 'deleteRefuel' || form?.action === 'deleteTransition') && form.error}
			<p role="alert" class="mx-3 mt-3 rounded-md border border-red-500/40 bg-red-950/50 px-3 py-2 text-sm text-red-100">
				{form.error}
			</p>
		{/if}
		<div class="overflow-x-auto">
			<table class="refuel-table w-full text-left text-sm">
				<thead class="bg-zinc-800/70 text-zinc-300">
					<tr>
						<th class="w-[10.25rem] px-3 py-3 font-medium">Date & time</th>
						<th class="px-3 py-3 font-medium">Fuel</th>
						<th class="w-[7.5rem] px-3 py-3 font-medium">Total price</th>
						<th class="whitespace-nowrap px-3 py-3 font-medium" title="Total price divided by volume">Price / L</th>
						<th class="whitespace-nowrap px-3 py-3 font-medium">Volume, L</th>
						<th class="px-3 py-3 font-medium">Mileage</th>
						<th
							class="w-[11.5rem] px-3 py-3 font-medium"
							title="Miles since the previous refuel of the same fuel type. For LPG, only miles driven on LPG + benzine."
						>
							Distance since refuel
						</th>
						<th
							class="px-3 py-3 font-medium"
							title="Current refuel volume divided by the distance since the previous refuel of the same fuel type, converted to kilometers, times 100. Benzine refuels mix both driving modes."
						>
							Consumption <span class="whitespace-nowrap">(L/100 km)</span>
						</th>
						<th
							class="whitespace-nowrap px-3 py-3 font-medium"
							title="Cost of all fuel burned per km since the previous refuel of the same fuel type, in EUR"
						>
							EUR / km
						</th>
						<th class="px-3 py-3 text-right font-medium">
							<span class="sr-only">Actions</span>
						</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-zinc-800">
					{#if history.length === 0}
						<tr>
							<td colspan="10" class="px-3 py-8 text-center text-sm text-zinc-400">
								No refuels recorded yet.
							</td>
						</tr>
					{:else}
						{#each history as entry (entry.kind === 'refuel' ? `refuel-${entry.refuel.id}` : `transition-${entry.transition.id}`)}
							{#if entry.kind === 'transition'}
								{@const transition = entry.transition}
								{#if editingTransitionId === transition.id}
									<tr class="form-row transition-row align-top">
										<td data-empty="true"></td>
										<td colspan="4" class="px-3 py-3 font-medium text-amber-800">Transitioned to benzine</td>
										<td data-label="Mileage" class="px-3 py-3">
											<label class="sr-only" for={`edit-transition-mileage-${transition.id}`}>Mileage</label>
											<input
												id={`edit-transition-mileage-${transition.id}`}
												name="mileage"
												form={`edit-transition-${transition.id}`}
												type="number"
												required
												min="0"
												step="any"
												inputmode="decimal"
												value={editTransitionMileage(transition)}
												class="w-full min-w-0 border px-2 py-1.5 md:min-w-28"
											/>
											{#if editingTransitionWindow}
												<p class="mt-1 text-xs text-zinc-400">
													Above {editingTransitionWindow.after}{editingTransitionWindow.upTo ? `, up to ${editingTransitionWindow.upTo}` : ''} mi
												</p>
											{/if}
										</td>
										<td colspan="3" data-calculated="true" aria-label="Calculated after saving"></td>
										<td data-actions="true" class="px-3 py-3 text-right">
											<form
												id={`edit-transition-${transition.id}`}
												method="POST"
												action="?/updateTransition"
												class="flex justify-end gap-2"
											>
												<input type="hidden" name="transitionId" value={transition.id} />
												<button
													type="submit"
													class="h-9 rounded-md bg-emerald-400 px-3 font-semibold !text-white hover:bg-emerald-500"
												>
													Save
												</button>
												<button
													type="button"
													onclick={stopEditingTransition}
													class="h-9 rounded-md border border-zinc-700 px-3 font-semibold text-zinc-300 hover:border-zinc-500"
												>
													Cancel
												</button>
											</form>
										</td>
									</tr>
									{#if showTransitionUpdateFailure && transitionUpdateFailure?.transitionId === transition.id}
										<tr>
											<td colspan="10" class="bg-red-950/30 px-3 py-3 text-sm text-red-100">
												{transitionUpdateFailure.error}
											</td>
										</tr>
									{/if}
								{:else}
									<tr class="transition-row">
										<td data-empty="true"></td>
										<td colspan="4" class="px-3 py-3 font-medium text-amber-800">Transitioned to benzine</td>
										<td data-label="Mileage" class="px-3 py-3 font-mono">{transition.mileage}</td>
										<td data-label="Distance since refuel" class="px-3 py-3 font-mono">
											{transition.benzineOnlyMiles !== null ? `${transition.benzineOnlyMiles} mi on benzine` : '—'}
										</td>
										<td colspan="2" data-empty="true"></td>
										<td data-actions="true" class="px-3 py-3 text-right">
											<div class="flex justify-end gap-2">
												<button
													type="button"
													aria-label={`Edit transition to benzine at ${transition.mileage} mi`}
													title="Edit transition"
													onclick={() => startEditingTransition(transition)}
													class="grid h-9 w-9 place-items-center rounded-md border border-zinc-700 text-zinc-100 transition hover:border-emerald-400 hover:text-emerald-200 focus:outline-none focus:ring-4 focus:ring-emerald-400/30"
												>
													<Pencil class="h-4 w-4" aria-hidden="true" />
												</button>
												<form
													method="POST"
													action="?/deleteTransition"
													use:enhance={() => {
														deletingTransitionId = transition.id
														return async ({ update }) => {
															try {
																await update({ reset: false })
															} finally {
																deletingTransitionId = null
															}
														}
													}}
												>
													<input type="hidden" name="transitionId" value={transition.id} />
													<button
														type="submit"
														aria-label={`Delete transition to benzine at ${transition.mileage} mi`}
														title="Delete transition"
														disabled={deletingTransitionId !== null}
														class="grid h-9 min-w-9 place-items-center rounded-md border border-red-800/70 px-2.5 text-sm font-semibold text-red-200 transition hover:border-red-400 hover:text-red-100 focus:outline-none focus:ring-4 focus:ring-red-400/20 disabled:cursor-not-allowed disabled:opacity-70"
													>
														{#if deletingTransitionId === transition.id}
															Deleting
														{:else}
															<Trash2 class="h-4 w-4" aria-hidden="true" />
														{/if}
													</button>
												</form>
											</div>
										</td>
									</tr>
								{/if}
							{:else}
							{@const refuel = entry.refuel}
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
									<td data-label="Total price" class="px-3 py-3">
										<div class="grid min-w-0 grid-cols-[minmax(6rem,1fr)_5rem] gap-2 md:min-w-52">
											<div>
												<label class="sr-only" for={`edit-price-${refuel.id}`}>Total price</label>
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
													<option value="TRY">TRY</option>
												</select>
											</div>
										</div>
									</td>
									<td data-calculated="true" aria-label="Calculated after saving"></td>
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
									<td colspan="3" data-calculated="true" aria-label="Calculated after saving"></td>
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
										<td colspan="10" class="bg-red-950/30 px-3 py-3 text-sm text-red-100">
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
									<td data-label="Total price" class="px-3 py-3 font-mono">
										{refuel.fuelPrice ? `${refuel.fuelPrice} ${refuel.currency}` : '—'}
									</td>
									<td data-label="Price per litre" class="whitespace-nowrap px-3 py-3 font-mono">
										{refuel.pricePerLitre ? `${refuel.pricePerLitre} ${refuel.currency}` : '—'}
									</td>
									<td data-label="Volume, L" class="px-3 py-3 font-mono">
										{refuel.volume ?? '—'}
									</td>
									<td data-label="Mileage" class="px-3 py-3 font-mono">{refuel.mileage}</td>
									<td data-label="Distance since refuel" class="px-3 py-3 font-mono">
										{refuel.distanceMiles !== null ? `${refuel.distanceMiles} mi` : '—'}
									</td>
									<td data-label="Consumption (L/100 km)" class="px-3 py-3 font-mono">
										{refuel.litersPer100Km ?? '—'}
									</td>
									<td
										data-label="Fuel cost (EUR / km)"
										class="whitespace-nowrap px-3 py-3 font-mono"
										title={refuel.costPerKm?.complete === false ? lowerBoundTitle : undefined}
									>
										{displayCostPerKm(refuel.costPerKm)}
									</td>
									<td data-actions="true" class="px-3 py-3 text-right">
										<div class="flex justify-end gap-2">
											<button
												type="button"
												aria-label={`Edit refuel from ${displayDateTime(refuel.occurredAt)}`}
												title="Edit refuel"
												onclick={() => startEditing(refuel)}
												class="grid h-9 w-9 place-items-center rounded-md border border-zinc-700 text-zinc-100 transition hover:border-emerald-400 hover:text-emerald-200 focus:outline-none focus:ring-4 focus:ring-emerald-400/30"
											>
												<Pencil class="h-4 w-4" aria-hidden="true" />
											</button>
											<form
												method="POST"
												action="?/deleteRefuel"
												use:enhance={() => {
													deletingRefuelId = refuel.id
													return async ({ update }) => {
														try {
															await update({ reset: false })
														} finally {
															deletingRefuelId = null
														}
													}
												}}
											>
												<input type="hidden" name="refuelId" value={refuel.id} />
												<button
													type="submit"
													aria-label={`Delete refuel from ${displayDateTime(refuel.occurredAt)}`}
													title="Delete refuel"
													disabled={deletingRefuelId !== null}
													class="grid h-9 min-w-9 place-items-center rounded-md border border-red-800/70 px-2.5 text-sm font-semibold text-red-200 transition hover:border-red-400 hover:text-red-100 focus:outline-none focus:ring-4 focus:ring-red-400/20 disabled:cursor-not-allowed disabled:opacity-70"
												>
													{#if deletingRefuelId === refuel.id}
														Deleting
													{:else}
														<Trash2 class="h-4 w-4" aria-hidden="true" />
													{/if}
												</button>
											</form>
										</div>
									</td>
								</tr>
							{/if}
							{/if}
						{/each}
					{/if}
				</tbody>
			</table>
		</div>
	</section>
</AppPage>

<style>
	.refuel-table tbody > tr.transition-row {
		background-color: var(--app-row-highlight);
	}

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

		.refuel-table tbody > tr > td[data-calculated],
		.refuel-table tbody > tr > td[data-empty] {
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
			background-color: var(--app-surface-header);
		}
	}
</style>
