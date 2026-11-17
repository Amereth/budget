<script lang="ts">
	import Download from 'lucide-svelte/icons/download'
	import FileText from 'lucide-svelte/icons/file-text'
	import ShieldCheck from 'lucide-svelte/icons/shield-check'

	type Insurance = {
		startsOn: string | null
		endsOn: string | null
		originalFilename: string | null
		storageFilename: string | null
		fileSize: number | null
	}

	type Props = {
		title: string
		insurance: Insurance | null
		downloadHref: string
	}

	let { title, insurance, downloadHref }: Props = $props()

	function formatBytes(value: number | null) {
		if (!value) return ''
		return value < 1024 * 1024
			? `${Math.ceil(value / 1024)} KB`
			: `${(value / (1024 * 1024)).toFixed(1)} MB`
	}
</script>

<article
	class="flex min-h-56 flex-col rounded-lg border border-zinc-800 bg-zinc-900/80 p-5 shadow-xl shadow-black/20"
>
	<div class="flex items-center gap-2">
		<ShieldCheck class="h-5 w-5 text-emerald-400" aria-hidden="true" />
		<h3 class="font-semibold text-white">{title}</h3>
	</div>

	{#if insurance}
		<dl class="mt-5 grid grid-cols-2 gap-4">
			<div>
				<dt class="text-xs font-semibold uppercase tracking-wide text-zinc-400">Starts</dt>
				<dd class="mt-1 font-mono text-sm text-zinc-100">{insurance.startsOn ?? 'Not set'}</dd>
			</div>
			<div>
				<dt class="text-xs font-semibold uppercase tracking-wide text-zinc-400">Ends</dt>
				<dd class="mt-1 font-mono text-sm text-zinc-100">{insurance.endsOn ?? 'Not set'}</dd>
			</div>
		</dl>

		{#if insurance.originalFilename}
			<div class="mt-5 flex min-w-0 items-center gap-2 text-sm text-zinc-300">
				<FileText class="h-4 w-4 shrink-0" aria-hidden="true" />
				<span class="min-w-0 truncate">{insurance.originalFilename}</span>
				{#if insurance.fileSize}
					<span class="ml-auto shrink-0 text-zinc-400">{formatBytes(insurance.fileSize)}</span>
				{/if}
			</div>
		{:else}
			<p class="mt-5 text-sm text-zinc-400">No policy document uploaded.</p>
		{/if}
	{:else}
		<p class="mt-5 text-sm text-zinc-400">No insurance information added.</p>
	{/if}

	<div class="mt-auto flex flex-wrap gap-2 pt-5">
		{#if insurance?.storageFilename && insurance.originalFilename}
			<a
				href={downloadHref}
				class="inline-flex h-10 items-center gap-2 rounded-md bg-emerald-400 px-3 text-sm font-semibold !text-white transition hover:bg-emerald-500 focus:outline-none focus:ring-4 focus:ring-emerald-400/30"
			>
				<Download class="h-4 w-4" aria-hidden="true" />
				Download
			</a>
		{/if}
		<a
			href="/auto/edit"
			class="inline-flex h-10 items-center rounded-md border border-zinc-700 px-3 text-sm font-semibold text-zinc-200 transition hover:border-emerald-400 hover:text-emerald-200 focus:outline-none focus:ring-4 focus:ring-emerald-400/30"
		>
			{insurance ? 'Manage policy' : 'Add policy'}
		</a>
	</div>
</article>
