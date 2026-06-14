import { form } from '$app/server';
import { invalid } from '@sveltejs/kit';
import { type } from 'arktype';

import { createRegistrationContext, getInviteStatusByToken, getInviteStatusMessage } from '$lib/server/invites';

const signupContextInputSchema = type({
	inviteToken: 'string >= 1'
});

type SignupContextFormInput = {
	inviteToken: string;
};

export const createSignupContext = form(
	signupContextInputSchema,
	(data, issue): { context: string; name: string } => {
		const values = {
			inviteToken: String(data.inviteToken ?? '').trim()
		};
		const validation = signupContextInputSchema(values);

		if (validation instanceof type.errors) {
			invalid(issue.inviteToken(validation.summary));
		}

		const status = getInviteStatusByToken(validation.inviteToken);

		if (status.state !== 'valid') {
			invalid(issue.inviteToken(getInviteStatusMessage(status)));
		}

		return {
			context: createRegistrationContext(status.invite),
			name: status.invite.name
		};
	}
);
