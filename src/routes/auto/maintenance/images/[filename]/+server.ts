import { error } from '@sveltejs/kit';

import { isMaintenanceImageFilename } from '$lib/maintenance-images';
import { readMaintenanceImage } from '$lib/server/auto-storage';

import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params, locals }) => {
	if (!locals.user) error(401, 'Unauthorized.');
	// Also rejects anything that could escape the upload directory.
	if (!isMaintenanceImageFilename(params.filename)) error(404, 'Photo not found.');

	let image: Awaited<ReturnType<typeof readMaintenanceImage>>;
	try {
		image = await readMaintenanceImage(params.filename);
	} catch {
		error(404, 'Photo not found.');
	}

	return new Response(image.bytes, {
		headers: {
			'Content-Type': image.mimeType,
			'Content-Length': String(image.bytes.byteLength),
			// Filenames are random and never reused, so the bytes never change.
			'Cache-Control': 'private, max-age=31536000, immutable',
			'X-Content-Type-Options': 'nosniff'
		}
	});
};
