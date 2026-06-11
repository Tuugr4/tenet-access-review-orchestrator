# Tenet Access Review Orchestrator

When an employee leaves or changes roles, their access across GitHub, Google Workspace, Slack, AWS, Microsoft 365 and Jira needs to be revoked. In most companies this still runs on checklists and Slack messages, and accounts get forgotten. Tenet puts it behind a single API: it finds the user in every connected system, lists their access, produces a revocation plan, executes it after approval, and writes every step to an auditable evidence log.

Since revoking access by accident is hard to undo, the flow is deliberately two-phase:

1. `POST /users/offboard` only produces a **plan** — nothing gets revoked. A tracking ticket is opened in Jira.
2. After the plan is approved by **someone other than the requester**, `POST /offboard/:id/execute` applies it.

There is also a small admin UI at `http://localhost:3000` to drive the whole flow from the browser: connector health, access lookup, creating plans, approve/execute, and the evidence trail.

## Setup

Node 20+, Docker.

```sh
docker compose up -d        # postgres on port 5433
npm install
cp .env.example .env
npm run dev                 # runs migrations and listens on 3000
```

If a connector's credentials are not set in `.env`, that connector runs in **mock mode**: instead of hitting the real API it returns deterministic fake data derived from the email address. This means you can try the whole flow end to end without a single token. To see which connector is in which mode:

```sh
curl localhost:3000/connectors/health
```

## The flow

Look up a user's current access:

```sh
curl localhost:3000/users/jane@acme.com/access
```

Start an offboard (produces a plan, revokes nothing):

```sh
curl -X POST localhost:3000/users/offboard \
  -H 'Content-Type: application/json' \
  -d '{"email":"jane@acme.com","reason":"departure","requestedBy":"hr@acme.com"}'
```

The response contains the `offboardId`, `reviewId`, the action list and the Jira ticket. Approve and execute:

```sh
curl -X POST localhost:3000/offboard/<offboardId>/approve \
  -H 'Content-Type: application/json' \
  -d '{"approvedBy":"manager@acme.com"}'

curl -X POST localhost:3000/offboard/<offboardId>/execute \
  -H 'Content-Type: application/json' \
  -d '{"actor":"it@acme.com"}'
```

The audit trail (who did what when, which access was found):

```sh
curl localhost:3000/access-review/<reviewId>/evidence
```

Periodic access reviews can also be run independently of offboarding:

```sh
curl -X POST localhost:3000/access-review/start \
  -H 'Content-Type: application/json' \
  -d '{"email":"jane@acme.com","actor":"audit@acme.com"}'
```

## Behaviour notes

- **The evidence log is append-only.** A database trigger rejects updates and deletes; the record you hand to an auditor cannot be changed after the fact.
- **Self-approval is blocked.** `approvedBy` must differ from `requestedBy`.
- **Execute is idempotent.** On partial failure the offboard drops to `failed`; re-executing retries only the failed actions and skips the ones that already succeeded.
- An unreachable connector doesn't stop the review; it gets logged as `connector.error` in the evidence trail and the others keep scanning.

## Connectors

| Connector | Env needed for real mode | Real-mode coverage |
|---|---|---|
| Google Workspace | `GOOGLE_WORKSPACE_TOKEN` | user + group memberships |
| GitHub | `GITHUB_TOKEN`, `GITHUB_ORG` | org/team memberships, org removal |
| Slack | `SLACK_TOKEN` | user + private channel memberships |
| AWS IAM | `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | mock only for now |
| Microsoft 365 | `MS365_TOKEN` | groups + licenses via Graph |
| Jira | `JIRA_TOKEN`, `JIRA_BASE_URL`, `JIRA_EMAIL` | user search + ticket creation |

To add a connector, extend `BaseConnector` in `src/connectors/base.ts` and register it in `registry.ts`. Mock behaviour comes from adding an entry to the catalog in `mock-data.ts`.

## Tests

```sh
npm test
```

Connector tests don't need a database. The offboard flow tests run against Postgres when it's up and skip otherwise.

## License

MIT
