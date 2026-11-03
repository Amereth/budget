<script lang="ts">
	import AppNavigationLink from '$lib/AppNavigationLink.svelte'
	import AppPage from '$lib/AppPage.svelte'
	import AppPageHeader from '$lib/AppPageHeader.svelte'
	import MaintenancePartsEditor from '$lib/MaintenancePartsEditor.svelte'
	import RichText from '$lib/RichText.svelte'
	import Pencil from 'lucide-svelte/icons/pencil'
	import { onMount } from 'svelte'

	import type { ActionData, PageData } from './$types'

	type MaintenanceEvent = PageData['maintenance'][number]['event']
	type MaintenancePart = PageData['maintenance'][number]['parts'][number]
	type EditableField = 'carId' | 'occurredOn' | 'totalSpent' | 'currency' | 'description' | 'mileage'

	const partSuggestionsId = 'maintenance-part-options'

	let { data, form }: { data: PageData; form?: ActionData } = $props()
	const createForm = $derived(form?.action === 'createMaintenance' ? form : null)
	const updateForm = $derived(form?.action === 'updateMaintenance' ? form : null)
	// A failed save reloads the page; reopen that row with the submitted values.
	const initialFailedEventId = (() =>
		form?.action === 'updateMaintenance' && form.error ? (form.eventId ?? null) : null)()
	let editingEventId = $state<number | null>(initialFailedEventId)
	let showUpdateFailure = $state(initialFailedEventId !== null)
	// Failures that cannot be shown next to a row, e.g. the event was deleted meanwhile.
	const unmatchedUpdateError = $derived(
		updateForm?.error && !data.maintenance.some(({ event }) => event.id === updateForm.eventId)
			? updateForm.error
			: null
	)
	// Keeps the part filter applied after saving.
	const filterQuery = $derived(data.activePart ? `&part=${data.activePart.id}` : '')
	let today = $state('')

	onMount(() => {
		const now = new Date()
		today = new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
	})

	function carLabel(car: PageData['cars'][number]) {
		return `${car.model} · ${car.year}${car.registrationNumber ? ` · ${car.registrationNumber}` : ''}`
	}

	function startEditing(eventId: number) {
		showUpdateFailure = false
		editingEventId = eventId
	}

	function stopEditing() {
		showUpdateFailure = false
		editingEventId = null
	}

	function editFormId(eventId: number) {
		return `edit-maintenance-${eventId}`
	}

	function editValue(event: MaintenanceEvent, field: EditableField) {
		if (showUpdateFailure && updateForm?.eventId === event.id && updateForm.values) {
			return updateForm.values[field]
		}
		return String(event[field] ?? '')
	}

	function editParts(event: MaintenanceEvent, parts: MaintenancePart[]) {
		if (showUpdateFailure && updateForm?.eventId === event.id && updateForm.values) {
			return updateForm.values.parts
		}
		return parts.map((part) => ({
			name: part.name,
			price: part.price ?? '',
			description: part.description ?? ''
		}))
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
			action={`?/createMaintenance${filterQuery}`}
			aria-labelledby="add-maintenance-title"
			class="rounded-lg border border-zinc-800 bg-zinc-900/80 p-5 shadow-xl shadow-black/20"
		>
			<h2 id="add-maintenance-title">Add maintenance event</h2>

			{#if createForm?.error}
				<p role="alert" class="mt-4 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
					{createForm.error}
				</p>
			{:else if createForm?.success}
				<p role="status" class="mt-4 rounded-md border border-emerald-500/40 bg-emerald-950/50 px-3 py-2 text-sm text-emerald-100">
					{createForm.success}
				</p>
			{/if}

			<div class="mt-4 grid gap-4 sm:grid-cols-2">
				<label class="grid gap-2 text-sm font-medium text-zinc-200">
					Date
					<input
						name="occurredOn"
						type="date"
						required
						value={createForm?.values?.occurredOn ?? today}
						class="w-full min-w-0 border px-3 py-2"
					/>
				</label>
				<label class="grid gap-2 text-sm font-medium text-zinc-200">
					Car
					<select
						name="carId"
						required
						value={createForm?.values?.carId ?? data.selectedCarId}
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
						value={createForm?.values?.totalSpent ?? ''}
						placeholder="0.00"
						class="w-full min-w-0 border px-3 py-2"
					/>
				</label>
				<label class="grid gap-2 text-sm font-medium text-zinc-200">
					Currency
					<select
						name="currency"
						value={createForm?.values?.currency ?? 'RON'}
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
						value={createForm?.values?.mileage ?? ''}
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
						value={createForm?.values?.description ?? ''}
						placeholder="Oil and filter change"
						class="w-full min-w-0 border px-3 py-2"
					></textarea>
				</label>
				<div class="min-w-0 sm:col-span-2">
					<MaintenancePartsEditor
						parts={createForm?.values?.parts ?? [{ name: '', price: '', description: '' }]}
						suggestionsId={partSuggestionsId}
					/>
				</div>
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
		<div class="grid gap-3 border-b border-zinc-800 px-5 py-4">
			<h2 id="maintenance-history-title">Maintenance history</h2>
			{#if data.parts.length > 0}
				<nav aria-label="Filter maintenance by part" class="flex flex-wrap items-center gap-2 justify-self-start">
					<AppNavigationLink href="/auto/maintenance" label="All events" active={data.activePart === null}>
						All events
					</AppNavigationLink>
					{#each data.parts as part (part.id)}
						<AppNavigationLink
							href={`/auto/maintenance?part=${part.id}`}
							label={part.name}
							active={data.activePart?.id === part.id}
						>
							{part.name}
						</AppNavigationLink>
					{/each}
				</nav>
			{/if}
		</div>
		{#if unmatchedUpdateError}
			<p role="alert" class="mx-5 mt-4 rounded-md border border-red-500/40 bg-red-950/50 px-3 py-2 text-sm text-red-100">
				{unmatchedUpdateError}
			</p>
		{:else if updateForm?.success}
			<p role="status" class="mx-5 mt-4 rounded-md border border-emerald-500/40 bg-emerald-950/50 px-3 py-2 text-sm text-emerald-100">
				{updateForm.success}
			</p>
		{/if}
		{#if data.maintenance.length === 0}
			<p class="px-5 py-8 text-center text-sm text-zinc-400">No maintenance events recorded yet.</p>
		{:else}
			<div class="overflow-x-auto">
				<table class="maintenance-table w-full text-left text-sm">
					<thead class="bg-zinc-800/70 text-zinc-300">
						<tr>
							<th scope="col" class="px-5 py-3 font-medium">Date</th>
							<th scope="col" class="px-5 py-3 font-medium">Car</th>
							<th scope="col" class="px-5 py-3 font-medium">Description</th>
							<th scope="col" class="px-5 py-3 font-medium">Mileage</th>
							<th scope="col" class="px-5 py-3 text-right font-medium">Total spent</th>
							<th scope="col" class="px-5 py-3 text-right font-medium">
								<span class="sr-only">Actions</span>
							</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-zinc-800">
						{#each data.maintenance as { event, car, parts } (event.id)}
							{#if editingEventId === event.id}
								<tr class="form-row border-b-0 bg-zinc-950/30 align-top">
									<td data-label="Date" class="px-5 py-4">
										<label class="sr-only" for={`edit-occurred-on-${event.id}`}>Date</label>
										<input
											id={`edit-occurred-on-${event.id}`}
											name="occurredOn"
											form={editFormId(event.id)}
											type="date"
											required
											value={editValue(event, 'occurredOn')}
											class="w-full min-w-0 border px-2 py-1.5 md:min-w-36"
										/>
									</td>
									<td data-label="Car" class="px-5 py-4">
										<label class="sr-only" for={`edit-car-${event.id}`}>Car</label>
										<select
											id={`edit-car-${event.id}`}
											name="carId"
											form={editFormId(event.id)}
											required
											value={editValue(event, 'carId')}
											class="w-full min-w-0 border px-2 py-1.5 md:min-w-40"
										>
											{#each data.cars as option (option.id)}
												<option value={String(option.id)}>{carLabel(option)}</option>
											{/each}
										</select>
									</td>
									<td data-label="Description" class="px-5 py-4">
										<label class="sr-only" for={`edit-description-${event.id}`}>Description</label>
										<textarea
											id={`edit-description-${event.id}`}
											name="description"
											form={editFormId(event.id)}
											required
											rows="3"
											value={editValue(event, 'description')}
											class="w-full min-w-0 border px-2 py-1.5 md:min-w-48"
										></textarea>
									</td>
									<td data-label="Mileage" class="px-5 py-4">
										<label class="sr-only" for={`edit-mileage-${event.id}`}>Mileage</label>
										<input
											id={`edit-mileage-${event.id}`}
											name="mileage"
											form={editFormId(event.id)}
											type="number"
											min="0"
											step="any"
											inputmode="decimal"
											value={editValue(event, 'mileage')}
											placeholder="Optional"
											class="w-full min-w-0 border px-2 py-1.5 md:min-w-28"
										/>
									</td>
									<td data-label="Total spent" class="px-5 py-4">
										<div class="grid min-w-0 grid-cols-[minmax(6rem,1fr)_5rem] gap-2 md:min-w-48">
											<div>
												<label class="sr-only" for={`edit-total-spent-${event.id}`}>Total spent</label>
												<input
													id={`edit-total-spent-${event.id}`}
													name="totalSpent"
													form={editFormId(event.id)}
													inputmode="decimal"
													value={editValue(event, 'totalSpent')}
													placeholder="Optional"
													class="w-full min-w-0 border px-2 py-1.5"
												/>
											</div>
											<div>
												<label class="sr-only" for={`edit-currency-${event.id}`}>Currency</label>
												<select
													id={`edit-currency-${event.id}`}
													name="currency"
													form={editFormId(event.id)}
													value={editValue(event, 'currency')}
													class="w-full min-w-0 border px-2 py-1.5"
												>
													<option value="RON">RON</option>
													<option value="EUR">EUR</option>
													<option value="UAH">UAH</option>
												</select>
											</div>
										</div>
									</td>
									<td data-actions="true" class="px-5 py-4 text-right">
										<form
											id={editFormId(event.id)}
											method="POST"
											action={`?/updateMaintenance${filterQuery}`}
											class="flex justify-end gap-2"
										>
											<input type="hidden" name="eventId" value={event.id} />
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
								<tr class="form-row bg-zinc-950/30">
									<td colspan="6" class="px-5 pb-4">
										<!-- Capped so the fields stay in view while the wide edit row scrolls sideways. -->
										<div class="max-w-3xl">
											<MaintenancePartsEditor
												form={editFormId(event.id)}
												parts={editParts(event, parts)}
												suggestionsId={partSuggestionsId}
											/>
										</div>
									</td>
								</tr>
								{#if showUpdateFailure && updateForm?.eventId === event.id}
									<tr>
										<td colspan="6" class="bg-red-950/30 px-5 py-3 text-sm text-red-100">
											<p role="alert">{updateForm.error}</p>
										</td>
									</tr>
								{/if}
							{:else}
								<tr class="align-top">
									<td data-label="Date" class="whitespace-nowrap px-5 py-4">
										<time datetime={event.occurredOn}>{event.occurredOn}</time>
									</td>
									<td data-label="Car" class="px-5 py-4">{carLabel(car)}</td>
									<td data-label="Description" class="px-5 py-4 [overflow-wrap:anywhere]">
										<p class="whitespace-pre-wrap">{event.description}</p>
										{#if parts.length > 0}
											<ul aria-label="Parts" class="mt-3 grid gap-2">
												{#each parts as part (part.partId)}
													<li class="min-w-0 rounded-md border border-zinc-800 bg-zinc-950/50 px-3 py-2">
														<div class="flex flex-wrap items-baseline justify-between gap-x-3">
															<a
																href={`/auto/maintenance?part=${part.partId}`}
																title={`Show events with ${part.name}`}
																class="font-medium text-zinc-100 hover:text-emerald-300 hover:underline"
															>
																{part.name}
															</a>
															{#if part.price !== null}
																<span class="font-mono text-zinc-400">{part.price} {event.currency}</span>
															{/if}
														</div>
														{#if part.description}
															<RichText html={part.description} class="mt-1 text-zinc-400" />
														{/if}
													</li>
												{/each}
											</ul>
										{/if}
									</td>
									<td data-label="Mileage" class="whitespace-nowrap px-5 py-4 font-mono">{event.mileage ?? '—'}</td>
									<td data-label="Total spent" class="px-5 py-4 text-right font-mono [overflow-wrap:anywhere]">
										{event.totalSpent !== null ? `${event.totalSpent} ${event.currency}` : '—'}
									</td>
									<td data-actions="true" class="px-5 py-3 text-right">
										<div class="flex justify-end">
											<button
												type="button"
												aria-label={`Edit maintenance from ${event.occurredOn}`}
												title="Edit maintenance"
												onclick={() => startEditing(event.id)}
												class="grid h-9 w-9 place-items-center rounded-md border border-zinc-700 text-zinc-100 transition hover:border-emerald-400 hover:text-emerald-200 focus:outline-none focus:ring-4 focus:ring-emerald-400/30"
											>
												<Pencil class="h-4 w-4" aria-hidden="true" />
											</button>
										</div>
									</td>
								</tr>
							{/if}
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	</section>

	<datalist id={partSuggestionsId}>
		{#each data.parts as part (part.id)}
			<option value={part.name}></option>
		{/each}
	</datalist>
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

		.maintenance-table td[data-label]::before {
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
