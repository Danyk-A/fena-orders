# Architecture

## Proposed production architecture

```mermaid
flowchart LR
  user([Customer browser])

  subgraph edge[Edge]
    cdn[CDN<br/>static React build]
    lb[Load balancer<br/>TLS, health checks]
  end

  subgraph app[Application — stateless containers, autoscaled]
    api[API service × N<br/>Fastify, validation,<br/>order commands & queries]
    worker[Worker service × M<br/>expiry, e-mails, refunds,<br/>reconciliation sweep]
  end

  subgraph data[Data]
    pg[(PostgreSQL<br/>primary + standby<br/>orders, outbox, audit)]
    queue[[Job queue<br/>pg-boss tables in Postgres<br/>→ SQS/RabbitMQ at scale]]
  end

  subgraph ext[Third parties]
    psp[Payment provider<br/>e.g. Stripe / Adyen]
    esp[E-mail provider<br/>e.g. SES / Postmark]
  end

  obs[Logs · metrics · traces<br/>alerts on DLQ & job lag]

  user --> cdn
  user -->|/api| lb --> api
  api -->|transactions| pg
  api -->|enqueue after commit| queue
  queue -->|jobs, at-least-once| worker
  worker -->|idempotent state changes| pg
  worker -->|send, idempotency key| esp
  worker -->|refund| psp
  psp -.->|payment webhooks| lb
  api -.-> obs
  worker -.-> obs
```

| Component | Responsibility | Scales with |
|---|---|---|
| **CDN** | Serves the static React app; no server rendering needed. | — |
| **Load balancer** | TLS termination, routes `/api` to healthy API replicas (`/api/health`). | — |
| **API** | Stateless HTTP: validates input, prices orders, runs short DB transactions, enqueues jobs *after* commit. Never calls slow third parties inside a request. | Request rate |
| **Worker** | Everything that must happen independently of requests: payment expiry, e-mail delivery with retries, refund processing, periodic reconciliation. Any number of replicas; each job goes to exactly one. | Job volume |
| **PostgreSQL** | Source of truth. Stock reservation, single-use coupons and payment/expiry races are resolved by atomic conditional updates. Notification and refund rows double as a transactional outbox. | Vertical + read replica |
| **Job queue** | Delayed jobs (expiry at +10 min), retries with exponential back-off, dead-letter queue, cron. Kept behind a small `JobQueue` interface so it can be swapped. | — |
| **Payment / e-mail providers** | External. Called only from workers, with idempotency keys. | — |

## Key flows

### Payment and confirmation e-mail

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant A as API
  participant DB as PostgreSQL
  participant Q as Queue
  participant W as Worker
  participant E as E-mail provider

  B->>A: POST /orders/:id/payments (Idempotency-Key)
  A->>DB: BEGIN<br/>UPDATE orders SET paid WHERE id AND status IN (pending, failed) AND expires_at > now<br/>INSERT payment_attempt, notification(pending), event<br/>COMMIT
  A->>Q: enqueue notification-send (after commit)
  A-->>B: 200 order: paid   (e-mail not awaited)
  Q->>W: notification-send
  W->>E: send (idempotency key = notification id)
  alt provider fails
    E--xW: error
    W->>DB: attempts++, lastError
    Q->>W: retry after 5s, 10s, 20s, 40s
  end
  W->>DB: notification = sent, event
  Note over Q,W: retries exhausted → dead-letter → status failed, re-sendable.<br/>Enqueue lost (crash after commit) → sweep re-enqueues pending rows.
```

### Expiry (independent of the browser)

- At creation the API enqueues `order-expire` with `startAfter = expiresAt`.
- The worker runs `UPDATE … SET expired WHERE status IN (pending, failed) AND expires_at <= now`.
  If payment committed first, 0 rows change and nothing happens. Otherwise stock and the coupon
  are released in the same transaction.
- A cron sweep every minute expires any overdue order whose job was lost.
- Payment is rejected once `expires_at` has passed, even if no worker is running. The deadline
  is enforced by the data itself.

### Order states

```mermaid
stateDiagram-v2
  direction LR
  [*] --> Pending: order created<br/>(stock + coupon reserved)
  Pending --> Pending: payment failed
  Pending --> Confirmed: payment succeeded
  Pending --> Cancelled: 10 min passed (worker)<br/>stock + coupon released
  Pending --> Cancelled: customer cancels<br/>stock + coupon released
  Confirmed --> RefundPending: refund requested
  RefundPending --> Refunded: worker: provider OK
```

## Local implementation vs production

| Concern | Locally | Production |
|---|---|---|
| API, worker, DB, queue | **Implemented**: separate processes / containers (`docker compose`), scalable with `--scale api=2 --scale worker=2` (verified: requests and jobs spread across replicas) | Same images on ECS/Kubernetes with autoscaling |
| Job queue | **Implemented** with pg-boss (Postgres) | pg-boss is fine for moderate volume; SQS/RabbitMQ behind the same interface at high volume |
| Static frontend | nginx container | CDN |
| Payment | **Simulated**: buttons for success / decline | PSP integration: hosted checkout, **webhooks** as source of truth for payment status, signature verification |
| E-mail | **Simulated** provider with configurable failure rate; "Mailbox" page shows every e-mail | SES/Postmark, templates, bounce handling |
| Refund | **Simulated** provider | PSP refund API + webhook confirmation |
| Auth | **Not implemented** (out of scope); customer identified by e-mail | Customer auth, plus an admin role for back-office views |
| Observability | Structured JSON logs (pino), request ids | Log aggregation, metrics (queue depth, job lag, DLQ size), tracing, alerts |
