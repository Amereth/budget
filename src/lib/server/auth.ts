import { getRequestEvent } from '$app/server';
import { betterAuth } from 'better-auth';
import { APIError } from 'better-auth/api';
import { sveltekitCookies } from 'better-auth/svelte-kit';
import { drizzleAdapter } from '@better-auth/drizzle-adapter';
import { passkey } from '@better-auth/passkey';

import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { SESSION_INACTIVITY_TIMEOUT_SECONDS } from '$lib/session';
import {
	consumeInvite,
	createInviteAuthKey,
	getInviteStatusByContext,
	getInviteStatusMessage
} from '$lib/server/invites';

const authUrl = process.env.BETTER_AUTH_URL ?? 'http://localhost:5173';
const authOrigin = new URL(authUrl).origin;
const rpID = new URL(authUrl).hostname;

function requireInvite(context: string | null | undefined) {
	const status = getInviteStatusByContext(context);

	if (status.state !== 'valid') {
		throw new APIError('BAD_REQUEST', {
			message: getInviteStatusMessage(status)
		});
	}

	return status.invite;
}

export const auth = betterAuth({
	appName: 'Budget',
	baseURL: authOrigin,
	trustedOrigins: [authOrigin],
	database: drizzleAdapter(db, {
		provider: 'sqlite',
		schema,
		camelCase: true
	}),
	session: {
		expiresIn: SESSION_INACTIVITY_TIMEOUT_SECONDS,
		updateAge: 0
	},
	emailAndPassword: {
		enabled: false
	},
	user: {
		fields: {
			email: 'authKey',
			emailVerified: 'authKeyVerified'
		},
		additionalFields: {
			role: {
				type: ['owner', 'member'],
				required: true,
				defaultValue: 'member',
				input: false
			},
			color: {
				type: 'string',
				required: false,
				input: false
			}
		}
	},
	plugins: [
		passkey({
			rpID,
			rpName: 'Budget',
			origin: authOrigin,
			authenticatorSelection: {
				residentKey: 'preferred',
				userVerification: 'preferred'
			},
			registration: {
				requireSession: false,
				resolveUser: ({ context }) => {
					const invite = requireInvite(context);

					return {
						id: invite.userId,
						name: invite.name,
						displayName: invite.name
					};
				},
				afterVerification: async ({ ctx, context }) => {
					const invite = requireInvite(context);
					const existingUser = await ctx.context.internalAdapter.findUserById(invite.userId);

					if (!existingUser) {
						await ctx.context.internalAdapter.createUser({
							id: invite.userId,
							email: createInviteAuthKey(invite.userId),
							emailVerified: true,
							name: invite.name,
							role: invite.role
						});
					}

					consumeInvite(invite.id, invite.userId);

					return {
						userId: invite.userId
					};
				}
			}
		}),
		sveltekitCookies(getRequestEvent)
	]
});

export type AuthSession = typeof auth.$Infer.Session.session;
export type AuthUser = typeof auth.$Infer.Session.user;
