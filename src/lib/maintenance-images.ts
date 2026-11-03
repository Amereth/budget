export const MAINTENANCE_IMAGE_BASE_PATH = '/auto/maintenance/images';

const filenamePattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:jpg|png|webp|gif)$/;

export function isMaintenanceImageFilename(filename: string) {
	return filenamePattern.test(filename);
}

export function isMaintenanceImagePath(path: string) {
	const prefix = `${MAINTENANCE_IMAGE_BASE_PATH}/`;
	return path.startsWith(prefix) && isMaintenanceImageFilename(path.slice(prefix.length));
}
