import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';

import { and, eq, isNull } from 'drizzle-orm';

import { db } from './db';
import { userInvites, type UserInvite } from './db/schema';

const contextTtlMs = 10 * 60 * 1000;

type InviteRole = 'owner' | 'member';

type RegistrationContextPayload = {
	inviteId: string;
	tokenHash: string;
	exp: number;
};

type ValidInviteStatus = {
	state: 'valid';
	invite: UserInvite;
};

type InvalidInviteStatus =
	| {
			state: 'not_found';
	  }
	| {
			state: 'used' | 'expired';
			invite: UserInvite;
	  };

export type InviteStatus = ValidInviteStatus | InvalidInviteStatus;

export type CreateInviteInput = {
	name?: string;
	role?: InviteRole;
	expiresAt?: Date;
	createdByUserId?: string | null;
};

export function generateInviteToken() {
	return randomBytes(32).toString('base64url');
}

export function hashInviteToken(token: string) {
	return createHash('sha256').update(token).digest('hex');
}

export function createInviteAuthKey(userId: string) {
	return `passkey:${userId}`;
}

function getAuthSecret() {
	const secret = process.env.BETTER_AUTH_SECRET;

	if (!secret || secret.length < 32) {
		throw new Error('BETTER_AUTH_SECRET must be set to at least 32 characters.');
	}

	return secret;
}

function encodePayload(payload: RegistrationContextPayload) {
	return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

function decodePayload(value: string): RegistrationContextPayload | null {
	try {
		const parsed = JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as Partial<RegistrationContextPayload>;

		if (
			typeof parsed.inviteId !== 'string' ||
			typeof parsed.tokenHash !== 'string' ||
			typeof parsed.exp !== 'number'
		) {
			return null;
		}

		return {
			inviteId: parsed.inviteId,
			tokenHash: parsed.tokenHash,
			exp: parsed.exp
		};
	} catch {
		return null;
	}
}

function signPayload(encodedPayload: string) {
	return createHmac('sha256', getAuthSecret()).update(encodedPayload).digest('base64url');
}

function signaturesMatch(expected: string, actual: string) {
	const expectedBuffer = Buffer.from(expected);
	const actualBuffer = Buffer.from(actual);

	return expectedBuffer.length === actualBuffer.length && timingSafeEqual(expectedBuffer, actualBuffer);
}

export function createRegistrationContext(invite: Pick<UserInvite, 'id' | 'tokenHash'>) {
	const payload = encodePayload({
		inviteId: invite.id,
		tokenHash: invite.tokenHash,
		exp: Date.now() + contextTtlMs
	});

	return `${payload}.${signPayload(payload)}`;
}

export function parseRegistrationContext(context: string | null | undefined) {
	if (!context) {
		return null;
	}

	const [payload, signature] = context.split('.');

	if (!payload || !signature || !signaturesMatch(signPayload(payload), signature)) {
		return null;
	}

	const parsed = decodePayload(payload);

	if (!parsed || parsed.exp < Date.now()) {
		return null;
	}

	return parsed;
}

export function getValidInviteByToken(token: string) {
	const status = getInviteStatusByToken(token);

	return status.state === 'valid' ? status.invite : null;
}

export function getInviteStatusByToken(token: string): InviteStatus {
	const invite = db
		.select()
		.from(userInvites)
		.where(eq(userInvites.tokenHash, hashInviteToken(token.trim())))
		.get();

	if (!invite) {
		return {
			state: 'not_found'
		};
	}

	if (invite.usedAt) {
		return {
			state: 'used',
			invite
		};
	}

	if (invite.expiresAt <= new Date()) {
		return {
			state: 'expired',
			invite
		};
	}

	return {
		state: 'valid',
		invite
	};
}

export function getValidInviteByContext(context: string | null | undefined) {
	const status = getInviteStatusByContext(context);

	return status.state === 'valid' ? status.invite : null;
}

export function getInviteStatusByContext(context: string | null | undefined): InviteStatus {
	const parsed = parseRegistrationContext(context);

	if (!parsed) {
		return {
			state: 'not_found'
		};
	}

	const invite = db
		.select()
		.from(userInvites)
		.where(and(eq(userInvites.id, parsed.inviteId), eq(userInvites.tokenHash, parsed.tokenHash)))
		.get();

	if (!invite) {
		return {
			state: 'not_found'
		};
	}

	if (invite.usedAt) {
		return {
			state: 'used',
			invite
		};
	}

	if (invite.expiresAt <= new Date()) {
		return {
			state: 'expired',
			invite
		};
	}

	return {
		state: 'valid',
		invite
	};
}

export function getInviteStatusMessage(status: InvalidInviteStatus) {
	if (status.state === 'not_found') {
		return 'Invite token was not found. Make sure it was generated against the same database as this running app.';
	}

	if (status.state === 'used') {
		return 'Invite token has already been used.';
	}

	return `Invite token expired at ${status.invite.expiresAt.toISOString()}.`;
}

export function createInvite(input: CreateInviteInput) {
	const token = generateInviteToken();
	const now = new Date();
	const expiresAt = input.expiresAt ?? new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
	const invite = {
		id: randomUUID(),
		tokenHash: hashInviteToken(token),
		name: input.name?.trim() || 'Budget user',
		role: input.role ?? 'member',
		userId: randomUUID(),
		expiresAt,
		createdByUserId: input.createdByUserId ?? null,
		createdAt: now
	};

	db.insert(userInvites).values(invite).run();

	return {
		token,
		invite
	};
}

export function consumeInvite(inviteId: string, userId: string) {
	return db
		.update(userInvites)
		.set({
			usedAt: new Date(),
			usedByUserId: userId
		})
		.where(and(eq(userInvites.id, inviteId), isNull(userInvites.usedAt)))
		.run();
}
