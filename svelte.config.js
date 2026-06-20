import adapter from 'svelte-adapter-bun';

/** @type {import('@sveltejs/kit').Config} */
const config = {
	compilerOptions: {
		// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
		runes: ({ filename }) => filename.split(/[/\\]/).includes('node_modules') ? undefined : true,
		experimental: {
			async: true
		}
	},
	vitePlugin: {
		inspector: true
	},
	kit: {
		experimental: {
			remoteFunctions: true
		},

		adapter: adapter()
	}
};

export default config;
