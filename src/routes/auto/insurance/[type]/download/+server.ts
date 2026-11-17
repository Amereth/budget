import { error } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';

import { readInsuranceDocument } from '$lib/server/auto-storage';
import { db } from '$lib/server/db';
import { carInsurance, cars } from '$lib/server/db/schema';

import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params, locals }) => {
	if (!locals.user) error(401, 'Unauthorized');
	if (params.type !== 'ukrainian' && params.type !== 'green_card') error(404, 'Document not found');

	const car = db.select().from(cars).where(eq(cars.isDefault, true)).get();
	if (!car) error(404, 'Document not found');

	const insurance = db
		.select()
		.from(carInsurance)
		.where(eq(carInsurance.carId, car.id))
		.all()
		.find((row) => row.type === params.type);
	if (!insurance?.storageFilename || !insurance.originalFilename) error(404, 'Document not found');

	try {
		const file = await readInsuranceDocument(insurance.storageFilename);
		const encodedFilename = encodeURIComponent(insurance.originalFilename);
		// ASCII fallback for clients that ignore filename*; keeps the extension so the file still opens.
		const extension = /\.[a-z0-9]{1,10}$/i.exec(insurance.originalFilename)?.[0] ?? '';

		return new Response(file, {
			headers: {
				'Content-Type': insurance.mimeType ?? 'application/octet-stream',
				'Content-Length': String(file.byteLength),
				'Content-Disposition': `attachment; filename="insurance${extension}"; filename*=UTF-8''${encodedFilename}`,
				'Cache-Control': 'private, no-store',
				'X-Content-Type-Options': 'nosniff',
				// Any file type can be uploaded, so never let one run as a page on this site.
				'Content-Security-Policy': 'sandbox'
			}
		});
	} catch {
		error(404, 'Document file not found');
	}
};
