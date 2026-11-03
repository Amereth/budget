<script lang="ts">
	import RichTextEditor from '$lib/RichTextEditor.svelte'
	import Plus from 'lucide-svelte/icons/plus'
	import Trash2 from 'lucide-svelte/icons/trash-2'
	import { untrack } from 'svelte'

	type PartValues = { name: string; price: string; description: string }

	type Props = {
		/** Initial rows. */
		parts: PartValues[]
		/** Id of the <datalist> with previously used part names. */
		suggestionsId: string
		/** Id of the form to submit with, when the fields are not inside it. */
		form?: string
	}

	let { parts, suggestionsId, form }: Props = $props()

	let nextRowId = 0
	let rows = $state(untrack(() => parts).map((part) => ({ ...part, id: nextRowId++ })))

	function addPart() {
		rows.push({ name: '', price: '', description: '', id: nextRowId++ })
	}

	function removePart(id: number) {
		rows = rows.filter((row) => row.id !== id)
	}
</script>

<fieldset class="grid min-w-0 gap-3">
	<legend class="mb-3 text-sm font-medium text-zinc-200">
		Parts <span class="font-normal text-zinc-400">· prices use the event currency</span>
	</legend>

	{#each rows as row, index (row.id)}
		<div class="grid min-w-0 gap-3 rounded-md border border-zinc-800 bg-zinc-950/50 p-3">
			<div class="grid min-w-0 items-end gap-3 sm:grid-cols-[minmax(0,1fr)_9rem_auto]">
				<label class="grid min-w-0 gap-2 text-sm font-medium text-zinc-200">
					Part
					<input
						name="partName"
						{form}
						bind:value={row.name}
						list={suggestionsId}
						maxlength="80"
						autocomplete="off"
						placeholder="Oil"
						class="w-full min-w-0 border px-3 py-2"
					/>
				</label>
				<label class="grid min-w-0 gap-2 text-sm font-medium text-zinc-200">
					Price (optional)
					<input
						name="partPrice"
						{form}
						bind:value={row.price}
						inputmode="decimal"
						placeholder="0.00"
						class="w-full min-w-0 border px-3 py-2"
					/>
				</label>
				<button
					type="button"
					aria-label={`Delete part ${row.name || index + 1}`}
					title="Remove part"
					onclick={() => removePart(row.id)}
					class="grid h-10 w-10 place-items-center justify-self-end rounded-md border border-red-800/70 hover:border-red-400"
				>
					<Trash2 class="h-4 w-4" aria-hidden="true" />
				</button>
			</div>
			<div class="grid min-w-0 gap-2 text-sm font-medium text-zinc-200">
				<span aria-hidden="true">Description (optional)</span>
				<RichTextEditor
					name="partDescription"
					{form}
					value={row.description}
					label={`Description of ${row.name || `part ${index + 1}`}`}
				/>
			</div>
		</div>
	{/each}

	<button
		type="button"
		onclick={addPart}
		class="inline-flex items-center gap-2 justify-self-start rounded-md border border-zinc-700 px-3 py-2 text-sm font-semibold text-zinc-100 transition hover:border-emerald-400 hover:text-emerald-200"
	>
		<Plus class="h-4 w-4" aria-hidden="true" />
		Add part
	</button>
</fieldset>
