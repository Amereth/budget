import { command } from '$app/server';
import { error } from '@sveltejs/kit';
import { type } from 'arktype';

import { createRegistrationContext, getInviteStatusByToken, getInviteStatusMessage } from '$lib/server/invites';

const signupContextInputSchema = type({
	inviteToken: 'string >= 1'
});

export const createSignupContext = command(signupContextInputSchema, ({ inviteToken }) => {
	const status = getInviteStatusByToken(inviteToken);

	if (status.state !== 'valid') {
		error(400, getInviteStatusMessage(status));
	}

	return {
		context: createRegistrationContext(status.invite),
		name: status.invite.name
	};
});
