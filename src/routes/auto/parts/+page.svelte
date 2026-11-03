<script lang="ts">
	import AppNavigationLink from '$lib/AppNavigationLink.svelte'
	import AppPage from '$lib/AppPage.svelte'
	import AppPageHeader from '$lib/AppPageHeader.svelte'
	import ChevronRight from 'lucide-svelte/icons/chevron-right'
	import ImageIcon from 'lucide-svelte/icons/image'

	import type { PageData } from './$types'

	let { data }: { data: PageData } = $props()

	const carLabels = $derived(
		new Map(data.cars.map((car) => [car.id, `${car.model} · ${car.year}${car.registrationNumber ? ` · ${car.registrationNumber}` : ''}`]))
	)

	function costAndCount(part: PageData['parts'][number]) {
		return [
			part.price !== null ? `${part.price} ${part.currency}` : '',
			part.timesChanged > 1 ? `changed ${part.timesChanged} times` : ''
		]
			.filter(Boolean)
			.join(' · ')
	}
</script>

<svelte:head>
	<title>Parts · Auto</title>
	<meta name="description" content="Parts currently installed in the car, from maintenance history." />
</svelte:head>

<AppPage>
	<AppPageHeader app="Auto" title="Parts" />

	<section
		aria-labelledby="installed-parts-title"
		class="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900/80 shadow-xl shadow-black/20"
	>
		<div class="grid gap-3 border-b border-zinc-800 px-5 py-4">
			<div class="flex items-center justify-between gap-3">
				<div>
					<h2 id="installed-parts-title">Installed parts</h2>
					<p class="mt-1 text-sm text-zinc-400">The last time each part was changed.</p>
				</div>
				<span class="text-sm text-zinc-400">{data.parts.length}</span>
			</div>
			{#if data.tags.length > 0}
				<nav aria-label="Filter parts by tag" class="flex flex-wrap items-center gap-2 justify-self-start">
					<AppNavigationLink href="/auto/parts" label="All parts" active={data.activeTag === null}>
						All parts
					</AppNavigationLink>
					{#each data.tags as tag (tag.id)}
						<AppNavigationLink href={`/auto/parts?tag=${tag.id}`} label={tag.name} active={data.activeTag?.id === tag.id}>
							{tag.name}
						</AppNavigationLink>
					{/each}
				</nav>
			{/if}
		</div>

		{#if data.totalParts === 0}
			<div class="px-5 py-8 text-center text-sm text-zinc-400">
				<p>No parts recorded yet.</p>
				<a href="/auto/maintenance" class="mt-2 inline-block font-semibold text-emerald-300 underline">
					Add parts to a maintenance event
				</a>
			</div>
		{:else}
			<ul class="divide-y divide-zinc-800">
				{#each data.parts as part (`${part.carId}:${part.partId}`)}
					<li>
						<a
							href={`/auto/maintenance?part=${part.partId}`}
							title={`Show maintenance with ${part.name}`}
							class="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-5 py-4 transition hover:bg-emerald-950/60"
						>
							<div class="grid min-w-0 gap-1 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-x-6">
								<div class="min-w-0">
									<p class="flex min-w-0 items-baseline gap-2">
										<span class="truncate font-medium text-zinc-100 group-hover:text-emerald-300">{part.name}</span>
										{#if part.tag}
											<span class="shrink-0 rounded-md border border-zinc-700 px-1.5 text-xs text-zinc-400">{part.tag}</span>
										{/if}
									</p>
									{#if part.summary || part.hasPhotos}
										<p class="flex min-w-0 items-center gap-1.5 text-sm text-zinc-400">
											{#if part.hasPhotos}
												<ImageIcon class="h-3.5 w-3.5 shrink-0" aria-label="Has photos" />
											{/if}
											<span class="truncate">{part.summary}</span>
										</p>
									{/if}
									{#if carLabels.size > 0}
										<p class="truncate text-xs text-zinc-400">{carLabels.get(part.carId)}</p>
									{/if}
								</div>
								<div class="text-sm sm:text-right">
									<p class="text-zinc-200">
										<time datetime={part.occurredOn}>{part.occurredOn}</time>
										{#if part.mileage}
											<span class="text-zinc-400">· mileage</span> <span class="font-mono">{part.mileage}</span>
										{/if}
									</p>
									{#if costAndCount(part)}
										<p class="text-zinc-400">{costAndCount(part)}</p>
									{/if}
								</div>
							</div>
							<ChevronRight class="h-4 w-4 text-zinc-400 group-hover:text-emerald-300" aria-hidden="true" />
						</a>
					</li>
				{/each}
			</ul>
		{/if}
	</section>
</AppPage>
