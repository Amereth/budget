<script lang="ts">
	import AppPage from '$lib/AppPage.svelte'
	import AppPageHeader from '$lib/AppPageHeader.svelte'
	import AutoInsuranceCard from '$lib/AutoInsuranceCard.svelte'
	import CopyValueButton from '$lib/CopyValueButton.svelte'
	import Pencil from 'lucide-svelte/icons/pencil'

	import type { PageData } from './$types'

	let { data }: { data: PageData } = $props()
</script>

<svelte:head>
	<title>Car · Auto</title>
	<meta name="description" content="Car and insurance information" />
</svelte:head>

<AppPage>
	<AppPageHeader app="Auto" title="Car" />

	{#if data.car}
		<section aria-labelledby="car-information-title" class="grid gap-4">
			<div class="flex flex-wrap items-center justify-between gap-3">
				<h2 id="car-information-title">Car information</h2>
				<a
					href="/auto/edit"
					class="inline-flex h-10 items-center gap-2 rounded-md border border-zinc-700 px-3 text-sm font-semibold text-zinc-200 transition hover:border-emerald-400 hover:text-emerald-200 focus:outline-none focus:ring-4 focus:ring-emerald-400/30"
				>
					<Pencil class="h-4 w-4" aria-hidden="true" />
					Edit car
				</a>
			</div>

			<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
				<article
					class="min-w-0 rounded-lg border border-zinc-800 bg-zinc-900/80 p-5 shadow-xl shadow-black/20"
				>
					<p class="text-xs font-semibold uppercase tracking-wide text-zinc-400">Model</p>
					<p class="mt-3 break-words text-lg font-semibold text-white">{data.car.model}</p>
				</article>

				<article
					class="min-w-0 rounded-lg border border-zinc-800 bg-zinc-900/80 p-5 shadow-xl shadow-black/20"
				>
					<p class="text-xs font-semibold uppercase tracking-wide text-zinc-400">Year</p>
					<p class="mt-3 font-mono text-lg font-semibold text-white">{data.car.year}</p>
				</article>

				<article
					class="min-w-0 rounded-lg border border-zinc-800 bg-zinc-900/80 p-5 shadow-xl shadow-black/20"
				>
					<p class="text-xs font-semibold uppercase tracking-wide text-zinc-400">
						Registration number
					</p>
					<div class="mt-3 flex flex-wrap items-center justify-between gap-3">
						<p class="min-w-0 break-all font-mono text-lg font-semibold text-white">
							{data.car.registrationNumber ?? 'Not set'}
						</p>
						<CopyValueButton
							value={data.car.registrationNumber ?? ''}
							label="registration number"
						/>
					</div>
				</article>

				<article
					class="min-w-0 rounded-lg border border-zinc-800 bg-zinc-900/80 p-5 shadow-xl shadow-black/20"
				>
					<p class="text-xs font-semibold uppercase tracking-wide text-zinc-400">VIN code</p>
					<div class="mt-3 flex flex-wrap items-center justify-between gap-3">
						<p class="min-w-0 break-all font-mono text-lg font-semibold text-white">
							{data.car.vin ?? 'Not set'}
						</p>
						<CopyValueButton value={data.car.vin ?? ''} label="VIN code" />
					</div>
				</article>

				<article
					class="min-w-0 rounded-lg border border-zinc-800 bg-zinc-900/80 p-5 shadow-xl shadow-black/20 sm:col-span-2"
				>
					<p class="text-xs font-semibold uppercase tracking-wide text-zinc-400">LPG installation</p>
					<p class="mt-3 font-mono text-lg font-semibold text-white">
						{#if data.car.lpgInstalledOn || data.car.lpgInstalledMileage}
							{[data.car.lpgInstalledOn, data.car.lpgInstalledMileage && `${data.car.lpgInstalledMileage} mi`]
								.filter(Boolean)
								.join(' · ')}
						{:else}
							Not set
						{/if}
					</p>
				</article>

				<article
					class="min-w-0 rounded-lg border border-zinc-800 bg-zinc-900/80 p-5 shadow-xl shadow-black/20 sm:col-span-2"
				>
					<p class="text-xs font-semibold uppercase tracking-wide text-zinc-400">
						Benzine share in LPG mode
					</p>
					<p class="mt-3 font-mono text-lg font-semibold text-white">
						{data.car.lpgModeBenzineShare ? `${data.car.lpgModeBenzineShare}% of litres` : 'Measured'}
					</p>
				</article>
			</div>
		</section>

		<section aria-labelledby="insurance-title" class="grid gap-4">
			<h2 id="insurance-title">Insurance</h2>
			<div class="grid gap-4 lg:grid-cols-2">
				<AutoInsuranceCard
					title="Ukrainian insurance"
					insurance={data.insurance.ukrainian}
					downloadHref="/auto/insurance/ukrainian/download"
				/>
				<AutoInsuranceCard
					title="Green Card"
					insurance={data.insurance.green_card}
					downloadHref="/auto/insurance/green_card/download"
				/>
			</div>
		</section>
	{:else}
		<section
			class="rounded-lg border border-zinc-800 bg-zinc-900/80 p-6 shadow-xl shadow-black/20"
		>
			<h2>No car added</h2>
			<p class="mt-2 text-sm text-zinc-400">Add your car to see its details and insurance here.</p>
			<a
				href="/auto/edit"
				class="mt-5 inline-flex h-10 items-center rounded-md bg-emerald-400 px-4 text-sm font-semibold !text-white transition hover:bg-emerald-500 focus:outline-none focus:ring-4 focus:ring-emerald-400/30"
			>
				Add car
			</a>
		</section>
	{/if}
</AppPage>
