import { migrate } from 'drizzle-orm/bun-sqlite/migrator';

import { db } from '.';

migrate(db, { migrationsFolder: 'drizzle' });

console.log('SQLite migrations applied.');
