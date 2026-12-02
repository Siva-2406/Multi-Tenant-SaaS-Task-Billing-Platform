# Taskflow — Multi-Tenant SaaS Task & Billing Platform

> College project built with the MERN stack. Taskflow gives each company an isolated workspace for team task management, projects, subscriptions and invoices.

## Project status

Architecture and API contract (Phase 1). Implementation is being delivered in phases. The repository is public; do not commit real secrets.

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

Full install and run instructions will be completed with the implementation phases. Planned requirements: Node.js 18+, npm, MongoDB local or Atlas. Copy `server/.env.example` to `server/.env` and `client/.env.example` to `client/.env`; never commit either file.

## Environment variables

Backend planned variables: `NODE_ENV`, `PORT`, `MONGODB_URI`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `CLIENT_URL`, `CORS_ORIGINS`, `PAYMENT_MODE`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_PRO`, `STRIPE_PRICE_BUSINESS`.

Frontend planned variable: `VITE_API_URL`.

Exact examples and deployment-specific values will be documented in Phase 5.

## Testing and tenant isolation

The integration suite will create Tenant A and Tenant B, then attempt cross-tenant task read, update and delete operations using Tenant A's token and Tenant B's task ID. Expected result: no data is returned or modified (404 for inaccessible resources). A manual equivalent is to log in as each demo tenant in separate browser sessions and try the other tenant's task ID.

## Screenshots

- [ ] Landing page and pricing
- [ ] Workspace dashboard
- [ ] Kanban board
- [ ] Team and role management
- [ ] Billing and invoice history

## Deployment

Deployment instructions for MongoDB Atlas, Render/Railway, Vercel/Netlify and Stripe webhook registration will be added in Phase 5 with exact environment variable names.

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

Implementation, scripts, tests and deployment material will be added in the following phases.
