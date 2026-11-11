<script lang="ts">
	import AppPage from '$lib/AppPage.svelte'
	import AppPageHeader from '$lib/AppPageHeader.svelte'
	import Download from 'lucide-svelte/icons/download'
	import FileText from 'lucide-svelte/icons/file-text'
	import ShieldCheck from 'lucide-svelte/icons/shield-check'

	import type { ActionData, PageData } from './$types'

	let { data, form }: { data: PageData; form?: ActionData } = $props()

	const currentYear = new Date().getFullYear()
	const ukrainian = $derived(data.insurance.ukrainian)
	const greenCard = $derived(data.insurance.green_card)

	function formatBytes(value: number | null) {
		if (!value) return ''
		return value < 1024 * 1024
			? `${Math.ceil(value / 1024)} KB`
			: `${(value / (1024 * 1024)).toFixed(1)} MB`
	}
</script>

<svelte:head><title>Edit car · Auto</title></svelte:head>

<AppPage>
	<AppPageHeader app="Auto" title="Edit car" />

	<form
		method="POST"
		action="?/saveCar"
		class="rounded-lg border border-zinc-800 bg-zinc-900/80 p-5 shadow-xl shadow-black/20"
	>
			{#if form?.action === 'car' && form.error}
				<p
					class="mt-4 rounded-md border border-red-500/40 bg-red-950/50 px-3 py-2 text-sm text-red-100"
				>
					{form.error}
				</p>
			{:else if form?.action === 'car' && form.success}
				<p
					class="mt-4 rounded-md border border-emerald-500/40 bg-emerald-950/50 px-3 py-2 text-sm text-emerald-100"
				>
					{form.success}
				</p>
			{/if}

			<div class="grid gap-4 sm:grid-cols-2">
				<label class="grid gap-2 text-sm font-medium text-zinc-200">
					Model
					<input
						name="model"
						required
						value={data.car?.model ?? ''}
						placeholder="Toyota Corolla"
						class="w-full border px-3 py-2"
					/>
				</label>
				<label class="grid gap-2 text-sm font-medium text-zinc-200">
					Year
					<input
						name="year"
						type="number"
						required
						min="1886"
						max={currentYear + 1}
						value={data.car?.year ?? ''}
						placeholder={String(currentYear)}
						class="w-full border px-3 py-2"
					/>
				</label>
				<label class="grid gap-2 text-sm font-medium text-zinc-200">
					VIN
					<input
						name="vin"
						required
						minlength="17"
						maxlength="17"
						value={data.car?.vin ?? ''}
						placeholder="17 characters"
						class="w-full border px-3 py-2 font-mono uppercase"
					/>
				</label>
				<label class="grid gap-2 text-sm font-medium text-zinc-200">
					Registration number
					<input
						name="registrationNumber"
						required
						value={data.car?.registrationNumber ?? ''}
						class="w-full border px-3 py-2 uppercase"
					/>
				</label>
				<div class="grid gap-2">
					<label for="lpg-installed-on" class="text-sm font-medium text-zinc-200">
						LPG installation date (optional)
					</label>
					<input
						id="lpg-installed-on"
						name="lpgInstalledOn"
						type="date"
						min="0001-01-01"
						max="9999-12-31"
						value={data.car?.lpgInstalledOn ?? ''}
						aria-describedby="lpg-installed-on-help"
						class="w-full min-w-0 border px-3 py-2"
					/>
					<p id="lpg-installed-on-help" class="text-xs text-zinc-400">
						LPG averages start with the first refuel on or after this date. Leave blank to use all
						recorded LPG refuels.
					</p>
				</div>
				<div class="grid gap-2">
					<label for="lpg-installed-mileage" class="text-sm font-medium text-zinc-200">
						LPG installation mileage (optional)
					</label>
					<input
						id="lpg-installed-mileage"
						name="lpgInstalledMileage"
						type="number"
						min="0"
						step="any"
						inputmode="decimal"
						value={data.car?.lpgInstalledMileage ?? ''}
						placeholder="123456"
						aria-describedby="lpg-installed-mileage-help"
						class="w-full min-w-0 border px-3 py-2"
					/>
					<p id="lpg-installed-mileage-help" class="text-xs text-zinc-400">
						Miles before this ran on benzine only. Leave blank to switch to LPG + benzine at the first
						LPG refuel.
					</p>
				</div>
				<div class="grid gap-2">
					<label for="lpg-mode-benzine-share" class="text-sm font-medium text-zinc-200">
						Benzine share in LPG mode, % of litres (optional)
					</label>
					<input
						id="lpg-mode-benzine-share"
						name="lpgModeBenzineShare"
						type="number"
						min="0"
						max="99.99"
						step="any"
						inputmode="decimal"
						value={data.car?.lpgModeBenzineShare ?? ''}
						placeholder="5"
						aria-describedby="lpg-mode-benzine-share-help"
						class="w-full min-w-0 border px-3 py-2"
					/>
					<p id="lpg-mode-benzine-share-help" class="text-xs text-zinc-400">
						Benzine burned alongside LPG, e.g. 5 for a 95/5 split. Leave blank to measure it from
						benzine refuels instead.
					</p>
				</div>
			</div>

			<button
				type="submit"
				class="mt-5 rounded-md bg-emerald-500 px-4 py-2 text-sm font-semibold !text-white transition hover:bg-emerald-600"
			>
				{data.car ? 'Save car' : 'Add car'}
			</button>
		</form>

		<div class="grid gap-6 lg:grid-cols-2">
			<section
				class="rounded-lg border border-zinc-800 bg-zinc-900/80 p-5 shadow-xl shadow-black/20"
			>
				<div class="flex items-start justify-between gap-3">
					<div>
						<div class="flex items-center gap-2">
							<ShieldCheck class="h-5 w-5 text-emerald-400" />
							<h2>Ukrainian insurance</h2>
						</div>
					</div>
					{#if ukrainian?.storageFilename}
						<a
							href="/auto/insurance/ukrainian/download"
							class="grid h-9 w-9 place-items-center rounded-md border border-zinc-700"
							title="Download Ukrainian insurance"
						>
							<Download class="h-4 w-4" />
						</a>
					{/if}
				</div>

				{#if ukrainian?.originalFilename}
					<p
						class="mt-4 flex items-center gap-2 rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm"
					>
						<FileText class="h-4 w-4" />
						<span class="min-w-0 truncate">{ukrainian.originalFilename}</span>
						<span class="ml-auto shrink-0 text-zinc-400">{formatBytes(ukrainian.fileSize)}</span>
					</p>
				{/if}
				{#if form?.action === 'ukrainian'}
					<p class:!text-red-700={form.error} class="mt-4 text-sm text-emerald-700">
						{form.error ?? form.success}
					</p>
				{/if}
				<form
					method="POST"
					action="?/saveInsurance"
					enctype="multipart/form-data"
					class="mt-4 grid gap-4"
				>
					<input type="hidden" name="type" value="ukrainian" />
					<div class="grid gap-4 sm:grid-cols-2">
						<label class="grid gap-2 text-sm font-medium">
							Start date
							<input
								name="startsOn"
								type="date"
								required
								value={ukrainian?.startsOn ?? ''}
								class="border px-3 py-2"
							/>
						</label>
						<label class="grid gap-2 text-sm font-medium">
							End date
							<input
								name="endsOn"
								type="date"
								required
								value={ukrainian?.endsOn ?? ''}
								class="border px-3 py-2"
							/>
						</label>
					</div>
					<label class="grid gap-2 text-sm font-medium">
						Policy PDF <span class="font-normal text-zinc-400">
							{ukrainian?.storageFilename
								? 'Choose a file to replace the current PDF.'
								: 'Optional; maximum 50 MB.'}
						</span>
						<input
							name="document"
							type="file"
							accept="application/pdf,.pdf"
							class="border px-3 py-2"
						/>
					</label>
					{#if ukrainian?.storageFilename}
						<label class="flex items-center gap-3 text-sm text-zinc-200">
							<input name="removeDocument" type="checkbox" class="h-4 w-4 accent-emerald-500" />
							Remove current PDF
						</label>
					{/if}
					<button
						type="submit"
						disabled={!data.car}
						class="justify-self-start rounded-md bg-emerald-500 px-4 py-2 text-sm font-semibold !text-white disabled:cursor-not-allowed disabled:opacity-40"
					>
						Save insurance
					</button>
				</form>
			</section>

			<section
				class="rounded-lg border border-zinc-800 bg-zinc-900/80 p-5 shadow-xl shadow-black/20"
			>
				<div class="flex items-start justify-between gap-3">
					<div>
						<div class="flex items-center gap-2">
							<ShieldCheck class="h-5 w-5 text-emerald-400" />
							<h2>Green Card</h2>
						</div>
					</div>
					{#if greenCard?.storageFilename}
						<a
							href="/auto/insurance/green_card/download"
							class="grid h-9 w-9 place-items-center rounded-md border border-zinc-700"
							title="Download Green Card"
						>
							<Download class="h-4 w-4" />
						</a>
					{/if}
				</div>

				{#if greenCard?.originalFilename}
					<p
						class="mt-4 flex items-center gap-2 rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm"
					>
						<FileText class="h-4 w-4" />
						<span class="min-w-0 truncate">{greenCard.originalFilename}</span>
						<span class="ml-auto shrink-0 text-zinc-400">{formatBytes(greenCard.fileSize)}</span>
					</p>
				{/if}
				{#if form?.action === 'green_card'}
					<p class:!text-red-700={form.error} class="mt-4 text-sm text-emerald-700">
						{form.error ?? form.success}
					</p>
				{/if}
				<form
					method="POST"
					action="?/saveInsurance"
					enctype="multipart/form-data"
					class="mt-4 grid gap-4"
				>
					<input type="hidden" name="type" value="green_card" />
					<div class="grid gap-4 sm:grid-cols-2">
						<label class="grid gap-2 text-sm font-medium">
							Start date
							<input
								name="startsOn"
								type="date"
								required
								value={greenCard?.startsOn ?? ''}
								class="border px-3 py-2"
							/>
						</label>
						<label class="grid gap-2 text-sm font-medium">
							End date
							<input
								name="endsOn"
								type="date"
								required
								value={greenCard?.endsOn ?? ''}
								class="border px-3 py-2"
							/>
						</label>
					</div>
					<label class="grid gap-2 text-sm font-medium">
						Policy PDF <span class="font-normal text-zinc-400">
							{greenCard?.storageFilename
								? 'Choose a file to replace the current PDF.'
								: 'Optional; maximum 50 MB.'}
						</span>
						<input
							name="document"
							type="file"
							accept="application/pdf,.pdf"
							class="border px-3 py-2"
						/>
					</label>
					{#if greenCard?.storageFilename}
						<label class="flex items-center gap-3 text-sm text-zinc-200">
							<input name="removeDocument" type="checkbox" class="h-4 w-4 accent-emerald-500" />
							Remove current PDF
						</label>
					{/if}
					<button
						type="submit"
						disabled={!data.car}
						class="justify-self-start rounded-md bg-emerald-500 px-4 py-2 text-sm font-semibold !text-white disabled:cursor-not-allowed disabled:opacity-40"
					>
						Save insurance
					</button>
				</form>
			</section>
		</div>
</AppPage>
