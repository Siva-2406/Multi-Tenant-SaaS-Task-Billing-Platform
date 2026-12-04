# Taskflow — Multi-Tenant SaaS Task & Billing Platform

> College project built with the MERN stack. Taskflow gives each company an isolated workspace for team task management, projects, subscriptions and invoices. The platform now also includes five advanced productivity APIs: reusable task templates, recurring task rules, task dependencies, time tracking and personal saved views.

## Project status

All five implementation phases are committed: architecture, backend, frontend, billing, tests and submission documentation. Runtime verification still requires a configured local MongoDB instance and optional Stripe test credentials.

## Assumptions

- New workspaces start on the Free plan with one Owner.
- Shared MongoDB database and shared collections; every tenant-owned record carries a required `tenantId`.
- Tenant identity and role are derived exclusively from the authenticated JWT-backed user.
- Access JWTs expire after 15 minutes. Passwords are hashed with bcrypt.
- Stripe test mode is optional; `PAYMENT_MODE=simulated` enables local demonstrations without Stripe credentials.
- Kanban uses accessible move controls in the first release.
- Owner manages billing and workspace deletion; Admin manages members, projects and tasks; Member manages own tasks and views the board.

## Features

- Company registration creates a tenant and its Owner.
- JWT login, logout, current-user endpoint and password change.
- Workspace settings, unique slug, member invitations and role management.
- Tenant-scoped projects, tasks, comments and activity history.
- Search, status/priority/assignee filters, pagination and Kanban workflow.
- Dashboard metrics, per-member task chart and plan usage.
- Free, Pro and Business plans, usage enforcement, checkout, webhook confirmation, cancellation and invoice history.
- Responsive React interface, accessible forms, loading/empty/error states and notifications.
- Advanced productivity API pack: Smart Task Templates, Recurring Task Automation, Task Dependencies, Team Time Tracking and Custom Saved Views (documented below).

## Architecture

```mermaid
flowchart TB
  Browser[React 18 + Vite] --> API[Express REST API /api/v1]
  API --> JWT[JWT Authentication]
  JWT --> Tenant[Derive tenantId from authenticated User]
  Tenant --> Roles[Role Authorization]
  Roles --> Services[Controllers and Services]
  Services --> Mongo[(MongoDB Atlas)]
  Services --> Stripe[Stripe Checkout and signed webhook]
  Services --> Sim[Simulated Payment Adapter]
```

Request sequence: authenticate token → load user → derive tenantId from that user → authorize role → validate input → execute tenant-scoped service → return consistent JSON.

## Multi-tenancy model

Taskflow uses a **shared database with shared collections and tenantId partitioning**. Every tenant-owned model has a required tenant reference. All reads, updates and deletes include the authenticated tenant ID in the database filter. Related IDs (such as task/project/assignee/comment references) are reloaded with the same tenant filter before use. The API rejects client-supplied tenant identity and role fields.

| Model | Advantages | Trade-offs |
|---|---|---|
| Shared schema / shared collections | Lower cost, simpler migrations, efficient pooled connections, easy cross-tenant operational reporting | Requires disciplined tenant filters and compound indexes; a missing filter is a serious isolation bug |
| Database per tenant | Stronger physical separation and tenant-specific backup/restore | More connections, migrations and operational overhead; harder to manage many small tenants |

The shared model is appropriate for this college-scale SaaS demonstration because it is economical and scalable when every query is tenant-scoped and tested.

## Database models

All models use Mongoose timestamps. All tenant-owned models index `tenantId`.

| Model | Fields (types) | References and indexes |
|---|---|---|
| Tenant | name:String, slug:String, plan:String, status:String, settings:Mixed, ownerId:ObjectId | ownerId → User; unique slug; plan/status |
| User | tenantId:ObjectId, name:String, email:String, passwordHash:String, role:Owner/Admin/Member, status:String, lastLoginAt:Date, inviteTokenHash:String, inviteExpiresAt:Date | tenantId → Tenant; unique {tenantId,email}; role/status |
| Project | tenantId:ObjectId, name:String, description:String, color:String, status:String, createdBy:ObjectId | createdBy → User; {tenantId,status} |
| Task | tenantId:ObjectId, title:String, description:String, status:todo/in_progress/done, priority:low/medium/high/urgent, dueDate:Date, assigneeId:ObjectId, projectId:ObjectId, createdBy:ObjectId, updatedBy:ObjectId | user/project references; {tenantId,status}, {tenantId,assigneeId}, {tenantId,dueDate} |
| Comment | tenantId:ObjectId, taskId:ObjectId, authorId:ObjectId, body:String, editedAt:Date | task/user references; {tenantId,taskId,createdAt} |
| Invoice | tenantId:ObjectId, invoiceNumber:String, plan:String, amount:Number, currency:String, status:String, periodStart:Date, periodEnd:Date, pdfUrl:String, paidAt:Date | unique {tenantId,invoiceNumber}; status/date |
| Subscription | tenantId:ObjectId, plan:String, status:String, billingProvider:String, providerCustomerId:String, providerSubscriptionId:String, currentPeriodStart:Date, currentPeriodEnd:Date, cancelAtPeriodEnd:Boolean | provider IDs; {tenantId,status} |
| ActivityLog | tenantId:ObjectId, actorId:ObjectId, action:String, entityType:String, entityId:ObjectId, metadata:Mixed, createdAt:Date | actor → User; {tenantId,createdAt} |

## Plans and usage limits

| Plan | Price | Seats | Tasks |
|---|---:|---:|---:|
| Free | $0/month | 3 | 25 |
| Pro | $19/month | 10 | 500 |
| Business | $49/month | 50 | Unlimited |

Limits are enforced server-side before creating users or tasks. A limit violation returns HTTP 402 with a clear upgrade message. Downgrades are blocked when current seat/task usage exceeds the destination plan. Unlimited tasks are represented by a null limit in configuration, not an arbitrary large number.

## API contract

Base path: `/api/v1`. All responses use `{ "success": boolean, "data": object|array|null, "message": string }`. Errors additionally include a stable `code` and optional field `details`. Tenant ID is never accepted as an authority from the client.

Roles: **Public** = no login; **Any** = authenticated; **Owner** = workspace Owner; **Owner/Admin** = either; **Task access** = Member may create/update own tasks, while Owner/Admin may manage all tenant tasks.

| Method | Path | Role | Description |
|---|---|---|---|
| POST | /auth/register | Public | Create tenant and first Owner |
| POST | /auth/login | Public | Authenticate and issue access token |
| POST | /auth/logout | Any | Client session logout / token invalidation policy |
| GET | /auth/me | Any | Current user and workspace summary |
| PATCH | /auth/password | Any | Change password |
| GET | /workspace | Any | Read current workspace |
| PATCH | /workspace | Owner | Update workspace name/settings |
| DELETE | /workspace | Owner | Delete/deactivate workspace |
| GET | /team | Owner/Admin | List workspace members |
| POST | /team/invitations | Owner/Admin | Invite member; enforce seat limit |
| POST | /team/invitations/accept | Public | Accept invite token and set password |
| PATCH | /team/:userId/role | Owner | Change member role |
| DELETE | /team/:userId | Owner/Admin | Remove member (cannot remove last Owner) |
| GET | /projects | Any | List tenant projects |
| POST | /projects | Owner/Admin | Create project |
| GET | /projects/:projectId | Any | Get project |
| PATCH | /projects/:projectId | Owner/Admin | Update project |
| DELETE | /projects/:projectId | Owner/Admin | Delete project |
| GET | /tasks | Any | Filter/search/paginate tenant tasks |
| POST | /tasks | Task access | Create task; enforce task limit |
| GET | /tasks/:taskId | Any | Get tenant task |
| PATCH | /tasks/:taskId | Task access | Update own task or manage any as Owner/Admin |
| DELETE | /tasks/:taskId | Owner/Admin | Delete task |
| GET | /tasks/:taskId/comments | Any | List task comments |
| POST | /tasks/:taskId/comments | Task access | Add comment |
| PATCH | /comments/:commentId | Comment author/Owner/Admin | Edit comment |
| DELETE | /comments/:commentId | Comment author/Owner/Admin | Delete comment |
| GET | /dashboard/summary | Any | Counts, overdue metrics and usage |
| GET | /dashboard/member-workload | Owner/Admin | Tasks per member chart data |
| GET | /activity | Any | Paginated tenant activity feed |
| GET | /billing/plans | Public | List configured plans |
| GET | /billing/subscription | Owner | Current subscription |
| POST | /billing/checkout | Owner | Create Stripe Checkout Session or simulated checkout |
| POST | /billing/upgrade | Owner | Upgrade plan / begin checkout |
| POST | /billing/downgrade | Owner | Validate usage then schedule/apply downgrade |
| POST | /billing/cancel | Owner | Cancel subscription |
| POST | /billing/webhook | Stripe | Verify signature and process billing event |
| GET | /invoices | Owner | List tenant invoices |
| GET | /invoices/:invoiceId | Owner | Invoice details |
| GET | /invoices/:invoiceId/print | Owner | Printable invoice view |

## Security checklist

- bcrypt password hashing; short-lived JWT access tokens.
- Authentication rate limiting and stricter limits for login/register.
- Helmet, explicit CORS origin allowlist and JSON body size limit.
- NoSQL injection protection and strict request validation.
- Never trust client-provided tenantId, role, plan or payment status.
- Tenant filter on every tenant-owned read/write; validate cross-model references within tenant.
- Verify Stripe webhook signature against the raw request body.
- Secrets only in environment variables; `.env` files are ignored by Git.
- Avoid logging passwords, JWTs, invite tokens or Stripe secrets.

## Setup

Requirements: Node.js 18+, npm and MongoDB local or Atlas. Copy server/.env.example to server/.env and client/.env.example to client/.env; never commit either file.

## Environment variables

Backend variables: `NODE_ENV`, `PORT`, `MONGODB_URI`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `CLIENT_URL`, `CORS_ORIGINS`, `PAYMENT_MODE`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_PRO`, `STRIPE_PRICE_BUSINESS`.

Frontend variable: `VITE_API_URL`.

Exact examples are provided in server/.env.example and client/.env.example.

## Testing and tenant isolation

The integration suite will create Tenant A and Tenant B, then attempt cross-tenant task read, update and delete operations using Tenant A's token and Tenant B's task ID. Expected result: no data is returned or modified (404 for inaccessible resources). A manual equivalent is to log in as each demo tenant in separate browser sessions and try the other tenant's task ID.

## Screenshots

- [ ] Landing page and pricing
- [ ] Workspace dashboard
- [ ] Kanban board
- [ ] Team and role management
- [ ] Billing and invoice history

## Deployment

See the Phase 5 deployment guide below for MongoDB Atlas, Render/Railway, Vercel/Netlify and Stripe webhook registration.

## Known limitations

- The first release is designed as a teaching/demo SaaS, not a compliance-certified billing system.
- Email delivery for invitations requires an SMTP/provider configuration; development can display invite links in the server response/log.
- Simulated payments are for local demonstration only and must never be used to represent a real payment.
- Stripe webhook processing must be idempotent; subscription state changes only after verified provider events.
- Invoice print view is available as a browser print-to-PDF fallback; a hosted PDF file depends on deployment storage.

## GitHub

Repository: https://github.com/Siva-2406/Multi-Tenant-SaaS-Task-Billing-Platform

```bash
git clone https://github.com/Siva-2406/Multi-Tenant-SaaS-Task-Billing-Platform.git
cd Multi-Tenant-SaaS-Task-Billing-Platform
git checkout main
```

All project source, test files and submission/deployment documentation are maintained in this repository.


---

## Implementation update — Phase 3 frontend

The React 18 + Vite frontend is now in `client/`. It includes:

- Login and workspace registration, with token persistence and authenticated route gating.
- Responsive sidebar, workspace navigation, account controls and toast notifications.
- Dashboard cards, weekly activity chart, plan usage, recent tasks and activity.
- Kanban-style task board with status filters, search, task create/edit/move/delete.
- Project list, progress indicators and project CRUD.
- Team list, invitation creation/token display, role changes and member removal.
- Billing plan cards, current subscription and printable invoice history view.
- Workspace settings and security/role summary.
- Responsive layouts for desktop, tablet and mobile.

### Run the application

Requirements: Node.js 18+, npm, and MongoDB running locally or an Atlas connection.

1. Clone the repository and install the monorepo dependencies:

   ```bash
   git clone https://github.com/Siva-2406/Multi-Tenant-SaaS-Task-Billing-Platform.git
   cd Multi-Tenant-SaaS-Task-Billing-Platform
   npm install
   ```

2. Configure the backend:

   ```bash
   cp server/.env.example server/.env
   ```

   Set `MONGODB_URI` to your MongoDB connection string and replace `JWT_SECRET` with a random secret of at least 32 characters. Keep `PAYMENT_MODE=simulated` for the local demo.

3. Configure the frontend:

   ```bash
   cp client/.env.example client/.env
   ```

   Set `VITE_API_URL=http://localhost:5000/api/v1` if the API is running on the default local port.

4. Start the backend and frontend in separate terminals:

   ```bash
   npm run dev:server
   ```

   ```bash
   npm run dev:client
   ```

   Open the Vite URL printed in the client terminal (normally http://localhost:5173). The API health endpoint is http://localhost:5000/health.

5. To seed demo data:

   ```bash
   npm run seed
   ```

   Demo owner accounts: `owner@demo.taskflow.test` and `owner2@demo.taskflow.test`. Password for seeded demo users: `DemoPass123!`. Change or remove these accounts before any public deployment.

### Frontend implementation notes

The client stores the short-lived access JWT in browser localStorage for this teaching/demo implementation and sends it as a Bearer token. A production deployment should consider an HttpOnly, Secure, SameSite cookie strategy, refresh-token rotation and stronger session revocation. The UI hides role-restricted navigation, but backend middleware remains the authority for every protected action.

Billing plans, simulated/Stripe checkout, plan changes, cancellation and invoice print view are connected. Invitation email delivery is not configured; the backend currently returns an invitation token for controlled demonstration.

### Phase completion status

- [x] Phase 1 — Architecture, models and API contract documented.
- [x] Phase 2 — Initial Express/Mongoose backend and API routes committed.
- [x] Phase 3 — React frontend committed and connected to the API.
- [x] Phase 4 — Stripe test checkout, signed webhook and simulated payment lifecycle.
- [x] Phase 5 — Tenant isolation tests, safe seed verification, deployment guide, viva questions and demo script.


---

## Implementation update — Phase 4 billing

Billing actions are now connected end-to-end:

- Owner-only checkout endpoint creates a Stripe Checkout Session in subscription mode when `PAYMENT_MODE=stripe`.
- Stripe webhooks verify the `Stripe-Signature` against the untouched raw request body before updating subscription state.
- Verified checkout completion and subscription lifecycle events update the tenant subscription and workspace plan.
- Paid Stripe invoices are recorded idempotently using the provider invoice ID; the existing tenant-scoped invoice history and print view display them.
- Owners can schedule cancellation at period end and downgrade only when current seat/task usage fits the target plan.
- `PAYMENT_MODE=simulated` provides a local demo payment flow and creates a clearly simulated invoice without contacting a payment provider.

### Billing API

| Method | Path | Role | Behavior |
|---|---|---|---|
| GET | `/api/v1/billing/plans` | Public | List plans and limits |
| GET | `/api/v1/billing/subscription` | Owner | Current tenant subscription |
| POST | `/api/v1/billing/checkout` | Owner | Body: `{ "plan": "pro" | "business" }`; creates Stripe Checkout or completes a simulated payment |
| POST | `/api/v1/billing/downgrade` | Owner | Body: `{ "plan": "free" | "pro" }`; validates usage before changing plan |
| POST | `/api/v1/billing/cancel` | Owner | Schedules cancellation at the end of the current period |
| POST | `/api/v1/billing/webhook` | Stripe | Verifies and processes provider events; do not call from the browser |
| GET | `/api/v1/invoices` | Owner | List invoices for the authenticated tenant |

### Run billing locally

**No Stripe account required:** leave `PAYMENT_MODE=simulated` in `server/.env`. Sign in as a workspace Owner, open Billing, and choose Pro or Business. The simulated checkout updates the subscription and adds a paid demo invoice. This mode is only for demonstrations and is not a real payment.

**Stripe test mode:**

1. Create a Stripe account and use test-mode API credentials. Set `PAYMENT_MODE=stripe` and `STRIPE_SECRET_KEY=sk_test_...` in `server/.env`.
2. Optionally create recurring monthly Stripe Prices and set `STRIPE_PRICE_PRO` and `STRIPE_PRICE_BUSINESS`. If Price IDs are blank, Taskflow supplies monthly inline Price data to Checkout.
3. Start the API and expose its local port with the Stripe CLI, for example:

   ```bash
   stripe listen --forward-to localhost:5000/api/v1/billing/webhook
   ```

4. Copy the CLI's webhook signing secret (the `whsec_...` value) into `STRIPE_WEBHOOK_SECRET`, restart the API, and use the Billing page to start Checkout.
5. Complete the hosted test checkout with a Stripe test card such as `4242 4242 4242 4242`, a future expiry date, and any CVC/postal code. Confirm the subscription and invoice after the webhook is delivered.
6. For a deployed environment, register the public endpoint `https://YOUR_API_HOST/api/v1/billing/webhook` in the Stripe Dashboard and set that endpoint's signing secret as `STRIPE_WEBHOOK_SECRET`.

Never use live keys for the college demo or commit credentials. Stripe subscription state is changed by verified webhooks; a successful redirect alone is not treated as proof of payment.

### Phase completion status

- [x] Phase 1 — Architecture, models and API contract documented.
- [x] Phase 2 — Initial Express/Mongoose backend and API routes committed.
- [x] Phase 3 — React frontend committed and connected to the API.
- [x] Phase 4 — Stripe test checkout, signed webhook and simulated payment lifecycle committed.
- [x] Phase 5 — Tenant isolation tests, safe seed verification, deployment guide, viva questions and demo script.

---

## Phase 5 — Verification, submission and presentation

### Seed accounts

Run npm run seed after configuring MongoDB. The seed script is repeatable and recreates only Demo Alpha and Demo Beta plus records belonging to those tenants; it does not delete subscriptions or data belonging to other workspaces.

| Workspace | Owner login | Plan | Password |
|---|---|---|---|
| Demo Alpha | owner@demo.taskflow.test | Free | DemoPass123! |
| Demo Beta | owner2@demo.taskflow.test | Pro | DemoPass123! |

Each workspace also has a Member account: demo-alpha-member@demo.taskflow.test and demo-beta-member@demo.taskflow.test. The password is DemoPass123!. Change/remove these demo accounts before public deployment.

### Final verification checklist

- [ ] Install dependencies with npm install.
- [ ] Configure MongoDB and run npm run seed.
- [ ] Start API and frontend; confirm /health and login work.
- [ ] Run npm run test:server and inspect skipped integration-test output.
- [ ] Run the integration test with a disposable TEST_MONGODB_URI.
- [ ] Run npm run build:client and resolve any build errors.
- [ ] Test task CRUD, roles, two-tenant isolation and simulated billing in the browser.
- [ ] If using Stripe, test Checkout and webhook delivery with test keys.
- [ ] Replace demo credentials and configure deployment secrets before publishing.

### Automated tests

The backend test suite covers authenticated-tenant query filtering, tenantId schema requirements, tenant-scoped unique indexes, plan catalogue invariants, and an API integration test that attempts cross-tenant task read/update/delete.

Run unit/schema tests with: npm run test:server

Run the API integration test against a dedicated disposable MongoDB database with: TEST_MONGODB_URI=mongodb://127.0.0.1:27017/taskflow_isolation_test npm run test:server

The integration test is skipped when TEST_MONGODB_URI is not set. Never point it at production data. Execute these checks in your own Node/MongoDB environment before submission; this project session did not run against your MongoDB instance.

### Deployment guide

**MongoDB Atlas:** Create a dedicated cluster and database user. Add the hosting provider's outbound IP range to Atlas Network Access. For a short-lived student demo only, 0.0.0.0/0 can be used with a strong database password; restrict it afterward. Put the Atlas connection string in the API service's MONGODB_URI and URL-encode special characters in the password.

**API on Render or Railway:** Create a Node web service from this repository with root directory server. Install command: npm install. Start command: npm start. Set NODE_ENV=production, MONGODB_URI, JWT_SECRET (32+ random characters), CLIENT_URL (the deployed frontend origin), CORS_ORIGINS (that exact origin), and initially PAYMENT_MODE=simulated. Confirm /health is healthy.

**Frontend on Vercel or Netlify:** Import the repository with root directory client. Build command: npm install && npm run build. Output directory: dist. Set VITE_API_URL=https://YOUR_API_HOST/api/v1. Configure SPA fallback so React Router routes return index.html. Set the API's CLIENT_URL and CORS_ORIGINS to the exact deployed frontend origin.

**Enable Stripe:** Use test-mode credentials. Set PAYMENT_MODE=stripe and STRIPE_SECRET_KEY on the API host. Register https://YOUR_API_HOST/api/v1/billing/webhook in Stripe and subscribe to checkout.session.completed, customer.subscription.updated, customer.subscription.deleted and invoice.paid. Store the endpoint signing secret in STRIPE_WEBHOOK_SECRET. Configure optional recurring Price IDs and test checkout/webhook delivery before considering live payments.

**Production checklist:** use HTTPS; strong unique secrets; exact CORS origins; managed database credentials and backups; monitoring and restore procedures; restricted Atlas network access; no demo accounts; secure HttpOnly cookie/refresh-token rotation and session revocation before production-grade authentication.

### Five-minute project demonstration

| Time | Demonstration | Explanation |
|---|---|---|
| 0:00–0:35 | Introduce Taskflow and open login | MERN stack, multi-tenant SaaS, task management and billing |
| 0:35–1:15 | Sign in as Demo Alpha Owner; show dashboard | Workspace-specific metrics, usage and recent activity |
| 1:15–2:00 | Open Projects and Kanban; create or move a task | CRUD, status workflow, search/filter and assignment |
| 2:00–2:40 | Open Team; show roles | Owner/Admin/Member authorization and seat limits |
| 2:40–3:25 | Open Billing; switch plan in simulated mode | Plans, server-side limits, subscription and invoice; clarify no real charge occurs |
| 3:25–4:20 | Sign in as Demo Beta and show its tasks | Separate workspace data and tenant-scoped database queries |
| 4:20–5:00 | Show tests and README | Security controls, isolation test and deployment plan |

Best isolation proof: copy a Demo Beta task ID, sign in as Demo Alpha and request that task through the API. It should return 404. Sign in as Demo Beta and show the task still exists. The automated integration test repeats read, update and delete attempts and verifies the record remains unchanged.

### Viva questions and answers

1. **What is a multi-tenant SaaS application?** One application serves multiple customer workspaces. Each tenant's users and records are isolated logically while infrastructure is shared.
2. **How does Taskflow identify a tenant?** The API verifies the JWT, loads the user and derives tenantId from that authenticated user. It never trusts tenant identity supplied in request data.
3. **How is tenant data isolated?** Tenant-owned documents store tenantId; reads, updates and deletes include the authenticated tenant ID. Related project/user references are checked within the same tenant.
4. **Why use MongoDB and Mongoose?** MongoDB stores flexible documents; Mongoose adds schemas, validation, references, indexes and model-level helpers.
5. **What is JWT authentication?** The server signs a short-lived token after login. Protected middleware verifies it and loads the active user before allowing access.
6. **Authentication vs authorization?** Authentication confirms who the user is; authorization checks what they may do. Taskflow uses JWT authentication and Owner/Admin/Member role checks.
7. **How are passwords protected?** Passwords are hashed with bcrypt (work factor 12). Plaintext passwords are never stored and password hashes are excluded from normal user queries.
8. **How does Stripe integration work?** The API creates a Checkout Session. Stripe sends signed webhook events; Taskflow verifies the signature using the raw body and updates billing records from verified events.
9. **How are plan limits enforced?** The backend counts tenant seats or tasks against the active plan before creation. UI restrictions are supplementary; server checks are authoritative.
10. **How would you scale and harden it?** Add secure refresh-token rotation, background jobs, email delivery, centralized monitoring, robust webhook retry/idempotency, backups and tenant-aware cache/index analysis.

### Final project status

- [x] Phase 1 — Architecture, models and API contract.
- [x] Phase 2 — Backend and REST API.
- [x] Phase 3 — React frontend.
- [x] Phase 4 — Stripe and simulated billing.
- [x] Phase 5 — Tests, safe seed script, deployment guide, viva Q&A and demo plan.

The repository now contains the five-phase college project. Run the final verification checklist in your own MongoDB/Node environment before submitting. No claim is made that a live deployment or live Stripe transaction has been performed.

---

# Taskflow Productivity Pack — Five Advanced Features

This update adds five tenant-aware productivity capabilities to the existing MERN application. The implementation is registered under `/api/v1/productivity` and reuses the existing JWT authentication, authenticated tenant context, Mongoose models, Express error handling and standard response envelope.

## 1. Smart Task Templates

Workspace users can create reusable task definitions containing a template name, task title, description, priority, optional project and a due-date offset in days. Applying a template creates a real task in the current workspace, calculates its due date from the configured offset and records the authenticated user as creator/updater. Template names are unique within a workspace, not globally.

## 2. Recurring Task Automation

Users can define daily, weekly or monthly task rules with a next-run timestamp, priority, optional project and assignee. When a rule becomes due, an authorized authenticated caller can generate the task. The API advances the next-run timestamp according to the selected frequency and stores the last generation time. Rules can be paused or resumed.

**Scheduling note:** generation is intentionally exposed as an authenticated API operation. A production deployment should invoke due rules from a protected background worker/cron process, add distributed locking and make generation idempotent before enabling unattended automation across multiple server instances.

## 3. Task Dependencies

A task can declare another task as a prerequisite. The API verifies that both tasks belong to the authenticated tenant, rejects self-dependencies and rejects a direct reverse dependency that would create a two-task cycle. Dependencies can be listed and removed independently. The dependency records are tenant-scoped and uniquely indexed.

A dependency is currently informational: the task status endpoint does not automatically block completion or transitions. A future workflow policy can enforce prerequisite completion once the desired team rules are defined.

## 4. Team Time Tracking

Each user can start one active timer at a time. Starting a timer validates that the target task belongs to the current workspace. Stopping the timer records its end timestamp and duration in seconds. Time entries retain the task, user, tenant and optional note. Members see their own time entries; workspace Owners/Admins can review workspace time entries.

## 5. Custom Saved Views

Users can save named task filters for status, priority, project, assignee and due-before date. Views are private to the creating user and tenant. Applying a saved view returns matching tenant-scoped tasks; users can list and delete their own views.

## Productivity API reference

All routes require `Authorization: Bearer <access-token>`. The base path is `/api/v1/productivity`. Responses follow the project's standard `{ success, data, message }` format.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/templates` | List workspace task templates |
| POST | `/templates` | Create a template |
| DELETE | `/templates/:id` | Delete a template |
| POST | `/templates/:id/apply` | Create a task from a template; optional `assigneeId` |
| GET | `/recurring` | List recurring rules |
| POST | `/recurring` | Create a daily/weekly/monthly rule |
| POST | `/recurring/:id/generate` | Generate a task when the rule is due |
| PATCH | `/recurring/:id` | Pause/resume with `{ "active": false }` |
| GET | `/tasks/:taskId/dependencies` | List prerequisites |
| POST | `/tasks/:taskId/dependencies` | Add prerequisite with `{ "dependsOnTaskId": "..." }` |
| DELETE | `/tasks/:taskId/dependencies/:id` | Remove prerequisite |
| POST | `/time/start` | Start timer with `{ "taskId": "...", "note": "..." }` |
| POST | `/time/stop` | Stop the current user's active timer |
| GET | `/time` | List time entries; optional `?taskId=...` |
| GET | `/views` | List current user's saved views |
| POST | `/views` | Save a named view and filter object |
| GET | `/views/:id/tasks` | Apply a saved view |
| DELETE | `/views/:id` | Delete a saved view |

### Example requests

Create a template:

```json
{
  "name": "Weekly report",
  "title": "Prepare weekly team report",
  "description": "Summarize progress, blockers and next steps.",
  "priority": "medium",
  "defaultDueDays": 2
}
```

Create a recurring rule:

```json
{
  "title": "Review project progress",
  "frequency": "weekly",
  "nextRunAt": "2026-12-07T09:00:00.000Z",
  "priority": "high"
}
```

Save a personal view:

```json
{
  "name": "Urgent work",
  "filters": {
    "priority": "urgent",
    "status": "in_progress"
  }
}
```

Start a timer:

```json
{
  "taskId": "YOUR_TENANT_TASK_ID",
  "note": "Implementation and testing"
}
```

## Data model and isolation

Five new Mongoose models were added: `TaskTemplate`, `RecurringTask`, `TaskDependency`, `TimeEntry` and `SavedTaskView`. Each record carries a required `tenantId`. Saved views additionally carry `userId` to enforce personal ownership. Task, project and assignee references are checked against the authenticated tenant before creating related records. No endpoint accepts a tenant ID from the client as an authorization source.

Indexes support tenant-scoped lookups, unique template/view names and unique dependency pairs. Time entries retain timestamps and calculated duration for reporting.

## Validation and operational notes

- Every productivity endpoint uses the existing authentication middleware.
- Task/project/member references are verified within the current tenant.
- Task creation from templates and recurring rules uses the existing server-side plan task limit.
- A user cannot run multiple active timers simultaneously.
- Recurring generation is manual/API-triggered in this release; configure a protected scheduler for unattended execution.
- Dependency checks reject self-links and direct reverse links; deeper graph-cycle detection and strict dependency enforcement are future hardening items.
- Run the backend test suite and client production build in a configured Node.js/MongoDB environment before deployment.

## New source files

- `server/src/models/TaskTemplate.js`
- `server/src/models/RecurringTask.js`
- `server/src/models/TaskDependency.js`
- `server/src/models/TimeEntry.js`
- `server/src/models/SavedTaskView.js`
- `server/src/controllers/productivityController.js`
- `server/src/routes/productivityRoutes.js`

The API router registers the new module at `/productivity` in `server/src/routes/index.js`.

## Verification checklist for the productivity pack

- [ ] Create a template and apply it; verify the generated task and due date.
- [ ] Create a recurring rule with a past next-run time; generate it and verify the next-run timestamp advances.
- [ ] Try to link a task to itself and verify the API rejects it.
- [ ] Start a timer, try starting a second timer, then stop the first and verify duration.
- [ ] Save a personal view and verify another user cannot list, apply or delete it.
- [ ] Attempt to use another tenant's task/project/member IDs and verify the API rejects the references.
- [ ] Run `npm run test:all` with MongoDB configured and inspect all output before deployment.



---

## Account experience updates

### Dark and light themes
- A theme toggle is available in the application header.
- The selected theme is saved in browser local storage as `taskflow_theme` and restored on the next visit.
- Light theme is the default when no preference has been saved.
- Dark theme styles cover the workspace shell, navigation, dashboards, tables, forms, cards, dialogs and account pages.

### Edit profile
- Open **My profile** by selecting the account area at the bottom of the sidebar or the avatar in the header.
- Update your display name and email address.
- The authenticated API endpoint is `PATCH /api/v1/auth/profile`.
- The server validates the name and email and prevents an email address already assigned to another account from being reused.
- The user's role is displayed as read-only; role changes remain a workspace administration action.

### Sidebar cleanup
- Removed the “Need a hand?” promotional/help card from the sidebar to keep the workspace navigation focused.
