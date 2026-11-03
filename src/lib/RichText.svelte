<script lang="ts">
	type Props = {
		/** HTML sanitized by sanitizeRichText when it was saved. */
		html: string
		class?: string
	}

	let { html, class: className = '' }: Props = $props()

	// Uploaded photos are shown small; tapping one opens it full size.
	const photoPattern =
		/<img\b[^>]*?\ssrc="(\/auto\/maintenance\/images\/[0-9a-f-]+\.(?:jpg|png|webp|gif))"[^>]*>/g
	const content = $derived(
		html.replace(photoPattern, '<a href="$1" target="_blank" rel="noopener noreferrer">$&</a>')
	)
</script>

<div class={`rich-text ${className}`}>{@html content}</div>
