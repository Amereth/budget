import { and, asc, desc, eq } from 'drizzle-orm';

import type { db } from './db';
import { user, wishes, wishlistTags } from './db/schema';

export type WishValues = { name: string; link: string; tag: string; isPrivate: boolean };

export class WishlistError extends Error {
	constructor(message: string, public status: 400 | 404 = 400) {
		super(message);
	}
}

export function readWishValues(data: FormData): WishValues {
	const text = (key: string) => {
		const value = data.get(key);
		return typeof value === 'string' ? value.trim() : '';
	};
	return {
		name: text('name'),
		link: text('link'),
		tag: text('tag'),
		isPrivate: data.get('isPrivate') === 'on'
	};
}

export function loadWishlist(database: typeof db, viewerId: string, ownerId = viewerId) {
	const users = database.select({ id: user.id, name: user.name }).from(user)
		.orderBy(asc(user.name), asc(user.id)).all();
	const selectedUser = users.find((person) => person.id === ownerId);
	if (!selectedUser) throw new WishlistError('Wishlist was not found.', 404);

	const isOwnWishlist = viewerId === ownerId;
	// Apply visibility before reading tags or returning any data to the browser.
	const visibleWishes = database.select({
		id: wishes.id,
		name: wishes.name,
		link: wishes.link,
		isPrivate: wishes.isPrivate,
		tag: { id: wishlistTags.id, name: wishlistTags.name }
	}).from(wishes)
		.leftJoin(wishlistTags, eq(wishes.tagId, wishlistTags.id))
		.where(and(eq(wishes.userId, ownerId), isOwnWishlist ? undefined : eq(wishes.isPrivate, false)))
		.orderBy(desc(wishes.id)).all();
	const filterTags = [...new Map(visibleWishes.flatMap((wish) =>
		wish.tag ? [[wish.tag.id, wish.tag] as const] : []
	)).values()].sort((a, b) => a.name.localeCompare(b.name));

	return {
		users,
		selectedUser,
		currentUserId: viewerId,
		isOwnWishlist,
		wishes: visibleWishes,
		filterTags,
		tagSuggestions: isOwnWishlist
			? database.select({ id: wishlistTags.id, name: wishlistTags.name }).from(wishlistTags)
				.where(eq(wishlistTags.userId, viewerId)).orderBy(asc(wishlistTags.name)).all()
			: []
	};
}

export function saveWish(database: typeof db, userId: string, values: WishValues, id?: number) {
	if (!values.name.trim() && !values.link.trim()) {
		throw new WishlistError('Enter a name or a link.');
	}
	if (values.name.length > 200) throw new WishlistError('Name must be 200 characters or fewer.');
	if (values.tag.length > 80) throw new WishlistError('Tag must be 80 characters or fewer.');
	if (values.link.length > 2048) throw new WishlistError('Link must be 2048 characters or fewer.');
	if (values.link) {
		let link: URL;
		try { link = new URL(values.link); }
		catch { throw new WishlistError('Enter a valid link starting with https:// or http://.'); }
		if (link.protocol !== 'https:' && link.protocol !== 'http:') {
			throw new WishlistError('Enter a valid link starting with https:// or http://.');
		}
	}

	return database.transaction((tx) => {
		if (id !== undefined && !tx.select({ id: wishes.id }).from(wishes)
			.where(and(eq(wishes.id, id), eq(wishes.userId, userId))).get()) {
			throw new WishlistError('Wish was not found.', 404);
		}
		let tagId: number | null = null;
		if (values.tag) {
			const normalizedName = values.tag.toLowerCase();
			tx.insert(wishlistTags).values({ userId, name: values.tag, normalizedName })
				.onConflictDoNothing().run();
			tagId = tx.select({ id: wishlistTags.id }).from(wishlistTags)
				.where(and(eq(wishlistTags.userId, userId), eq(wishlistTags.normalizedName, normalizedName)))
				.get()!.id;
		}
		const row = { name: values.name || null, link: values.link || null, tagId, isPrivate: values.isPrivate };
		if (id !== undefined) {
			return tx.update(wishes).set(row).where(and(eq(wishes.id, id), eq(wishes.userId, userId)))
				.returning({ id: wishes.id }).get()!.id;
		}
		return tx.insert(wishes).values({ ...row, userId }).returning({ id: wishes.id }).get().id;
	});
}

export function deleteWish(database: typeof db, userId: string, id: number) {
	const deleted = database.delete(wishes).where(and(eq(wishes.id, id), eq(wishes.userId, userId)))
		.returning({ id: wishes.id }).get();
	if (!deleted) throw new WishlistError('Wish was not found.', 404);
}
