import { command } from '$app/server';
import { error } from '@sveltejs/kit';
import { type } from 'arktype';

import { createRegistrationContext, getValidInviteByToken } from '$lib/server/invites';

const signupContextInputSchema = type({
	inviteToken: 'string >= 1'
});

export const createSignupContext = command(signupContextInputSchema, ({ inviteToken }) => {
	const invite = getValidInviteByToken(inviteToken);

	if (!invite) {
		error(400, 'Invalid or expired invite.');
	}

	return {
		context: createRegistrationContext(invite),
		name: invite.name
	};
});
