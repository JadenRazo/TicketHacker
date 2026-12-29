# Setup and operation

The short version is in the [README](../README.md#run-it-yourself). This page has the details.

## Ports in development

| Service | Port | Use |
| --- | --- | --- |
| API | 3001 | REST and Socket.IO |
| Dashboard | 5173 | Agent and portal pages |
| Widget | 5174 | Widget development server |
| Realtime relay | 3099 | Go WebSocket relay, not used by the dashboard |
| PostgreSQL | 5434 | Database with pgvector |
| Redis | 6381 | Queues and events |
| Mailhog | 1025, 8025 | Test mail server and its inbox |

## Environment variables

Copy `.env.example` to `.env` and fill in the values.

| Variable | Use |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection |
| `REDIS_HOST`, `REDIS_PORT` | Redis connection |
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | Keys that sign sessions. Use long random values |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM` | Outgoing mail. Mailhog in development |
| `OPENCLAW_API_URL`, `OPENCLAW_API_KEY`, `OPENCLAW_AGENT_MODEL` | Model server that speaks the OpenAI chat format |
| `OPENCLAW_WEBHOOK_SECRET` | Secret for agent callbacks |
| `DISCORD_BOT_TOKEN`, `DISCORD_CLIENT_ID` | Discord bot |
| `TELEGRAM_BOT_TOKEN` | Telegram bot |
| `APP_URL`, `WIDGET_URL` | The two web addresses the API accepts requests from |

## Commands

| Command | Use |
| --- | --- |
| `pnpm dev` | API in watch mode |
| `pnpm dashboard` | Dashboard development server |
| `pnpm widget` | Widget development server |
| `pnpm build` | Build the API |
| `pnpm seed` | Load the sample data again |
| `pnpm db:push` | Create the tables from `prisma/schema.prisma` |
| `pnpm db:generate` | Generate the Prisma client |
| `pnpm db:studio` | Open Prisma Studio |

`prisma/schema.sql` is a full SQL copy of the schema with row-level security policies. `pnpm db:push` does not install those policies.

## Put the widget on a page

Build it first. The result is one script file in `packages/widget/dist/`.

```bash
pnpm --filter @tickethacker/widget build
```

Then add the script. `data-api-url` must include the path `/api/widget`.

```html
<script
  src="https://your-cdn.example/widget.js"
  data-tenant-id="your-tenant-uuid"
  data-api-url="https://your-api.example/api/widget"
></script>
```

The widget reads both values from this script tag. `TicketHackerWidget.init({ tenantId })` also exists, but it takes the API address from the tag as well. The live connection still uses `http://localhost:3001` (`packages/widget/src`), so on another host the widget works without live updates.

## Queues

BullMQ keeps these queues in Redis. Two of them get work today.

| Queue | Work | State |
| --- | --- | --- |
| `openclaw-agent` | Triage and reply drafts | In use |
| `webhook-delivery` | Signed webhooks, three tries | In use |
| `outbound-messages` | Send a reply to Discord, Telegram or email | Worker exists, nothing adds work |
| `ai-tasks` | Classification, summaries, embeddings | Worker exists, nothing adds work |
| `maintenance` | Close old tickets, end a snooze, check SLA deadlines | Worker exists, no schedule is started |
| `email-send`, `notifications` | Reserved names | No worker, nothing adds work |

## Notes for a server

`docker-compose.prod.yml` starts the API, dashboard, realtime relay, PostgreSQL and Redis. No deployment workflow uses it. Before you rely on it:

- Read the [deployment preflight](deployment-preflight.md) if an installation already exists.
- Replace every placeholder secret with a long random value.
- Check the Redis connection. The file sets a Redis password, but the API's queue connection and the realtime relay do not send one.
- Add the Discord and model server variables. The file does not pass them to the API.
- Set a real mail server.
- Plan for uploads. They are stored on the API's disk, up to 10 MB each, and anyone who has the exact address can open them.

Already in place: a limit of 100 requests a minute for each client, a list of allowed web origins and structured logs.
