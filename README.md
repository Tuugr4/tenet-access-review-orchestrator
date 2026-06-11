# Tenet Access Review Orchestrator

When an employee leaves or changes roles, their access across GitHub, Google Workspace, Slack, AWS, Microsoft 365 and Jira has to be revoked. In most companies this still runs on checklists and Slack messages — and accounts get forgotten. Tenet puts the whole process behind a single API and a web console:

1. **Discover** — find the user in every connected system and list everything they can touch.
2. **Plan** — turn the findings into a revocation plan. Nothing is revoked at this point; a tracking ticket is opened in Jira when it's connected.
3. **Approve** — the plan must be approved by someone other than the requester.
4. **Execute** — apply the plan, action by action, with per-action results.
5. **Prove** — every step lands in an append-only evidence log you can hand to an auditor.

## Web console

The console at `http://localhost:3000` covers the full workflow:

- **Dashboard** — pending approvals, failed actions, access distribution per system, live activity feed
- **Offboarding** — create plans, review every action, approve and execute with confirmation
- **Access Reviews** — standalone point-in-time snapshots with a downloadable JSON evidence file
- **Employees** — lifecycle state of everyone the system has seen, with one-click access lookup
- **Connectors** — which systems are connected and what each one can discover and revoke

## Getting started

Requires Node 20+ and Docker.

```sh
docker compose up -d        # postgres on port 5433
npm install
cp .env.example .env        # add credentials for the systems you use
npm run dev                 # runs migrations and listens on 3000
```

A connector becomes active once its credentials are present in the environment. Connectors without credentials are **skipped** during reviews and recorded as skipped in the evidence trail — the audit record always shows exactly which systems were checked.

```sh
curl localhost:3000/connectors/health
```

## API

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/users/:email/access` | Live access across all connected systems |
| `POST` | `/users/offboard` | Build a revocation plan (revokes nothing) |
| `POST` | `/offboard/:id/approve` | Approve a plan — approver must differ from requester |
| `POST` | `/offboard/:id/execute` | Run the approved plan |
| `GET` | `/offboards` · `/offboard/:id` | List requests / inspect one with its actions |
| `POST` | `/access-review/start` | Standalone access review, independent of offboarding |
| `GET` | `/access-review/:id/evidence` | Evidence trail + discovered access for a review |
| `GET` | `/connectors/health` | Connector configuration status |

A typical run:

```sh
curl -X POST localhost:3000/users/offboard \
  -H 'Content-Type: application/json' \
  -d '{"email":"jane@acme.com","reason":"departure","requestedBy":"hr@acme.com"}'

curl -X POST localhost:3000/offboard/<offboardId>/approve \
  -H 'Content-Type: application/json' \
  -d '{"approvedBy":"manager@acme.com"}'

curl -X POST localhost:3000/offboard/<offboardId>/execute \
  -H 'Content-Type: application/json' \
  -d '{"actor":"it@acme.com"}'

curl localhost:3000/access-review/<reviewId>/evidence
```

## Design decisions

- **Two-phase by design.** `POST /users/offboard` only produces a plan. Nothing touches a production system until a second person approves and someone explicitly executes.
- **The evidence log is append-only.** A database trigger rejects updates and deletes, so the record handed to an auditor cannot be altered after the fact.
- **Execute is idempotent.** On partial failure the request drops to `failed`; re-executing retries only the failed actions and never repeats the ones that succeeded.
- **Some revocations are inherently manual.** Deactivating a Slack workspace account needs a SCIM admin token; removing Atlassian site access needs an org admin. Those actions are marked `skipped` with an explanation instead of failing the run — they're meant to be closed out through the ticket.
- **One broken connector doesn't stop a review.** It's recorded as `connector.error` in the evidence trail and the rest keep scanning.

## Connectors

| Connector | Credentials | Discovers | Revokes |
|---|---|---|---|
| Google Workspace | `GOOGLE_WORKSPACE_TOKEN` | user, group memberships | group memberships |
| GitHub | `GITHUB_TOKEN`, `GITHUB_ORG` | org + team memberships | team + org membership |
| Slack | `SLACK_TOKEN` | user, private channels | private channel membership |
| AWS IAM | `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | groups, attached policies, access keys | group membership, policy detach, key deactivation |
| Microsoft 365 | `MS365_TOKEN` | Entra groups, licenses | group membership, licenses |
| Jira | `JIRA_TOKEN`, `JIRA_BASE_URL`, `JIRA_EMAIL` | site membership | — (opens tracking tickets) |

Adding a connector means extending `BaseConnector` (`src/connectors/base.ts`) with `findUser`, `listAccess` and `revoke`, then registering it in `registry.ts`. The plan/approve/execute lifecycle, evidence logging and UI integration come for free.

## Stack & tests

Fastify + TypeScript, PostgreSQL (plain SQL migrations, no ORM), vanilla JS console — no build step. 

```sh
npm test          # connector unit tests + offboard flow integration tests
npm run typecheck
```

Connector tests run against an in-memory stub. The flow tests use Postgres when it's up and skip otherwise.

## License

MIT
