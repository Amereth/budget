import { error, json } from '@sveltejs/kit';

import { MAINTENANCE_IMAGE_BASE_PATH } from '$lib/maintenance-images';
import { storeMaintenanceImage } from '$lib/server/auto-storage';

import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.user) error(401, 'Unauthorized.');

	const file = (await request.formData()).get('file');
	if (!(file instanceof File) || file.size === 0) error(400, 'Choose a photo to upload.');

	try {
		const { filename } = await storeMaintenanceImage(file);
		return json({ url: `${MAINTENANCE_IMAGE_BASE_PATH}/${filename}` }, { status: 201 });
	} catch (cause) {
		error(400, cause instanceof Error ? cause.message : 'Photo could not be saved.');
	}
};
