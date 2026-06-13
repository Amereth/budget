import { createInvite } from '../src/lib/server/invites';

type InviteRole = 'owner' | 'member';

function usage() {
	console.error('Usage: bun run invite:create [name] [owner|member] [days]');
	console.error('Examples:');
	console.error('  bun run invite:create');
	console.error('  bun run invite:create "Alex"');
	console.error('  bun run invite:create "Alex" owner 14');
	console.error('  bun run invite:create owner 14');
	process.exit(1);
}

function isInviteRole(value: string | undefined): value is InviteRole {
	return value === 'owner' || value === 'member';
}

const args = process.argv.slice(2);
let name: string | undefined;
let role: InviteRole = 'member';
let days = '7';

if (args.length > 3) {
	usage();
}

if (isInviteRole(args[0])) {
	role = args[0];
	days = args[1] ?? '7';

	if (args[2]) {
		usage();
	}
} else {
	name = args[0];

	if (isInviteRole(args[1])) {
		role = args[1];
		days = args[2] ?? '7';
	} else if (args[1]) {
		days = args[1];

		if (args[2]) {
			usage();
		}
	}
}

const expiresInDays = Number(days);

if (!Number.isFinite(expiresInDays) || expiresInDays <= 0) {
	usage();
}

const { token, invite } = createInvite({
	name,
	role,
	expiresAt: new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000)
});

const appUrl = process.env.BETTER_AUTH_URL ?? 'http://localhost:5173';
const signupUrl = new URL('/signup', appUrl);
signupUrl.searchParams.set('invite', token);

console.log(`Invite created for ${invite.name}`);
console.log(`Role: ${invite.role}`);
console.log(`Expires: ${invite.expiresAt.toISOString()}`);
console.log(`Token: ${token}`);
console.log(`Signup URL: ${signupUrl.toString()}`);
