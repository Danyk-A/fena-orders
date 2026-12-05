# Fena: Orders module

Full-stack implementation of the Orders module for the Fena engineering assessment: order creation
with GB/IE VAT and coupons, simulated payments, automatic expiry of unpaid orders after
10 minutes, confirmation e-mails that survive failures, full refunds, and order management.

**Stack:** Node.js 22 + TypeScript (Fastify, Prisma, Zod) · PostgreSQL 17 · pg-boss (job queue
in Postgres) · React 19 + Vite · Vitest · Playwright · Docker Compose.

| Document | Contents |
|---|---|
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Production architecture diagram, flows, and what is implemented vs simulated |
| [docs/SPEC.md](docs/SPEC.md) | Business rules, assumptions, technical decisions, development log |
| [docs/AI_USAGE.md](docs/AI_USAGE.md) | How AI was used, with examples |

---

## Run it

**Requirements:** Docker Desktop. For development mode, also Node.js 22+.

### Option A: everything in Docker (recommended for review)

```bash
docker compose up --build
```

Open **http://localhost:8080**. Migrations and seed data are applied automatically by the
one-off `migrate` service. To see horizontal scaling:
`docker compose up --scale api=2 --scale worker=2`.

### Option B: development mode (hot reload)

```bash
npm install
docker compose up -d db                       # PostgreSQL only
cp backend/.env.example backend/.env
npm run db:migrate                            # apply migrations
npm run db:seed                               # load customers & products
npm run dev                                   # API :3000, worker, web :5173
```

Start the demo again from clean data (orders deleted, stock and coupons restored):
`npm run db:reset`. With Docker: `docker compose run --rm migrate node dist/prisma/reset.js`.

Open **http://localhost:5173**.

### Try it

1. Pick a demo customer on the start page, e.g. `alice@example.com` (UK, GBP, coupons) or
   `liam@example.ie` (Ireland, EUR).
2. Add products, choose a coupon, review VAT and the total, then place the order.
3. On the order page, try **Simulate declined card**, then **Pay**. Watch the confirmation
   e-mail move from *Sending* to *Sent*. Delivery fails at random (30%) to show retries; see
   **Mailbox**.
4. **Request full refund**. The worker processes it asynchronously.
5. Place another order and **Cancel** it: stock and the coupon return to the shop.
6. Place one more and leave it unpaid: after 10 minutes it is cancelled by the worker, even
   with the browser closed. Set `ORDER_PAYMENT_TTL_SECONDS=60` to see it sooner.

Seed data lives in [backend/prisma/seed-data.json](backend/prisma/seed-data.json), in the exact
structure from the brief. It was designed to cover edge cases: back-order, sold out, single
currency, expired and category coupons. See [SPEC.md §5](docs/SPEC.md#5-seed-data-edge-cases-on-purpose).

### Configuration (`backend/.env`)

| Variable | Default | Meaning |
|---|---|---|
| `ORDER_PAYMENT_TTL_SECONDS` | `600` | Payment window |
| `EMAIL_FAILURE_RATE` | `0.3` (`.env.example`) | Chance that the simulated e-mail provider fails |
| `REFUND_FAILURE_RATE` | `0` | Chance that the simulated refund fails (retried) |
| `EMAIL_RETRY_LIMIT` / `EMAIL_RETRY_DELAY_SECONDS` | `4` / `5` | Retries with exponential back-off before dead-letter |

---

## Tests

```bash
docker compose up -d db
npm test              # unit + integration (Vitest, real Postgres: database fena_test)
npm run test:e2e      # Playwright, desktop + mobile (own stack on :3100/:5174, database fena_e2e)
```

First e2e run: `npx playwright install chromium`.

The test scenarios were chosen for where production bugs would be expensive. A green run is
not enough on its own, so key tests were mutation-checked: the production code was broken on
purpose to confirm the tests catch it.

| Level | Scenarios |
|---|---|
| **Unit**: pricing + order state machine (19) | VAT per country, category coupons, per-line half-up rounding, 100% coupon, invalid input · which actions each payment status allows, deadline is exclusive |
| **Integration**: API + worker handlers on real Postgres (50) | Unknown e-mail, currency availability, stock & back-order, coupon rules · **concurrency**: last units never oversold, single-use coupon under parallel requests, 5 parallel payments → 1 charge · **idempotency** of order creation and payment, key reuse for a different request rejected · **price changed** between preview and order · **cancellation**: releases stock/coupon, refused when paid/expired, cancel-vs-payment race · **expiry**: deadline enforced without the worker, stock/coupon released, payment-vs-expiry race in both orderings + concurrently · e-mail retry, dead-letter, re-send, sweep recovers lost jobs · refund flow · pagination · several instances creating the queues at once on a fresh database |
| **E2E**: Playwright, desktop + Pixel 7 (8) | Full journey: coupon → declined card → pay → e-mail sent → refund · unknown e-mail · order expires with the browser closed · cancel returns stock |

---

## Key decisions (summary)

Full reasoning is in [SPEC.md §3](docs/SPEC.md#3-architecture-decisions).

- **API and worker are separate processes.** Background work never runs in a request and
  never depends on the browser. Each process scales on its own.
- **PostgreSQL + pg-boss, no Redis.** Transactions solve the concurrency rules, and the queue
  gives delayed jobs, retries, dead-letter and cron with one less component to operate.
- **The DB row is the source of truth; the queue only delivers.** The e-mail and refund rows
  are written in the same transaction as the payment (transactional outbox). If enqueueing or a
  job is lost, a periodic sweep recovers it.
- **Compare-and-set state transitions** (`UPDATE … WHERE status IN …`). These make payment vs
  expiry, double payment and duplicate jobs race-free, and make every handler idempotent.
- **Money as integer minor units**, VAT on the discounted price, rounded per line so the receipt
  adds up.

## Business assumptions (summary)

Full list is in [SPEC.md §2](docs/SPEC.md#2-business-rules--assumptions).

- Currency comes from `orderCurrency` and VAT from `deliveryCountry` (GB 20%, IE 23%). They
  are independent. A product without a price in that currency cannot be ordered.
- Stock is **reserved at order creation** and released on expiry. It is not restocked on
  refund (returns are a separate process).
- Coupons are **single-use**. The schema was extended with `redeemedByOrderId`. A coupon is
  held by a pending order and released if the order expires. A category coupon discounts only
  matching products.
- A failed payment can be retried until the 10-minute window closes.
- An unpaid order can be cancelled by the customer until its deadline (stock and coupon
  released). A paid order can only be refunded.
- If prices change between the preview and placing the order, the order is refused
  (`PRICE_CHANGED`) and the preview refreshed. The customer never pays a total they did not see.
- `completedOrdersCount` is incremented on payment and `abandonedOrdersCount` on expiry or
  cancellation.

## Known limitations

- **No authentication.** Customers are identified by e-mail only (out of scope). Anyone who
  knows an e-mail can see that customer's orders and coupons. The "All customers" view stands
  in for a back-office.
- **Payment is synchronous and simulated.** A real PSP would confirm asynchronously via webhooks
  with signature verification. The payment state machine is ready for that.
- **E-mail delivery is at-least-once.** A crash right after the provider accepted an e-mail can
  cause a duplicate. Mitigated by passing an idempotency key to the provider.
- Prices are read live from the catalogue at order time. No price-change or promotion history.
- List pagination is cursor-based in the API; the UI shows the first 50 orders.

## Production readiness: what's missing

- **Security:** authentication (customers) and authorisation (admin); rate limiting on order
  creation and lookup; CORS restricted to the real origin; secrets from a secrets manager;
  security headers.
- **Payments:** real PSP integration with webhooks as the source of truth, reconciliation
  reports, and handling of disputes and chargebacks.
- **Data:** managed Postgres with backups and PITR, a migration policy (expand/contract for
  zero-downtime deploys), retention of pg-boss job history, and PII handling (GDPR erasure).
- **Operations:** CI pipeline running typecheck, all tests and image build; staged deploys;
  autoscaling API on latency and workers on queue depth.
- **Observability:** centralised logs, metrics and alerts on queue lag, dead-letter size,
  e-mail failure rate, expiry backlog and 5xx rate; distributed tracing across API → queue →
  worker.
- **Scale:** read replica for list/detail queries; move the queue to SQS/RabbitMQ when job
  volume outgrows Postgres; partition or archive old orders and events.
- **Product:** partial refunds, VAT rules per product
  category (reduced rates), and multiple currencies per country.

## Project structure

```
backend/
  prisma/                 schema, migrations, seed data (JSON) + seeder
  src/domain/             pure business rules, no I/O: pricing, order state machine
  src/catalog/            read access to customers & products (owned by other modules)
  src/orders/
    commands/             create order, pay, request refund (customer actions)
    jobs/                 expire order, process refund, reconciliation sweep (worker)
    validation.ts         request → validated, priced order (shared by quote and create)
    queries.ts, dto.ts    reads and API response shapes
    events.ts, enqueue.ts audit trail; after-commit job enqueueing
  src/notifications/      outbox, delivery (send / dead-letter / re-send), templates, providers
  src/queue/              JobQueue interface + pg-boss implementation
  src/api/                Fastify app, routes/, request schemas, error handler
  src/worker/             worker process: queue → handler map, cron
  test/                   integration tests (real Postgres) + shared DB reset
frontend/src/
  api/                    fetch client, endpoints, types, React Query keys
  hooks/                  data hooks (queries, mutations) and UI hooks (basket, countdown, idempotency key)
  components/ui/          reusable UI: Button, Totals, StatusText, Stepper, …
  features/               shop, order, orders, mailbox: pages and their parts
  lib/                    formatting, status labels
  constants.ts, routes.ts
e2e/                      Playwright tests and their shared settings
docs/                     architecture, spec & log, AI usage
```
