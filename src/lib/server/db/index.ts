import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

import { drizzle } from 'drizzle-orm/bun-sqlite';

import * as schema from './schema';

const databaseUrl = process.env.DATABASE_URL ?? 'data/budget.sqlite';
const databasePath = databaseUrl.startsWith('file:') ? databaseUrl.slice('file:'.length) : databaseUrl;
const resolvedDatabasePath = resolve(databasePath);

mkdirSync(dirname(resolvedDatabasePath), { recursive: true });

export const db = drizzle({
	connection: {
		source: resolvedDatabasePath,
		create: true,
		readwrite: true
	},
	schema
});
