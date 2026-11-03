import { MAINTENANCE_IMAGE_BASE_PATH } from './maintenance-images'

const MAX_DIMENSION = 2048

/**
 * Re-encodes photos in the browser: phone photos shrink to a reasonable size, HEIC becomes JPEG
 * where the browser can decode it, and EXIF data such as GPS location is dropped.
 */
async function prepareImage(file: File): Promise<Blob> {
	// Redrawing a GIF would drop its animation.
	if (file.type === 'image/gif') return file

	let bitmap: ImageBitmap
	try {
		bitmap = await createImageBitmap(file)
	} catch {
		// Let the server decide whether it is an image it accepts.
		return file
	}

	const scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height))
	const canvas = document.createElement('canvas')
	canvas.width = Math.max(1, Math.round(bitmap.width * scale))
	canvas.height = Math.max(1, Math.round(bitmap.height * scale))
	canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
	bitmap.close()

	// PNG keeps screenshots sharp and transparency intact.
	const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg'
	const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.85))
	return blob ?? file
}

export async function uploadMaintenanceImage(file: File) {
	const image = await prepareImage(file)
	const body = new FormData()
	body.set('file', image, image === file ? file.name : image.type === 'image/png' ? 'photo.png' : 'photo.jpg')

	const response = await fetch(MAINTENANCE_IMAGE_BASE_PATH, { method: 'POST', body })
	const result = (await response.json().catch(() => null)) as { url?: string; message?: string } | null
	if (!response.ok || !result?.url) {
		throw new Error(result?.message ?? 'Photo could not be uploaded.')
	}
	return result.url
}
