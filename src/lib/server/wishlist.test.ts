import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';

import type { db } from './db';
import * as schema from './db/schema';
import { deleteWish, loadWishlist, readWishValues, saveWish, WishlistError, type WishValues } from './wishlist';

let database: typeof db;
const emptyWish: WishValues = { name: '', link: '', tag: '', isPrivate: false };

beforeEach(() => {
	database = drizzle({ connection: { source: ':memory:' }, schema });
	database.$client.exec('PRAGMA foreign_keys = ON');
	migrate(database, { migrationsFolder: 'drizzle' });
	for (const name of ['Alice', 'Bob', 'Carol']) {
		database.insert(schema.user).values({
			id: name.toLowerCase(), name, authKey: `${name}@test.invalid`,
			createdAt: new Date(), updatedAt: new Date()
		}).run();
	}
});

afterEach(() => database.$client.close());

function add(userId = 'alice', values: Partial<WishValues> = {}) {
	return saveWish(database, userId, { ...emptyWish, ...values });
}

describe('wishlists', () => {
	test('every user has a wishlist before adding a wish; user list includes only display data', () => {
		const loaded = loadWishlist(database, 'alice');
		expect(loaded).toMatchObject({ selectedUser: { id: 'alice' }, isOwnWishlist: true, wishes: [], filterTags: [], tagSuggestions: [] });
		expect(loaded.users).toEqual([
			{ id: 'alice', name: 'Alice' }, { id: 'bob', name: 'Bob' }, { id: 'carol', name: 'Carol' }
		]);
		expect(loadWishlist(database, 'alice', 'carol').wishes).toEqual([]);
		expect(() => loadWishlist(database, 'alice', 'missing')).toThrow(WishlistError);
	});

	test('accepts a name, a link, or both and saves against the authenticated user', () => {
		add('alice', { name: 'Book' });
		add('bob', { link: 'https://example.com/gift' });
		add('carol', { name: 'Camera', link: 'https://example.com/camera' });
		expect(database.select().from(schema.wishes).all()).toMatchObject([
			{ userId: 'alice', name: 'Book', link: null, tagId: null, isPrivate: false },
			{ userId: 'bob', name: null, link: 'https://example.com/gift', tagId: null, isPrivate: false },
			{ userId: 'carol', name: 'Camera', link: 'https://example.com/camera', tagId: null, isPrivate: false }
		]);
		expect(loadWishlist(database, 'alice').wishes).toHaveLength(1);
	});

	test('rejects missing or whitespace-only names and links before creating wishes or tags', () => {
		for (const values of [{}, { name: '  ' }, { link: ' \t ' }, { name: '  ', link: '\n', tag: 'Not saved', isPrivate: true }]) {
			expect(() => add('alice', values)).toThrow('Enter a name or a link.');
		}
		expect(database.select().from(schema.wishes).all()).toEqual([]);
		expect(database.select().from(schema.wishlistTags).all()).toEqual([]);
	});

	test('rejects clearing both name and link while editing without changing the wish or tags', () => {
		const id = add('alice', { name: 'Camera', link: 'https://example.com/camera', tag: 'Gifts', isPrivate: true });
		const original = database.select().from(schema.wishes).get();
		for (const values of [emptyWish, { ...emptyWish, name: '  ', link: '\n', tag: 'Not saved' }]) {
			expect(() => saveWish(database, 'alice', values, id)).toThrow('Enter a name or a link.');
		}
		expect(database.select().from(schema.wishes).get()).toEqual(original);
		expect(loadWishlist(database, 'alice').tagSuggestions.map((tag) => tag.name)).toEqual(['Gifts']);
	});

	test('private wishes and their tags never appear in another user’s page data', () => {
		add('alice', { name: 'Book', tag: 'Reading' });
		add('alice', { name: 'Private journal', tag: 'Secret plans', link: 'https://example.com/private', isPrivate: true });
		add('bob', { name: 'Bob only', tag: 'Bob private tag', isPrivate: true });
		const mine = loadWishlist(database, 'alice');
		expect(mine.wishes.map((wish) => wish.name)).toEqual(['Private journal', 'Book']);
		expect(mine.tagSuggestions.map((tag) => tag.name)).toEqual(['Reading', 'Secret plans']);
		const visitor = loadWishlist(database, 'bob', 'alice');
		expect(visitor.wishes.map((wish) => wish.name)).toEqual(['Book']);
		expect(visitor.filterTags.map((tag) => tag.name)).toEqual(['Reading']);
		expect(visitor.tagSuggestions).toEqual([]);
		for (const secret of ['Private journal', 'Secret plans', 'https://example.com/private', 'Bob only', 'Bob private tag']) {
			expect(JSON.stringify(visitor)).not.toContain(secret);
		}
		expect(loadWishlist(database, 'alice', 'bob')).toMatchObject({ wishes: [], filterTags: [], tagSuggestions: [] });
	});

	test('tags are reused case-insensitively within one user and retained as suggestions', () => {
		const first = add('alice', { name: 'First book', tag: 'Books' });
		const second = add('alice', { name: 'Second book', tag: 'books' });
		add('bob', { name: 'Another book', tag: 'Books' });
		const alice = loadWishlist(database, 'alice');
		const bob = loadWishlist(database, 'bob');
		expect(alice.filterTags).toHaveLength(1);
		expect(alice.wishes[0].tag?.id).toBe(alice.wishes[1].tag?.id);
		expect(alice.tagSuggestions[0].id).not.toBe(bob.tagSuggestions[0].id);
		deleteWish(database, 'alice', first);
		deleteWish(database, 'alice', second);
		expect(loadWishlist(database, 'alice')).toMatchObject({ wishes: [], filterTags: [], tagSuggestions: [{ name: 'Books' }] });
	});

	test('only the owner can edit or delete a wish, with no tag created on rejected edits', () => {
		const id = add('alice', { name: 'Original', isPrivate: true });
		expect(() => saveWish(database, 'bob', { ...emptyWish, name: 'Changed', tag: 'Injected' }, id)).toThrow('Wish was not found.');
		expect(() => deleteWish(database, 'bob', id)).toThrow('Wish was not found.');
		expect(() => deleteWish(database, 'alice', id + 1)).toThrow('Wish was not found.');
		expect(database.select().from(schema.wishlistTags).all()).toEqual([]);
		expect(loadWishlist(database, 'alice').wishes[0]).toMatchObject({ name: 'Original', isPrivate: true });
		deleteWish(database, 'alice', id);
		expect(loadWishlist(database, 'alice').wishes).toEqual([]);
	});

	test('editing updates privacy immediately and can keep only a name or only a link', () => {
		const id = add('alice', { name: 'Public', tag: 'Gifts' });
		expect(loadWishlist(database, 'bob', 'alice').wishes).toHaveLength(1);
		saveWish(database, 'alice', { ...emptyWish, name: 'Private now', tag: 'Secret', isPrivate: true }, id);
		expect(loadWishlist(database, 'bob', 'alice')).toMatchObject({ wishes: [], filterTags: [] });
		saveWish(database, 'alice', { ...emptyWish, link: 'https://example.com/gift' }, id);
		expect(loadWishlist(database, 'bob', 'alice').wishes).toEqual([
			{ id, name: null, link: 'https://example.com/gift', tag: null, isPrivate: false }
		]);
		saveWish(database, 'alice', { ...emptyWish, name: 'Gift' }, id);
		expect(loadWishlist(database, 'bob', 'alice').wishes).toEqual([
			{ id, name: 'Gift', link: null, tag: null, isPrivate: false }
		]);
	});

	test.each(['javascript:alert(1)', 'data:text/html,bad', 'file:///tmp/test', '//example.com', 'not a link'])('rejects unsafe or invalid links: %s', (link) => {
		expect(() => add('alice', { link, tag: 'Not saved' })).toThrow('Enter a valid link');
		expect(database.select().from(schema.wishes).all()).toEqual([]);
		expect(database.select().from(schema.wishlistTags).all()).toEqual([]);
	});

	test('trims form input and reads omitted or checked privacy', () => {
		const data = new FormData();
		expect(readWishValues(data)).toEqual(emptyWish);
		data.set('name', '  Camera  ');
		data.set('link', '  https://example.com/camera  ');
		data.set('tag', '  Photography  ');
		data.set('isPrivate', 'on');
		expect(readWishValues(data)).toEqual({ name: 'Camera', link: 'https://example.com/camera', tag: 'Photography', isPrivate: true });
	});

	test('validates field limits before creating a wish or tag', () => {
		for (const values of [{ name: 'n'.repeat(201) }, { tag: 't'.repeat(81) }, { link: `https://example.com/${'x'.repeat(2048)}` }]) {
			expect(() => add('alice', { name: 'Gift', ...values })).toThrow(WishlistError);
		}
		expect(database.select().from(schema.wishes).all()).toEqual([]);
		expect(database.select().from(schema.wishlistTags).all()).toEqual([]);
	});
});
