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

export const MAX_MAINTENANCE_IMAGE_SIZE = 10 * 1024 * 1024;

const imageTypes = [
	{ extension: 'jpg', mimeType: 'image/jpeg', matches: (b: Uint8Array) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
	{ extension: 'png', mimeType: 'image/png', matches: (b: Uint8Array) => ascii(b, 1, 4) === 'PNG' && b[0] === 0x89 },
	{ extension: 'gif', mimeType: 'image/gif', matches: (b: Uint8Array) => ascii(b, 0, 6) === 'GIF87a' || ascii(b, 0, 6) === 'GIF89a' },
	{ extension: 'webp', mimeType: 'image/webp', matches: (b: Uint8Array) => ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP' }
] as const;

function ascii(bytes: Uint8Array, start: number, end: number) {
	return String.fromCharCode(...bytes.slice(start, end));
}

function maintenanceImageDirectory() {
	return join(getUploadDirectory(), 'maintenance');
}

export async function storeMaintenanceImage(file: File) {
	if (file.size > MAX_MAINTENANCE_IMAGE_SIZE) {
		throw new Error('Photo must be 10 MB or smaller.');
	}

	const bytes = new Uint8Array(await file.arrayBuffer());
	// Trust the file contents rather than the name or type the browser reported.
	const type = imageTypes.find((candidate) => candidate.matches(bytes));
	if (!type) {
		throw new Error('Choose a JPEG, PNG, WebP, or GIF photo.');
	}

	const filename = `${crypto.randomUUID()}.${type.extension}`;
	const directory = maintenanceImageDirectory();
	await mkdir(directory, { recursive: true });
	await writeFile(join(directory, filename), bytes, { flag: 'wx' });

	return { filename, mimeType: type.mimeType };
}

/** Expects a filename already checked with isMaintenanceImageFilename. */
export async function readMaintenanceImage(filename: string) {
	const extension = filename.slice(filename.lastIndexOf('.') + 1);
	const type = imageTypes.find((candidate) => candidate.extension === extension);
	if (!type) throw new Error('Unsupported image type.');

	return { bytes: await readFile(join(maintenanceImageDirectory(), filename)), mimeType: type.mimeType };
}

export async function removeInsurancePdf(storageFilename: string | null) {
	if (!storageFilename) return;

	try {
		await unlink(join(getUploadDirectory(), storageFilename));
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
	}
}
