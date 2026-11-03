<script lang="ts">
	import AppNavigationLink from '$lib/AppNavigationLink.svelte'
	import AppPage from '$lib/AppPage.svelte'
	import AppPageHeader from '$lib/AppPageHeader.svelte'
	import MaintenancePartsEditor from '$lib/MaintenancePartsEditor.svelte'
	import RichText from '$lib/RichText.svelte'
	import RichTextEditor from '$lib/RichTextEditor.svelte'
	import Pencil from 'lucide-svelte/icons/pencil'
	import { onMount, tick, untrack } from 'svelte'

	import type { ActionData, PageData } from './$types'

	type MaintenanceRow = PageData['maintenance'][number]
	type FormValues = {
		carId: string
		occurredOn: string
		totalSpent: string
		currency: string
		description: string
		mileage: string
		parts: { name: string; tag: string; price: string; description: string }[]
	}

	const partSuggestionsId = 'maintenance-part-options'
	const tagSuggestionsId = 'maintenance-part-tag-options'

	let { data, form }: { data: PageData; form?: ActionData } = $props()
	let formElement = $state<HTMLFormElement>()
	let formTitle = $state<HTMLHeadingElement>()
	let today = $state('')

	// Saving reloads the page. A failed update reopens the form with what was submitted.
	let editing = $state<{ eventId: number; values: FormValues } | null>(
		untrack(() =>
			form?.action === 'updateMaintenance' && form.error && form.eventId && form.values
				? { eventId: form.eventId, values: form.values }
				: null
		)
	)
	let message = $state(
		untrack(() =>
			form?.error
				? { text: form.error, isError: true }
				: form?.success
					? { text: form.success, isError: false }
					: null
		)
	)
	const formValues = $derived<FormValues>(
		editing?.values ??
			(form?.action === 'createMaintenance' ? form.values : undefined) ?? {
				carId: data.selectedCarId,
				occurredOn: today,
				totalSpent: '',
				currency: 'RON',
				description: '',
				mileage: '',
				parts: [{ name: '', tag: '', price: '', description: '' }]
			}
	)
	// Keeps the part filter applied after saving.
	const filterQuery = $derived(data.activePart ? `&part=${data.activePart.id}` : '')

	onMount(() => {
		const now = new Date()
		today = new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
	})

	function carLabel(car: PageData['cars'][number]) {
		return `${car.model} · ${car.year}${car.registrationNumber ? ` · ${car.registrationNumber}` : ''}`
	}

	async function startEditing({ event, parts }: MaintenanceRow) {
		message = null
		editing = {
			eventId: event.id,
			values: {
				carId: String(event.carId),
				occurredOn: event.occurredOn,
				totalSpent: event.totalSpent ?? '',
				currency: event.currency,
				description: event.description,
				mileage: event.mileage ?? '',
				parts: parts.map((part) => ({
					name: part.name,
					tag: part.tag ?? '',
					price: part.price ?? '',
					description: part.description ?? ''
				}))
			}
		}
		await tick()
		formElement?.scrollIntoView({ behavior: 'smooth', block: 'start' })
		formTitle?.focus({ preventScroll: true })
	}

	function stopEditing() {
		message = null
		editing = null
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
			bind:this={formElement}
			method="POST"
			action={editing ? `?/updateMaintenance${filterQuery}` : `?/createMaintenance${filterQuery}`}
			aria-labelledby="maintenance-form-title"
			class="scroll-mt-6 rounded-lg border border-zinc-800 bg-zinc-900/80 p-5 shadow-xl shadow-black/20"
		>
			<h2 id="maintenance-form-title" bind:this={formTitle} tabindex="-1" class="outline-none">
				{editing ? 'Edit maintenance event' : 'Add maintenance event'}
			</h2>

			{#if message?.isError}
				<p role="alert" class="mt-4 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
					{message.text}
				</p>
			{:else if message}
				<p role="status" class="mt-4 rounded-md border border-emerald-500/40 bg-emerald-950/50 px-3 py-2 text-sm text-emerald-100">
					{message.text}
				</p>
			{/if}

			<!-- Remount the fields for each event so the rich text editors start from its values. -->
			{#key editing?.eventId}
				{#if editing}
					<input type="hidden" name="eventId" value={editing.eventId} />
				{/if}
				<div class="mt-4 grid gap-4 sm:grid-cols-2">
					<label class="grid gap-2 text-sm font-medium text-zinc-200">
						Date
						<input
							name="occurredOn"
							type="date"
							required
							value={formValues.occurredOn}
							class="w-full min-w-0 border px-3 py-2"
						/>
					</label>
					<label class="grid gap-2 text-sm font-medium text-zinc-200">
						Car
						<select name="carId" required value={formValues.carId} class="w-full min-w-0 border px-3 py-2">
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
							value={formValues.totalSpent}
							placeholder="0.00"
							class="w-full min-w-0 border px-3 py-2"
						/>
					</label>
					<label class="grid gap-2 text-sm font-medium text-zinc-200">
						Currency
						<select name="currency" value={formValues.currency} class="w-full min-w-0 border px-3 py-2">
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
							value={formValues.mileage}
							placeholder="123456"
							class="w-full min-w-0 border px-3 py-2"
						/>
					</label>
					<div class="grid min-w-0 gap-2 text-sm font-medium text-zinc-200 sm:col-span-2">
						<span aria-hidden="true">Description</span>
						<RichTextEditor name="description" label="Description" value={formValues.description} />
					</div>
					<div class="min-w-0 sm:col-span-2">
						<MaintenancePartsEditor
							parts={formValues.parts}
							knownParts={data.parts}
							suggestionsId={partSuggestionsId}
							{tagSuggestionsId}
						/>
					</div>
				</div>
			{/key}

			<div class="mt-5 flex flex-wrap gap-3">
				<button
					type="submit"
					class="rounded-md bg-emerald-500 px-4 py-2 text-sm font-semibold !text-white transition hover:bg-emerald-600"
				>
					{editing ? 'Save changes' : 'Add maintenance'}
				</button>
				{#if editing}
					<button
						type="button"
						onclick={stopEditing}
						class="rounded-md border border-zinc-700 px-4 py-2 text-sm font-semibold text-zinc-300 transition hover:border-zinc-500"
					>
						Cancel
					</button>
				{/if}
			</div>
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
						{#each data.maintenance as row (row.event.id)}
							{@const { event, car, parts } = row}
							<tr class={`align-top ${editing?.eventId === event.id ? 'bg-emerald-950/60' : ''}`}>
								<td data-label="Date" class="whitespace-nowrap px-5 py-4">
									<time datetime={event.occurredOn}>{event.occurredOn}</time>
								</td>
								<td data-label="Car" class="px-5 py-4">{carLabel(car)}</td>
								<td data-label="Description" class="px-5 py-4 [overflow-wrap:anywhere]">
									<RichText html={event.description} />
									{#if parts.length > 0}
										<ul aria-label="Parts" class="mt-3 grid gap-2">
											{#each parts as part (part.partId)}
												<li class="min-w-0 rounded-md border border-zinc-800 bg-zinc-950/50 px-3 py-2">
													<div class="flex flex-wrap items-baseline justify-between gap-x-3">
														<span class="flex min-w-0 flex-wrap items-baseline gap-x-2">
															<a
																href={`/auto/maintenance?part=${part.partId}`}
																title={`Show events with ${part.name}`}
																class="font-medium text-zinc-100 hover:text-emerald-300 hover:underline"
															>
																{part.name}
															</a>
															{#if part.tag}
																<span class="rounded-md border border-zinc-700 px-1.5 text-xs text-zinc-400">{part.tag}</span>
															{/if}
														</span>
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
											onclick={() => startEditing(row)}
											class="grid h-9 w-9 place-items-center rounded-md border border-zinc-700 text-zinc-100 transition hover:border-emerald-400 hover:text-emerald-200 focus:outline-none focus:ring-4 focus:ring-emerald-400/30"
										>
											<Pencil class="h-4 w-4" aria-hidden="true" />
										</button>
									</div>
								</td>
							</tr>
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
	<datalist id={tagSuggestionsId}>
		{#each data.partTags as tag (tag.id)}
			<option value={tag.name}></option>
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
