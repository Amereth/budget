# Budget

A SvelteKit budget starter using Bun, SQLite, Tailwind CSS, Drizzle ORM, and ArkType.

## Developing

Install dependencies:

```sh
bun install
```

Create a local env file and set an auth secret:

```sh
cp .env.example .env
openssl rand -base64 48
```

Paste the generated value into `BETTER_AUTH_SECRET`. It must be at least 32 characters.

Create or update the local SQLite database:

```sh
bun run db:generate
bun run db:migrate
```

Start the development server:

```sh
bun run dev
```

## Building

To create a production version of your app:

```sh
bun run build
```

You can preview the production build with `bun run preview`.

## Database

The default SQLite file is `data/budget.sqlite`. Set `DATABASE_URL` in `.env` to use a different file path.

Useful commands:

```sh
bun run db:generate
bun run db:migrate
bun run db:push
bun run db:studio
```
