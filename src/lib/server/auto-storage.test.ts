import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { isMaintenanceImageFilename, isMaintenanceImagePath } from '$lib/maintenance-images';

import { readMaintenanceImage, storeMaintenanceImage } from './auto-storage';

let directory: string;
let previousDatabaseUrl: string | undefined;

beforeAll(() => {
	directory = mkdtempSync(join(tmpdir(), 'budget-storage-test-'));
	previousDatabaseUrl = process.env.DATABASE_URL;
	// Uploads are stored next to the database file.
	process.env.DATABASE_URL = join(directory, 'test.sqlite');
});

afterAll(() => {
	if (previousDatabaseUrl === undefined) delete process.env.DATABASE_URL;
	else process.env.DATABASE_URL = previousDatabaseUrl;
	rmSync(directory, { recursive: true, force: true });
});

const signatures = {
	jpg: [0xff, 0xd8, 0xff, 0xe0],
	png: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
	gif: [...'GIF89a'].map((char) => char.charCodeAt(0)),
	webp: [...'RIFF\0\0\0\0WEBP'].map((char) => char.charCodeAt(0))
};

describe('maintenance photos', () => {
	test.each(Object.entries(signatures))('stores %s photos by their contents, not their name', async (extension, bytes) => {
		const file = new File([new Uint8Array([...bytes, 1, 2, 3])], 'photo.txt', { type: 'text/plain' });
		const { filename } = await storeMaintenanceImage(file);

		expect(filename.endsWith(`.${extension}`)).toBe(true);
		expect(isMaintenanceImageFilename(filename)).toBe(true);
		const stored = await readMaintenanceImage(filename);
		expect([...stored.bytes]).toEqual([...bytes, 1, 2, 3]);
	});

	test('rejects files that are not supported images, and oversized photos', async () => {
		const html = new File(['<svg onload="alert(1)"></svg>'], 'photo.jpg', { type: 'image/jpeg' });
		await expect(storeMaintenanceImage(html)).rejects.toThrow('Choose a JPEG, PNG, WebP, or GIF photo.');

		const huge = new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'huge.jpg', { type: 'image/jpeg' });
		await expect(storeMaintenanceImage(huge)).rejects.toThrow('Photo must be 10 MB or smaller.');
	});

	test('only accepts generated filenames and paths', () => {
		const name = '0f8fad5b-d9cb-469f-a165-70867728950e.png';
		expect(isMaintenanceImagePath(`/auto/maintenance/images/${name}`)).toBe(true);
		for (const path of [
			`/auto/maintenance/images/../${name}`,
			`https://example.com/auto/maintenance/images/${name}`,
			`/auto/maintenance/images/${name}?x`,
			`/auto/maintenance/images/0F8FAD5B-D9CB-469F-A165-70867728950E.png`,
			'/auto/maintenance/images/0f8fad5b-d9cb-469f-a165-70867728950e.svg'
		]) {
			expect(isMaintenanceImagePath(path)).toBe(false);
		}
	});
});
