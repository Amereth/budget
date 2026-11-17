import { fail } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';

import { toAmount } from '$lib/amount';
import { removeInsuranceDocument, storeInsuranceDocument } from '$lib/server/auto-storage';
import { db } from '$lib/server/db';
import { carInsurance, cars } from '$lib/server/db/schema';

import type { Actions, PageServerLoad } from './$types';

const insuranceTypes = ['ukrainian', 'green_card'] as const;
type InsuranceType = (typeof insuranceTypes)[number];

function textValue(data: FormData, name: string) {
	const value = data.get(name);
	return typeof value === 'string' ? value.trim() : '';
}

function getDefaultCar() {
	return db.select().from(cars).where(eq(cars.isDefault, true)).get() ?? null;
}

function parseInsuranceType(value: string): InsuranceType | null {
	return insuranceTypes.find((type) => type === value) ?? null;
}

function isDecimal(value: string) {
	return /^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value);
}

function isValidDate(value: string) {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
	const date = new Date(`${value}T00:00:00Z`);
	return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export const load: PageServerLoad = () => {
	const car = getDefaultCar();
	const insuranceRows = car
		? db.select().from(carInsurance).where(eq(carInsurance.carId, car.id)).all()
		: [];

	return {
		car,
		insurance: Object.fromEntries(insuranceRows.map((insurance) => [insurance.type, insurance]))
	};
};

export const actions: Actions = {
	saveCar: async ({ request, locals }) => {
		if (!locals.user) return fail(401, { action: 'car', error: 'Unauthorized.' });

		const data = await request.formData();
		const model = textValue(data, 'model');
		const year = Number(textValue(data, 'year'));
		const vin = textValue(data, 'vin').toUpperCase();
		const registrationNumber = textValue(data, 'registrationNumber').toUpperCase();
		const lpgInstalledOn = textValue(data, 'lpgInstalledOn');
		const lpgInstalledMileage = textValue(data, 'lpgInstalledMileage');
		const lpgModeBenzineShare = textValue(data, 'lpgModeBenzineShare');
		const maximumYear = new Date().getFullYear() + 1;

		if (!model) return fail(400, { action: 'car', error: 'Model is required.' });
		if (!Number.isInteger(year) || year < 1886 || year > maximumYear) {
			return fail(400, { action: 'car', error: `Year must be between 1886 and ${maximumYear}.` });
		}
		if (!vin) return fail(400, { action: 'car', error: 'VIN is required.' });
		if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) {
			return fail(400, { action: 'car', error: 'VIN must contain 17 valid characters.' });
		}
		if (!registrationNumber) {
			return fail(400, { action: 'car', error: 'Registration number is required.' });
		}
		if (lpgInstalledOn && !isValidDate(lpgInstalledOn)) {
			return fail(400, { action: 'car', error: 'Choose a valid LPG installation date.' });
		}
		if (lpgInstalledMileage && (!isDecimal(lpgInstalledMileage) || !toAmount(lpgInstalledMileage).isGreaterThan(0))) {
			return fail(400, { action: 'car', error: 'LPG installation mileage must be a positive number.' });
		}
		if (lpgModeBenzineShare && (!isDecimal(lpgModeBenzineShare) || !toAmount(lpgModeBenzineShare).isLessThan(100))) {
			return fail(400, { action: 'car', error: 'Benzine share must be a percentage from 0 to below 100.' });
		}

		const car = getDefaultCar();
		const values = {
			model,
			year,
			vin,
			registrationNumber,
			lpgInstalledOn: lpgInstalledOn || null,
			lpgInstalledMileage: lpgInstalledMileage || null,
			lpgModeBenzineShare: lpgModeBenzineShare || null,
			updatedAt: new Date().toISOString()
		};

		if (car) {
			db.update(cars).set(values).where(eq(cars.id, car.id)).run();
		} else {
			db.insert(cars).values({ ...values, isDefault: true }).run();
		}

		return { action: 'car', success: 'Car information saved.' };
	},

	saveInsurance: async ({ request, locals }) => {
		if (!locals.user) return fail(401, { action: 'insurance', error: 'Unauthorized.' });

		const car = getDefaultCar();
		if (!car) return fail(400, { action: 'insurance', error: 'Add the car before insurance.' });

		const data = await request.formData();
		const insuranceType = parseInsuranceType(textValue(data, 'type'));
		const startsOn = textValue(data, 'startsOn');
		const endsOn = textValue(data, 'endsOn');
		const fileValue = data.get('document');
		const file = fileValue instanceof File && fileValue.size > 0 ? fileValue : null;
		const removeDocument = !file && data.get('removeDocument') === 'on';

		if (!insuranceType) return fail(400, { action: 'insurance', error: 'Invalid insurance type.' });
		if (!/^\d{4}-\d{2}-\d{2}$/.test(startsOn) || !/^\d{4}-\d{2}-\d{2}$/.test(endsOn)) {
			return fail(400, { action: insuranceType, error: 'Start and end dates are required.' });
		}
		if (startsOn > endsOn) {
			return fail(400, { action: insuranceType, error: 'End date cannot be before start date.' });
		}

		const existing = db
			.select()
			.from(carInsurance)
			.where(eq(carInsurance.carId, car.id))
			.all()
			.find((insurance) => insurance.type === insuranceType);
		let storedFile: Awaited<ReturnType<typeof storeInsuranceDocument>> | null = null;

		try {
			if (file) storedFile = await storeInsuranceDocument(file);

			const now = new Date().toISOString();
			const documentValues = storedFile
				? { ...storedFile, uploadedAt: now }
				: removeDocument
					? {
							originalFilename: null,
							storageFilename: null,
							mimeType: null,
							fileSize: null,
							uploadedAt: null
						}
					: {};

			if (existing) {
				db.update(carInsurance)
					.set({ startsOn, endsOn, updatedAt: now, ...documentValues })
					.where(eq(carInsurance.id, existing.id))
					.run();
			} else {
				db.insert(carInsurance)
					.values({ carId: car.id, type: insuranceType, startsOn, endsOn, ...documentValues })
					.run();
			}

			if ((storedFile || removeDocument) && existing?.storageFilename) {
				await removeInsuranceDocument(existing.storageFilename);
			}
		} catch (error) {
			if (storedFile) await removeInsuranceDocument(storedFile.storageFilename);
			return fail(400, {
				action: insuranceType,
				error: error instanceof Error ? error.message : 'Could not save insurance.'
			});
		}

		return { action: insuranceType, success: 'Insurance information saved.' };
	}
};
