import { error, fail, redirect } from '@sveltejs/kit';

import { db } from '$lib/server/db';
import { deleteWish, loadWishlist, readWishValues, saveWish, WishlistError } from '$lib/server/wishlist';

import type { Actions, PageServerLoad } from './$types';

function wishId(value: FormDataEntryValue | string | null) {
	const id = typeof value === 'string' && /^[1-9]\d*$/.test(value) ? Number(value) : NaN;
	if (!Number.isSafeInteger(id)) throw new WishlistError('Wish was not found.', 404);
	return id;
}

export const load: PageServerLoad = ({ locals, url }) => {
	if (!locals.user) error(401, 'Unauthorized.');
	try {
		const wishlist = loadWishlist(db, locals.user.id, url.searchParams.get('user') ?? locals.user.id);
		const editId = url.searchParams.has('edit') ? wishId(url.searchParams.get('edit')) : null;
		const editingWish = editId === null ? null : wishlist.wishes.find((wish) => wish.id === editId);
		if (editId !== null && (!wishlist.isOwnWishlist || !editingWish)) {
			throw new WishlistError('Wish was not found.', 404);
		}
		const activeTagId = wishlist.filterTags.find((tag) => String(tag.id) === url.searchParams.get('tag'))?.id ?? null;
		return { ...wishlist, editingWish: editingWish ?? null, activeTagId };
	} catch (cause) {
		if (cause instanceof WishlistError) error(cause.status, cause.message);
		throw cause;
	}
};

export const actions = {
	save: async ({ request, locals }) => {
		if (!locals.user) error(401, 'Unauthorized.');
		const data = await request.formData();
		const values = readWishValues(data);
		try {
			const id = data.has('id') ? wishId(data.get('id')) : undefined;
			saveWish(db, locals.user.id, values, id);
		} catch (cause) {
			if (cause instanceof WishlistError) return fail(cause.status, { error: cause.message, values });
			throw cause;
		}
		redirect(303, '/wishlist');
	},
	delete: async ({ request, locals }) => {
		if (!locals.user) error(401, 'Unauthorized.');
		const data = await request.formData();
		try {
			deleteWish(db, locals.user.id, wishId(data.get('id')));
		} catch (cause) {
			if (cause instanceof WishlistError) return fail(cause.status, { error: cause.message, values: undefined });
			throw cause;
		}
		redirect(303, '/wishlist');
	}
} satisfies Actions;
