import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url }) => ({
	invite: url.searchParams.get('invite') ?? ''
});
