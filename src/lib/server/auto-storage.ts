import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const MAX_PDF_SIZE = 50 * 1024 * 1024;

function getUploadDirectory() {
	const databaseUrl = process.env.DATABASE_URL ?? 'data/budget.sqlite';
	const databasePath = databaseUrl.startsWith('file:') ? databaseUrl.slice('file:'.length) : databaseUrl;

	return join(dirname(databasePath), 'uploads', 'auto');
}

export async function storeInsurancePdf(file: File) {
	if (file.size > MAX_PDF_SIZE) {
		throw new Error('PDF must be 50 MB or smaller.');
	}

	const bytes = new Uint8Array(await file.arrayBuffer());
	const signature = new TextDecoder().decode(bytes.slice(0, 5));

	if (signature !== '%PDF-') {
		throw new Error('Choose a valid PDF file.');
	}

	const storageFilename = `${crypto.randomUUID()}.pdf`;
	const uploadDirectory = getUploadDirectory();
	await mkdir(uploadDirectory, { recursive: true });
	await writeFile(join(uploadDirectory, storageFilename), bytes, { flag: 'wx' });

	return {
		storageFilename,
		originalFilename: file.name.trim() || 'insurance.pdf',
		mimeType: 'application/pdf',
		fileSize: file.size
	};
}

export function readInsurancePdf(storageFilename: string) {
	return readFile(join(getUploadDirectory(), storageFilename));
}

export async function removeInsurancePdf(storageFilename: string | null) {
	if (!storageFilename) return;

	try {
		await unlink(join(getUploadDirectory(), storageFilename));
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
	}
}
