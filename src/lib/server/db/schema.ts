import { relations, sql } from 'drizzle-orm';
import {
	type AnySQLiteColumn,
	index,
	integer,
	primaryKey,
	sqliteTable,
	text,
	uniqueIndex
} from 'drizzle-orm/sqlite-core';

export const user = sqliteTable(
	'user',
	{
		id: text('id').primaryKey(),
		name: text('name').notNull(),
		authKey: text('auth_key').notNull(),
		authKeyVerified: integer('auth_key_verified', { mode: 'boolean' }).notNull().default(false),
		image: text('image'),
		color: text('color'),
		role: text('role', { enum: ['owner', 'member'] }).notNull().default('member'),
		createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
		updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull()
	},
	(table) => [uniqueIndex('user_auth_key_idx').on(table.authKey)]
);

export const session = sqliteTable(
	'session',
	{
		id: text('id').primaryKey(),
		expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
		token: text('token').notNull(),
		createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
		updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
		ipAddress: text('ip_address'),
		userAgent: text('user_agent'),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' })
	},
	(table) => [uniqueIndex('session_token_idx').on(table.token), index('session_user_id_idx').on(table.userId)]
);

export const account = sqliteTable(
	'account',
	{
		id: text('id').primaryKey(),
		accountId: text('account_id').notNull(),
		providerId: text('provider_id').notNull(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		accessToken: text('access_token'),
		refreshToken: text('refresh_token'),
		idToken: text('id_token'),
		accessTokenExpiresAt: integer('access_token_expires_at', { mode: 'timestamp' }),
		refreshTokenExpiresAt: integer('refresh_token_expires_at', { mode: 'timestamp' }),
		scope: text('scope'),
		password: text('password'),
		createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
		updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull()
	},
	(table) => [index('account_user_id_idx').on(table.userId)]
);

export const verification = sqliteTable(
	'verification',
	{
		id: text('id').primaryKey(),
		identifier: text('identifier').notNull(),
		value: text('value').notNull(),
		expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
		createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
		updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull()
	},
	(table) => [index('verification_identifier_idx').on(table.identifier)]
);

export const passkey = sqliteTable(
	'passkey',
	{
		id: text('id').primaryKey(),
		name: text('name'),
		publicKey: text('public_key').notNull(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		credentialID: text('credential_id').notNull(),
		counter: integer('counter').notNull(),
		deviceType: text('device_type').notNull(),
		backedUp: integer('backed_up', { mode: 'boolean' }).notNull(),
		transports: text('transports'),
		createdAt: integer('created_at', { mode: 'timestamp' }),
		aaguid: text('aaguid')
	},
	(table) => [
		index('passkey_user_id_idx').on(table.userId),
		index('passkey_credential_id_idx').on(table.credentialID)
	]
);

export const userInvites = sqliteTable(
	'user_invite',
	{
		id: text('id').primaryKey(),
		tokenHash: text('token_hash').notNull(),
		name: text('name').notNull(),
		role: text('role', { enum: ['owner', 'member'] }).notNull().default('member'),
		userId: text('user_id').notNull(),
		expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
		usedAt: integer('used_at', { mode: 'timestamp' }),
		usedByUserId: text('used_by_user_id').references(() => user.id),
		createdByUserId: text('created_by_user_id').references(() => user.id),
		createdAt: integer('created_at', { mode: 'timestamp' })
			.notNull()
			.$defaultFn(() => new Date())
	},
	(table) => [
		uniqueIndex('user_invite_token_hash_idx').on(table.tokenHash),
		uniqueIndex('user_invite_user_id_idx').on(table.userId)
	]
);

// A user's wishes form their single wishlist, including when it is empty.
export const wishlistTags = sqliteTable(
	'wishlist_tag',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		normalizedName: text('normalized_name').notNull()
	},
	(table) => [uniqueIndex('wishlist_tag_user_name_idx').on(table.userId, table.normalizedName)]
);

export const wishes = sqliteTable(
	'wish',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
		name: text('name'),
		link: text('link'),
		tagId: integer('tag_id').references(() => wishlistTags.id, { onDelete: 'set null' }),
		isPrivate: integer('is_private', { mode: 'boolean' }).notNull().default(false),
		createdAt: text('created_at').notNull().default(sql`(datetime('now'))`)
	},
	(table) => [index('wish_user_private_idx').on(table.userId, table.isPrivate)]
);

export const bucketGroups = sqliteTable(
	'bucket_group',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		name: text('name').notNull(),
		parentGroupId: integer('parent_group_id').references((): AnySQLiteColumn => bucketGroups.id),
		createdAt: text('created_at')
			.notNull()
			.default(sql`(datetime('now'))`)
	},
	(table) => [
		index('bucket_group_parent_group_idx').on(table.parentGroupId),
		uniqueIndex('bucket_group_root_name_idx')
			.on(table.name)
			.where(sql`${table.parentGroupId} is null`),
		uniqueIndex('bucket_group_parent_name_idx')
			.on(table.parentGroupId, table.name)
			.where(sql`${table.parentGroupId} is not null`)
	]
);

export const buckets = sqliteTable(
	'bucket',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		name: text('name'),
		kind: text('kind', {
			enum: ['card', 'cash', 'bank', 'crypto_wallet', 'exchange', 'savings', 'other']
		})
			.notNull()
			.default('other'),
		groupId: integer('group_id').references(() => bucketGroups.id, { onDelete: 'set null' }),
		ownerId: text('owner_id').references(() => user.id, { onDelete: 'set null' }),
		assetId: integer('asset_id').references(() => assets.id),
		createdAt: text('created_at')
			.notNull()
			.default(sql`(datetime('now'))`)
	},
	(table) => [
		index('bucket_name_idx').on(table.name),
		index('bucket_group_idx').on(table.groupId),
		index('bucket_owner_idx').on(table.ownerId),
		index('bucket_asset_idx').on(table.assetId)
	]
);

export const bucketTags = sqliteTable(
	'bucket_tag',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		name: text('name').notNull(),
		createdAt: text('created_at')
			.notNull()
			.default(sql`(datetime('now'))`)
	},
	(table) => [uniqueIndex('bucket_tag_name_idx').on(table.name)]
);

export const bucketTagAssignments = sqliteTable(
	'bucket_tag_assignment',
	{
		bucketId: integer('bucket_id')
			.notNull()
			.references(() => buckets.id, { onDelete: 'cascade' }),
		tagId: integer('tag_id')
			.notNull()
			.references(() => bucketTags.id, { onDelete: 'cascade' })
	},
	(table) => [
		primaryKey({ columns: [table.bucketId, table.tagId] }),
		index('bucket_tag_assignment_tag_idx').on(table.tagId)
	]
);

export const assets = sqliteTable(
	'asset',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		code: text('code').notNull(),
		kind: text('kind', { enum: ['fiat', 'crypto', 'other'] }).notNull(),
		network: text('network'),
		decimals: integer('decimals').notNull(),
		createdAt: text('created_at')
			.notNull()
			.default(sql`(datetime('now'))`)
	},
	(table) => [
		index('asset_code_idx').on(table.code),
		index('asset_code_network_idx').on(table.code, table.network)
	]
);

export const txCategories = sqliteTable(
	'tx_category',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		name: text('name').notNull(),
		kind: text('kind', { enum: ['income', 'expense', 'both'] }).notNull().default('both'),
		createdAt: text('created_at')
			.notNull()
			.default(sql`(datetime('now'))`)
	},
	(table) => [uniqueIndex('tx_category_name_idx').on(sql`lower(${table.name})`)]
);

export const labels = sqliteTable(
	'label',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		name: text('name').notNull(),
		createdAt: text('created_at')
			.notNull()
			.default(sql`(datetime('now'))`)
	},
	(table) => [uniqueIndex('label_name_idx').on(table.name)]
);

export const tx = sqliteTable(
	'tx',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		kind: text('kind', { enum: ['income', 'expense'] }).notNull(),
		bucketId: integer('bucket_id')
			.notNull()
			.references(() => buckets.id),
		assetId: integer('asset_id')
			.notNull()
			.references(() => assets.id),
		categoryId: integer('category_id').references(() => txCategories.id),
		amount: text('amount').notNull(),
		description: text('description'),
		occurredOn: text('occurred_on'),
		createdAt: text('created_at')
			.notNull()
			.default(sql`(datetime('now'))`)
	},
	(table) => [
		index('tx_bucket_idx').on(table.bucketId),
		index('tx_asset_idx').on(table.assetId),
		index('tx_category_idx').on(table.categoryId),
		index('tx_occurred_on_idx').on(table.occurredOn)
	]
);

export const corrections = sqliteTable(
	'correction',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		bucketId: integer('bucket_id')
			.notNull()
			.references(() => buckets.id),
		assetId: integer('asset_id')
			.notNull()
			.references(() => assets.id),
		amount: text('amount').notNull(),
		occurredOn: text('occurred_on')
			.notNull()
			.default(sql`(date('now'))`),
		createdAt: text('created_at')
			.notNull()
			.default(sql`(datetime('now'))`)
	},
	(table) => [
		index('correction_bucket_idx').on(table.bucketId),
		index('correction_asset_idx').on(table.assetId),
		index('correction_occurred_on_idx').on(table.occurredOn)
	]
);

export const txLabels = sqliteTable(
	'tx_label',
	{
		txId: integer('tx_id')
			.notNull()
			.references(() => tx.id, { onDelete: 'cascade' }),
		labelId: integer('label_id')
			.notNull()
			.references(() => labels.id, { onDelete: 'cascade' })
	},
	(table) => [
		primaryKey({ columns: [table.txId, table.labelId] }),
		index('tx_label_label_idx').on(table.labelId)
	]
);

export const bucketSwaps = sqliteTable(
	'bucket_swap',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		fromBucketId: integer('from_bucket_id')
			.notNull()
			.references(() => buckets.id),
		fromAssetId: integer('from_asset_id')
			.notNull()
			.references(() => assets.id),
		fromAmount: text('from_amount').notNull(),
		toBucketId: integer('to_bucket_id')
			.notNull()
			.references(() => buckets.id),
		toAssetId: integer('to_asset_id')
			.notNull()
			.references(() => assets.id),
		toAmount: text('to_amount').notNull(),
		description: text('description').notNull(),
		occurredOn: text('occurred_on')
			.notNull()
			.default(sql`(date('now'))`),
		createdAt: text('created_at')
			.notNull()
			.default(sql`(datetime('now'))`)
	},
	(table) => [
		index('bucket_swap_from_bucket_idx').on(table.fromBucketId),
		index('bucket_swap_to_bucket_idx').on(table.toBucketId),
		index('bucket_swap_from_asset_idx').on(table.fromAssetId),
		index('bucket_swap_to_asset_idx').on(table.toAssetId),
		index('bucket_swap_occurred_on_idx').on(table.occurredOn)
	]
);

export const bucketSwapLabels = sqliteTable(
	'bucket_swap_label',
	{
		bucketSwapId: integer('bucket_swap_id')
			.notNull()
			.references(() => bucketSwaps.id, { onDelete: 'cascade' }),
		labelId: integer('label_id')
			.notNull()
			.references(() => labels.id, { onDelete: 'cascade' })
	},
	(table) => [
		primaryKey({ columns: [table.bucketSwapId, table.labelId] }),
		index('bucket_swap_label_label_idx').on(table.labelId)
	]
);

export const cars = sqliteTable(
	'car',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		model: text('model').notNull(),
		year: integer('year').notNull(),
		vin: text('vin'),
		registrationNumber: text('registration_number'),
		lpgInstalledOn: text('lpg_installed_on'),
		lpgInstalledMileage: text('lpg_installed_mileage'),
		// Percentage of the litres burned in LPG + benzine mode that are benzine.
		lpgModeBenzineShare: text('lpg_mode_benzine_share'),
		isDefault: integer('is_default', { mode: 'boolean' }).notNull().default(false),
		createdAt: text('created_at')
			.notNull()
			.default(sql`(datetime('now'))`),
		updatedAt: text('updated_at')
			.notNull()
			.default(sql`(datetime('now'))`)
	},
	(table) => [
		uniqueIndex('car_default_idx')
			.on(table.isDefault)
			.where(sql`${table.isDefault} = 1`)
	]
);

export const carInsurance = sqliteTable(
	'car_insurance',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		carId: integer('car_id')
			.notNull()
			.references(() => cars.id, { onDelete: 'cascade' }),
		type: text('type', { enum: ['ukrainian', 'green_card'] }).notNull(),
		startsOn: text('starts_on'),
		endsOn: text('ends_on'),
		originalFilename: text('original_filename'),
		storageFilename: text('storage_filename'),
		mimeType: text('mime_type'),
		fileSize: integer('file_size'),
		uploadedAt: text('uploaded_at'),
		createdAt: text('created_at')
			.notNull()
			.default(sql`(datetime('now'))`),
		updatedAt: text('updated_at')
			.notNull()
			.default(sql`(datetime('now'))`)
	},
	(table) => [
		uniqueIndex('car_insurance_car_type_idx').on(table.carId, table.type),
		index('car_insurance_car_idx').on(table.carId)
	]
);

export const refuels = sqliteTable(
	'refuel',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		carId: integer('car_id')
			.notNull()
			.references(() => cars.id, { onDelete: 'cascade' }),
		fuelType: text('fuel_type', { enum: ['lpg', 'benzine'] }).notNull(),
		fuelPrice: text('fuel_price'),
		volume: text('volume'),
		currency: text('currency', { enum: ['EUR', 'UAH', 'RON', 'TRY'] }).notNull(),
		occurredAt: text('occurred_at').notNull(),
		mileage: text('mileage').notNull(),
		createdAt: text('created_at')
			.notNull()
			.default(sql`(datetime('now'))`)
	},
	(table) => [index('refuel_car_occurred_at_idx').on(table.carId, table.occurredAt)]
);

// The LPG tank ran dry at this mileage; the car runs on benzine only until the next LPG refuel.
export const benzineTransitions = sqliteTable(
	'benzine_transition',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		carId: integer('car_id')
			.notNull()
			.references(() => cars.id, { onDelete: 'cascade' }),
		mileage: text('mileage').notNull(),
		createdAt: text('created_at')
			.notNull()
			.default(sql`(datetime('now'))`)
	},
	(table) => [index('benzine_transition_car_idx').on(table.carId)]
);

export const exchangeRates = sqliteTable(
	'exchange_rate',
	{
		currency: text('currency').notNull(),
		date: text('date').notNull(),
		// Units of the currency per 1 EUR, as last published on or before the date.
		rate: text('rate').notNull()
	},
	(table) => [primaryKey({ columns: [table.currency, table.date] })]
);

export const maintenanceEvents = sqliteTable(
	'maintenance_event',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		carId: integer('car_id')
			.notNull()
			.references(() => cars.id, { onDelete: 'cascade' }),
		occurredOn: text('occurred_on').notNull(),
		totalSpent: text('total_spent'),
		currency: text('currency', { enum: ['EUR', 'UAH', 'RON'] }).notNull(),
		description: text('description').notNull(),
		mileage: text('mileage'),
		createdAt: text('created_at')
			.notNull()
			.default(sql`(datetime('now'))`)
	},
	(table) => [index('maintenance_event_car_occurred_on_idx').on(table.carId, table.occurredOn)]
);

// Part names are shared by all cars so a part entered once is suggested everywhere.
export const carParts = sqliteTable(
	'car_part',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		name: text('name').notNull(),
		normalizedName: text('normalized_name').notNull()
	},
	(table) => [uniqueIndex('car_part_normalized_name_idx').on(table.normalizedName)]
);

export const carPartTags = sqliteTable(
	'car_part_tag',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		name: text('name').notNull(),
		normalizedName: text('normalized_name').notNull()
	},
	(table) => [uniqueIndex('car_part_tag_normalized_name_idx').on(table.normalizedName)]
);

export const maintenanceEventParts = sqliteTable(
	'maintenance_event_part',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		maintenanceEventId: integer('maintenance_event_id')
			.notNull()
			.references(() => maintenanceEvents.id, { onDelete: 'cascade' }),
		partId: integer('part_id')
			.notNull()
			.references(() => carParts.id),
		// In the currency of the maintenance event.
		price: text('price'),
		// Sanitized rich text HTML.
		description: text('description'),
		// Belongs to this replacement, so retagging a part never rewrites its history.
		tagId: integer('tag_id').references(() => carPartTags.id)
	},
	(table) => [
		uniqueIndex('maintenance_event_part_event_part_idx').on(table.maintenanceEventId, table.partId),
		index('maintenance_event_part_part_idx').on(table.partId),
		index('maintenance_event_part_tag_idx').on(table.tagId)
	]
);

export const bucketGroupRelations = relations(bucketGroups, ({ one, many }) => ({
	parentGroup: one(bucketGroups, {
		fields: [bucketGroups.parentGroupId],
		references: [bucketGroups.id],
		relationName: 'bucketGroupHierarchy'
	}),
	childGroups: many(bucketGroups, { relationName: 'bucketGroupHierarchy' }),
	buckets: many(buckets)
}));

export const bucketRelations = relations(buckets, ({ one, many }) => ({
	group: one(bucketGroups, {
		fields: [buckets.groupId],
		references: [bucketGroups.id]
	}),
	owner: one(user, {
		fields: [buckets.ownerId],
		references: [user.id],
		relationName: 'ownedBuckets'
	}),
	asset: one(assets, {
		fields: [buckets.assetId],
		references: [assets.id]
	}),
	tags: many(bucketTagAssignments),
	tx: many(tx),
	corrections: many(corrections),
	swapsFrom: many(bucketSwaps, { relationName: 'fromBucket' }),
	swapsTo: many(bucketSwaps, { relationName: 'toBucket' })
}));

export const bucketTagRelations = relations(bucketTags, ({ many }) => ({
	buckets: many(bucketTagAssignments)
}));

export const bucketTagAssignmentRelations = relations(bucketTagAssignments, ({ one }) => ({
	bucket: one(buckets, {
		fields: [bucketTagAssignments.bucketId],
		references: [buckets.id]
	}),
	tag: one(bucketTags, {
		fields: [bucketTagAssignments.tagId],
		references: [bucketTags.id]
	})
}));

export const assetRelations = relations(assets, ({ many }) => ({
	buckets: many(buckets),
	tx: many(tx),
	corrections: many(corrections),
	swapsFrom: many(bucketSwaps, { relationName: 'fromAsset' }),
	swapsTo: many(bucketSwaps, { relationName: 'toAsset' })
}));

export const txCategoryRelations = relations(txCategories, ({ many }) => ({
	tx: many(tx)
}));

export const labelRelations = relations(labels, ({ many }) => ({
	txLabels: many(txLabels),
	bucketSwapLabels: many(bucketSwapLabels)
}));

export const txRelations = relations(tx, ({ one, many }) => ({
	bucket: one(buckets, {
		fields: [tx.bucketId],
		references: [buckets.id]
	}),
	asset: one(assets, {
		fields: [tx.assetId],
		references: [assets.id]
	}),
	category: one(txCategories, {
		fields: [tx.categoryId],
		references: [txCategories.id]
	}),
	labels: many(txLabels)
}));

export const correctionRelations = relations(corrections, ({ one }) => ({
	bucket: one(buckets, {
		fields: [corrections.bucketId],
		references: [buckets.id]
	}),
	asset: one(assets, {
		fields: [corrections.assetId],
		references: [assets.id]
	})
}));

export const txLabelRelations = relations(txLabels, ({ one }) => ({
	tx: one(tx, {
		fields: [txLabels.txId],
		references: [tx.id]
	}),
	label: one(labels, {
		fields: [txLabels.labelId],
		references: [labels.id]
	})
}));

export const bucketSwapRelations = relations(bucketSwaps, ({ one, many }) => ({
	fromBucket: one(buckets, {
		fields: [bucketSwaps.fromBucketId],
		references: [buckets.id],
		relationName: 'fromBucket'
	}),
	fromAsset: one(assets, {
		fields: [bucketSwaps.fromAssetId],
		references: [assets.id],
		relationName: 'fromAsset'
	}),
	toBucket: one(buckets, {
		fields: [bucketSwaps.toBucketId],
		references: [buckets.id],
		relationName: 'toBucket'
	}),
	toAsset: one(assets, {
		fields: [bucketSwaps.toAssetId],
		references: [assets.id],
		relationName: 'toAsset'
	}),
	labels: many(bucketSwapLabels)
}));

export const bucketSwapLabelRelations = relations(bucketSwapLabels, ({ one }) => ({
	bucketSwap: one(bucketSwaps, {
		fields: [bucketSwapLabels.bucketSwapId],
		references: [bucketSwaps.id]
	}),
	label: one(labels, {
		fields: [bucketSwapLabels.labelId],
		references: [labels.id]
	})
}));

export const carRelations = relations(cars, ({ many }) => ({
	insurance: many(carInsurance),
	refuels: many(refuels),
	benzineTransitions: many(benzineTransitions),
	maintenanceEvents: many(maintenanceEvents)
}));

export const carInsuranceRelations = relations(carInsurance, ({ one }) => ({
	car: one(cars, {
		fields: [carInsurance.carId],
		references: [cars.id]
	})
}));

export const benzineTransitionRelations = relations(benzineTransitions, ({ one }) => ({
	car: one(cars, {
		fields: [benzineTransitions.carId],
		references: [cars.id]
	})
}));

export const refuelRelations = relations(refuels, ({ one }) => ({
	car: one(cars, {
		fields: [refuels.carId],
		references: [cars.id]
	})
}));

export const maintenanceEventRelations = relations(maintenanceEvents, ({ one, many }) => ({
	car: one(cars, {
		fields: [maintenanceEvents.carId],
		references: [cars.id]
	}),
	parts: many(maintenanceEventParts)
}));

export const carPartRelations = relations(carParts, ({ many }) => ({
	maintenanceEventParts: many(maintenanceEventParts)
}));

export const carPartTagRelations = relations(carPartTags, ({ many }) => ({
	maintenanceEventParts: many(maintenanceEventParts)
}));

export const maintenanceEventPartRelations = relations(maintenanceEventParts, ({ one }) => ({
	maintenanceEvent: one(maintenanceEvents, {
		fields: [maintenanceEventParts.maintenanceEventId],
		references: [maintenanceEvents.id]
	}),
	part: one(carParts, {
		fields: [maintenanceEventParts.partId],
		references: [carParts.id]
	}),
	tag: one(carPartTags, {
		fields: [maintenanceEventParts.tagId],
		references: [carPartTags.id]
	})
}));

export const userRelations = relations(user, ({ many }) => ({
	sessions: many(session),
	accounts: many(account),
	passkeys: many(passkey),
	ownedBuckets: many(buckets, { relationName: 'ownedBuckets' }),
	invitesCreated: many(userInvites, { relationName: 'invitesCreated' }),
	invitesUsed: many(userInvites, { relationName: 'invitesUsed' })
}));

export const sessionRelations = relations(session, ({ one }) => ({
	user: one(user, {
		fields: [session.userId],
		references: [user.id]
	})
}));

export const accountRelations = relations(account, ({ one }) => ({
	user: one(user, {
		fields: [account.userId],
		references: [user.id]
	})
}));

export const passkeyRelations = relations(passkey, ({ one }) => ({
	user: one(user, {
		fields: [passkey.userId],
		references: [user.id]
	})
}));

export const userInviteRelations = relations(userInvites, ({ one }) => ({
	usedByUser: one(user, {
		fields: [userInvites.usedByUserId],
		references: [user.id],
		relationName: 'invitesUsed'
	}),
	createdByUser: one(user, {
		fields: [userInvites.createdByUserId],
		references: [user.id],
		relationName: 'invitesCreated'
	})
}));

export type User = typeof user.$inferSelect;
export type NewUser = typeof user.$inferInsert;

export type Session = typeof session.$inferSelect;
export type NewSession = typeof session.$inferInsert;

export type Account = typeof account.$inferSelect;
export type NewAccount = typeof account.$inferInsert;

export type Verification = typeof verification.$inferSelect;
export type NewVerification = typeof verification.$inferInsert;

export type Passkey = typeof passkey.$inferSelect;
export type NewPasskey = typeof passkey.$inferInsert;

export type UserInvite = typeof userInvites.$inferSelect;
export type NewUserInvite = typeof userInvites.$inferInsert;

export type BucketGroup = typeof bucketGroups.$inferSelect;
export type NewBucketGroup = typeof bucketGroups.$inferInsert;

export type Bucket = typeof buckets.$inferSelect;
export type NewBucket = typeof buckets.$inferInsert;

export type BucketTag = typeof bucketTags.$inferSelect;
export type NewBucketTag = typeof bucketTags.$inferInsert;

export type BucketTagAssignment = typeof bucketTagAssignments.$inferSelect;
export type NewBucketTagAssignment = typeof bucketTagAssignments.$inferInsert;

export type Asset = typeof assets.$inferSelect;
export type NewAsset = typeof assets.$inferInsert;

export type TxCategory = typeof txCategories.$inferSelect;
export type NewTxCategory = typeof txCategories.$inferInsert;

export type Label = typeof labels.$inferSelect;
export type NewLabel = typeof labels.$inferInsert;

export type Tx = typeof tx.$inferSelect;
export type NewTx = typeof tx.$inferInsert;

export type Correction = typeof corrections.$inferSelect;
export type NewCorrection = typeof corrections.$inferInsert;

export type TxLabel = typeof txLabels.$inferSelect;
export type NewTxLabel = typeof txLabels.$inferInsert;

export type BucketSwap = typeof bucketSwaps.$inferSelect;
export type NewBucketSwap = typeof bucketSwaps.$inferInsert;

export type BucketSwapLabel = typeof bucketSwapLabels.$inferSelect;
export type NewBucketSwapLabel = typeof bucketSwapLabels.$inferInsert;

export type Car = typeof cars.$inferSelect;
export type NewCar = typeof cars.$inferInsert;

export type CarInsurance = typeof carInsurance.$inferSelect;
export type NewCarInsurance = typeof carInsurance.$inferInsert;

export type Refuel = typeof refuels.$inferSelect;
export type NewRefuel = typeof refuels.$inferInsert;
export type BenzineTransition = typeof benzineTransitions.$inferSelect;

export type MaintenanceEvent = typeof maintenanceEvents.$inferSelect;
export type NewMaintenanceEvent = typeof maintenanceEvents.$inferInsert;

export type CarPart = typeof carParts.$inferSelect;
export type NewCarPart = typeof carParts.$inferInsert;

export type CarPartTag = typeof carPartTags.$inferSelect;
export type NewCarPartTag = typeof carPartTags.$inferInsert;

export type MaintenanceEventPart = typeof maintenanceEventParts.$inferSelect;
export type NewMaintenanceEventPart = typeof maintenanceEventParts.$inferInsert;
