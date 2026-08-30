import { eq } from 'drizzle-orm';

import { db } from '$lib/server/db';
import { carInsurance, cars } from '$lib/server/db/schema';

import type { PageServerLoad } from './$types';

export const load: PageServerLoad = () => {
	const car = db.select().from(cars).where(eq(cars.isDefault, true)).get() ?? null;
	const insuranceRows = car
		? db.select().from(carInsurance).where(eq(carInsurance.carId, car.id)).all()
		: [];

	return {
		car,
		insurance: {
			ukrainian: insuranceRows.find((insurance) => insurance.type === 'ukrainian') ?? null,
			green_card: insuranceRows.find((insurance) => insurance.type === 'green_card') ?? null
		}
	};
};
