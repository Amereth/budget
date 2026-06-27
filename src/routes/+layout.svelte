<script lang="ts">
	import './layout.css';
	import favicon from '$lib/assets/favicon.svg';

	let { children } = $props();
</script>

<svelte:head><link rel="icon" href={favicon} /></svelte:head>

<div class="app-grid-bg" aria-hidden="true"></div>
<div class="app-shell">
	{@render children()}
</div>
