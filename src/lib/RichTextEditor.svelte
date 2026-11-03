<script lang="ts">
	import { uploadMaintenanceImage } from '$lib/image-upload'
	import BoldIcon from 'lucide-svelte/icons/bold'
	import ImagePlusIcon from 'lucide-svelte/icons/image-plus'
	import ItalicIcon from 'lucide-svelte/icons/italic'
	import LinkIcon from 'lucide-svelte/icons/link'
	import ListIcon from 'lucide-svelte/icons/list'
	import UnlinkIcon from 'lucide-svelte/icons/unlink'
	import { onMount, untrack } from 'svelte'

	import type { Editor } from '@tiptap/core'

	type Props = {
		/** Name of the hidden field that submits the HTML. */
		name: string
		label: string
		/** Initial HTML. The editor owns the content afterwards. */
		value?: string
		/** Id of the form to submit with, when the editor is not inside it. */
		form?: string
	}

	let { name, label, value = '', form }: Props = $props()

	let html = $state(untrack(() => value))
	let editorElement: HTMLDivElement
	let fileInput: HTMLInputElement
	let editor = $state.raw<Editor | null>(null)
	let active = $state({ bold: false, italic: false, bulletList: false, link: false })
	let uploadsInProgress = $state(0)
	let uploadError = $state('')

	onMount(() => {
		let destroyed = false
		let instance: Editor | null = null

		// Loaded on demand: the editor only works in the browser and is not needed to render the page.
		void Promise.all([
			import('@tiptap/core'),
			import('@tiptap/starter-kit'),
			import('@tiptap/extension-image')
		]).then(([{ Editor }, { default: StarterKit }, { default: Image }]) => {
			if (destroyed) return
			instance = new Editor({
				element: editorElement,
				content: html,
				extensions: [
					// Only what the server keeps; see sanitizeRichText.
					StarterKit.configure({
						heading: false,
						blockquote: false,
						codeBlock: false,
						horizontalRule: false,
						link: { openOnClick: false, autolink: true, defaultProtocol: 'https' }
					}),
					Image
				],
				editorProps: {
					// A function so the label follows prop changes, e.g. when the part is renamed.
					attributes: () => ({
						class: 'rich-text rich-text-input',
						role: 'textbox',
						'aria-multiline': 'true',
						'aria-label': label
					}),
					handlePaste: (_view, event) => insertPhotos(event.clipboardData?.files),
					handleDrop: (_view, event, _slice, moved) => !moved && insertPhotos(event.dataTransfer?.files)
				},
				onUpdate: ({ editor }) => {
					html = editor.isEmpty ? '' : editor.getHTML()
				},
				onTransaction: ({ editor }) => {
					active = {
						bold: editor.isActive('bold'),
						italic: editor.isActive('italic'),
						bulletList: editor.isActive('bulletList'),
						link: editor.isActive('link')
					}
				}
			})
			editor = instance
		})

		return () => {
			destroyed = true
			instance?.destroy()
		}
	})

	function insertPhotos(files: FileList | null | undefined) {
		const photos = [...(files ?? [])].filter((file) => file.type.startsWith('image/'))
		if (photos.length === 0) return false
		void uploadPhotos(photos)
		return true
	}

	async function uploadPhotos(photos: File[]) {
		uploadError = ''
		uploadsInProgress += photos.length
		for (const photo of photos) {
			try {
				const src = await uploadMaintenanceImage(photo)
				editor?.chain().focus().setImage({ src, alt: '' }).run()
			} catch (error) {
				uploadError = error instanceof Error ? error.message : 'Photo could not be uploaded.'
			} finally {
				uploadsInProgress -= 1
			}
		}
	}

	function choosePhotos(event: Event & { currentTarget: HTMLInputElement }) {
		insertPhotos(event.currentTarget.files)
		event.currentTarget.value = ''
	}

	function toggleLink() {
		if (!editor) return
		if (editor.isActive('link')) {
			editor.chain().focus().extendMarkRange('link').unsetLink().run()
			return
		}

		const input = window.prompt('Link address')?.trim()
		if (!input) return
		const href = /^(?:https?:|mailto:|tel:)/i.test(input) ? input : `https://${input}`

		if (editor.state.selection.empty) {
			editor
				.chain()
				.focus()
				.insertContent([
					{ type: 'text', text: input, marks: [{ type: 'link', attrs: { href } }] },
					{ type: 'text', text: ' ' }
				])
				.run()
		} else {
			editor.chain().focus().setLink({ href }).run()
		}
	}
</script>

<!-- Buttons don't take focus on mousedown, so the editor keeps its selection and typing continues. -->
{#snippet toolButton(title: string, Icon: typeof BoldIcon, pressed: boolean | undefined, run: () => void)}
	<button
		type="button"
		{title}
		aria-label={title}
		aria-pressed={pressed}
		disabled={!editor}
		onmousedown={(event) => event.preventDefault()}
		onclick={run}
		class="grid h-8 w-8 place-items-center rounded-md border border-transparent text-zinc-300 transition hover:border-zinc-700 hover:text-zinc-100 disabled:opacity-50 aria-pressed:bg-emerald-950 aria-pressed:text-emerald-300"
	>
		<Icon class="h-4 w-4" aria-hidden="true" />
	</button>
{/snippet}

<div class="rich-text-editor min-w-0 overflow-hidden rounded-md border border-zinc-700 bg-zinc-950">
	<div role="toolbar" aria-label={`${label} formatting`} class="flex flex-wrap gap-1 border-b border-zinc-800 px-2 py-1">
		{@render toolButton('Bold', BoldIcon, active.bold, () => editor?.chain().focus().toggleBold().run())}
		{@render toolButton('Italic', ItalicIcon, active.italic, () => editor?.chain().focus().toggleItalic().run())}
		{@render toolButton('Bulleted list', ListIcon, active.bulletList, () =>
			editor?.chain().focus().toggleBulletList().run()
		)}
		{@render toolButton(active.link ? 'Remove link' : 'Add link', active.link ? UnlinkIcon : LinkIcon, undefined, toggleLink)}
		{@render toolButton('Add photo', ImagePlusIcon, undefined, () => fileInput.click())}
		<input bind:this={fileInput} type="file" accept="image/*" multiple hidden onchange={choosePhotos} />
	</div>
	<div bind:this={editorElement}></div>
	<input type="hidden" {name} {form} value={html} />
</div>

{#if uploadsInProgress > 0}
	<p role="status" class="text-xs text-zinc-400">Uploading photo…</p>
{/if}
{#if uploadError}
	<p role="alert" class="text-xs text-red-800">{uploadError}</p>
{/if}
