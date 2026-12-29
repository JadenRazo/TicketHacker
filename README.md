# TicketHacker

A helpdesk for more than one company at a time. Messages from website chat, Discord, Telegram and email become tickets in one dashboard, with rules, live updates and optional AI triage. It is an experimental project: you can run it from this repository, and the [last check](docs/deployment-preflight.md) in October 2026 found no running installation.

[![CI](https://github.com/JadenRazo/TicketHacker/actions/workflows/ci.yml/badge.svg)](https://github.com/JadenRazo/TicketHacker/actions/workflows/ci.yml)

[![A message from website chat, Discord, Telegram or email is matched to a person and a ticket, saved, and announced to the team. An agent's reply is checked and saved. Sending it back through the channel is built but not connected yet](https://cdn.jsdelivr.net/gh/JadenRazo/TicketHacker@783202e61012f91dcc4b4e18029d4a75b6a9aee8/docs/diagrams/ticket-life.png)](docs/diagrams/ticket-life.svg)

## At a glance

- Four customer channels end in one ticket list: website chat, Discord, Telegram and email.
- Every ticket belongs to one tenant, and the API filters by tenant before it reads or writes a ticket.
- AI can sort a ticket and draft a reply. It never sends one. A person does.
- Each automated agent operation is stored with its result, so a repeated request returns the saved result instead of running twice. See [agent integrity](docs/agent-integrity.md).
- CI builds the API and dashboard and runs the tests against real PostgreSQL and Redis containers. It does not deploy.
- Agent replies are saved on the ticket but do not reach the customer's channel yet. See [known limits](#known-limits).

## Architecture

[![Four channels reach the NestJS API, which saves to PostgreSQL and raises events for live updates, rules, the AI helper and webhooks. Redis holds queues. Agents use a React dashboard served by nginx](https://cdn.jsdelivr.net/gh/JadenRazo/TicketHacker@783202e61012f91dcc4b4e18029d4a75b6a9aee8/docs/diagrams/architecture.png)](docs/diagrams/architecture.svg)

| Part | What it does | Where |
| --- | --- | --- |
| API | REST, Socket.IO, channel services and queue workers in one NestJS process | `packages/api` |
| Dashboard | Agent and customer portal pages, React 19 with Vite and Tailwind | `packages/dashboard` |
| Chat widget | Preact widget in a Shadow DOM, so the page's styles do not affect it | `packages/widget` |
| Shared types | Enums and types used by the packages | `packages/shared` |
| Realtime relay | Go WebSocket service that forwards Redis events. No client in this repository uses it yet | `services/realtime` |
| Database | PostgreSQL 16 with pgvector, managed with Prisma | `prisma` |
| Queues | Redis 7 with BullMQ | `packages/api/src/message-bus` |

## How a ticket moves

1. **A message arrives.** The tenant comes from the channel: an ID in the widget script or Discord button, the Telegram webhook address, or the mail domain.
2. **It becomes a ticket.** The sender is matched by tenant, channel and sender ID. The message joins an open conversation or starts a new ticket. A repeated Discord or Telegram message is skipped.
3. **The team is told.** An event inside the API updates the ticket list, applies rules, sends notifications, asks the AI helper for a category and calls webhooks. Webhooks are signed with HMAC-SHA256 and tried three times.
4. **An agent answers.** The API checks the role and the tenant, then saves the reply.
5. **The reply goes out.** The queue and one adapter per channel exist, but nothing puts a reply into that queue yet.

## Features

- **Tickets:** four states, four priorities, tags, custom fields, merging, snoozing, attachments and saved views.
- **Faster answers:** macros, canned responses with shortcuts, automation rules and a command palette (Ctrl+K).
- **AI help:** category, priority and sentiment, reply suggestions in three tones and thread summaries, through any endpoint that speaks the OpenAI chat format.
- **Tenants:** own settings, branding, fields and plan for each company, and four roles: owner, admin, agent and viewer.

## Problems solved

**Automated actions could run twice or act on old data.** A model can finish after a customer has already written again. In October 2026 each AI operation got a stored identity, a claim and a check of the ticket's revision. If the ticket changed in the meantime the result is dropped and marked as superseded. The change passed 153 offline tests, 27 Jest tests and a schema restore in a throwaway PostgreSQL 16, in [this CI run](https://github.com/JadenRazo/TicketHacker/actions/runs/38474084423). The design and its limits are in [agent integrity](docs/agent-integrity.md).

## Run it yourself

You need Node.js 22, pnpm 10 and Docker with Compose.

```bash
git clone https://github.com/JadenRazo/TicketHacker.git && cd TicketHacker
pnpm install
cp .env.example .env

docker compose up -d                  # PostgreSQL, Redis, Mailhog
pnpm db:push && pnpm db:generate      # tables and Prisma client
pnpm seed                             # sample data

pnpm dev                              # API on port 3001
pnpm dashboard                        # http://localhost:5173, second terminal
pnpm widget                           # http://localhost:5174, third terminal
```

The seed creates two sample companies. Sign in with one of these made-up accounts:

| Email | Password | Role |
| --- | --- | --- |
| owner@acme-corp.com | password123 | Owner |
| admin@acme-corp.com | password123 | Admin |
| agent@acme-corp.com | password123 | Agent |

`owner@`, `admin@` and `agent@beta-inc.com` belong to the second company.

Ports, environment variables, widget embedding, queues and notes for a server are in [setup and operation](docs/setup.md). An existing installation needs the [migration preflight](docs/deployment-preflight.md) first. The quick start is not an upgrade procedure.

## Known limits

These come from reading the source, not from a running installation.

- **Replies stay inside TicketHacker.** Nothing calls `queueOutboundMessage()`, so a reply from the dashboard is not sent to Discord, Telegram or email. Staff can answer inside the Discord thread, and that answer is copied to the ticket.
- **The dashboard and the API disagree on one field.** The dashboard sends a reply as `contentHtml`, the API also requires `contentText` and refuses a reply without it.
- **Timed jobs are not started.** Workers for closing old tickets, ending a snooze and checking SLA deadlines exist, but nothing schedules them.
- **Tenants are separated by the API.** `prisma/schema.sql` has row-level security policies for 19 tables. `pnpm db:push` does not install them, and the API does not set the tenant they rely on.
- **Typing and viewer signs do not show.** The dashboard and the server use different event names. The live ticket list does match.
- **The widget's live connection points to `localhost:3001`.** Its other requests use the address you set.

## Documentation

| Document | Content |
| --- | --- |
| [Setup and operation](docs/setup.md) | Ports, variables, scripts, widget, queues, server notes |
| [Agent integrity](docs/agent-integrity.md) | How automated actions are kept safe, with test evidence |
| [Deployment preflight](docs/deployment-preflight.md) | What to verify before changing an existing installation |
| [Security policy](SECURITY.md) | How to report a problem in private |

## License

MIT. See [LICENSE](LICENSE).
