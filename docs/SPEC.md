# Orders module — specification & development log

This file is the working spec for the Orders module: what is built, which rules apply, which
assumptions were made, and a chronological log of what was done and why. It is kept up to date
as the work progresses.

---

## 1. Scope

In scope (from the assessment brief):

| # | Requirement | Where it lives |
|---|---|---|
| 7.1 | Browse products, create an order with several products/quantities | `POST /api/orders`, Shop page |
| 7.1 | Customer identified by e-mail; unknown e-mail → order rejected | `prepareOrder()` → `CUSTOMER_NOT_FOUND` |
| 7.1 | Apply an eligible discount coupon | `prepareOrder()` coupon checks, `pricing.ts` |
| 7.1 | GB and IE only, standard VAT of the delivery country | `VAT_RATE_BPS` in `pricing.ts` |
| 7.1 | Review products, quantities, discounts, taxes, total | `POST /api/orders/quote`, order page |
| 7.2 | Simulate successful and failed payments | `POST /api/orders/:id/payments {outcome}` |
| 7.2 | Unpaid for 10 min → payment status `expired`, independent of the browser | delayed job + worker sweep |
| 7.3 | Confirmation e-mail after payment; must not delay or affect payment; no lost e-mails | outbox row + queue + retries + dead-letter |
| 7.4 | Full refund of a paid order, simulated | `POST /api/orders/:id/refund` + worker |
| 7.5 | List orders, order details, statuses, available actions | `GET /api/orders`, `GET /api/orders/:id` (`availableActions`) |

Out of scope (per brief): registration, authentication, customer & product management, real
payment / e-mail providers, partial refunds.

---

## 2. Business rules & assumptions

Rules implied by the existing data structures, plus assumptions where the brief is silent.
Each one is marked **[given]** (from the brief / data) or **[assumed]** (my decision).

### Customer & currency
- **[given]** A customer is identified by e-mail. **[assumed]** Matching is case-insensitive and
  trimmed (`Alice@Example.com` = `alice@example.com`); e-mails are stored lower-cased.
- **[given]** `orderCurrency` decides the currency of the order; `deliveryCountry` decides VAT.
  **[assumed]** They are independent: an IE customer paying in GBP is valid (seed: Oliver).
- **[given]** `priceList` prices are optional. **[assumed]** A product without a price in the
  customer's currency cannot be ordered by that customer (`PRODUCT_NOT_AVAILABLE_IN_CURRENCY`);
  we never convert currencies.

### Pricing & VAT
- **[given]** Prices are in minor units, VAT excluded.
- **[assumed]** VAT rates: GB 20%, IE 23% (standard rates; stored as basis points so 13.5% etc.
  could be added without floats).
- **[assumed]** VAT is charged on the discounted price — what the customer actually pays.
- **[assumed]** Rounding is per order line, half-up, to whole minor units. Order totals are sums
  of line amounts, so the lines on the receipt always add up to the total.
- Prices, product names, VAT rate and coupon are **snapshotted** into the order, so later catalogue
  or customer changes never alter an existing order.

### Coupons
- **[given]** Coupons belong to a customer, may be `expired`, have a percentage and an optional
  category.
- **[assumed]** A coupon with a category discounts only products of that category; a coupon with
  `category: null` discounts everything. Uncategorised products are not discounted by a
  category coupon. A coupon that matches nothing in the basket is rejected (`COUPON_NOT_APPLICABLE`)
  rather than silently giving 0 — clearer for the customer.
- **[assumed]** One coupon per order.
- **[assumed]** Coupons are **single-use**. The data model has no "used" flag, so the schema was
  extended with `redeemedByOrderId`. The coupon is held by the order at creation (so two pending
  orders cannot use it twice), released if the order expires unpaid, and kept after a refund.

### Stock
- **[given]** `inStock` and `allowSellingWhenOutOfStock`.
- **[assumed]** Stock is **reserved when the order is created** (not when paid). Otherwise two
  customers could pay for the last unit. Reservation is released when the order expires.
  If `allowSellingWhenOutOfStock` is true, stock may go negative (back-order).
- **[assumed]** A refund does not return stock automatically: whether goods come back is a
  returns/warehouse process, outside this module.

### Order & payment lifecycle

```
                 pay(failure)            pay(success)                request refund         worker: refund ok
 pending/pending ───────────► pending/failed ──────────► confirmed/paid ──────────► confirmed/refund_pending ─────────► refunded/refunded
        │   └─────────────────── pay(success) ──────────────▲
        │ 10 min passed (worker)
        ├──────────────► cancelled/expired          (order status / payment status)
        │ customer cancels (before the deadline)
        └──────────────► cancelled/cancelled
```

- **[assumed]** Two separate statuses, because the brief asks for both "order" and "payment" status:
  - order: `pending` → `confirmed` | `cancelled` → `refunded`
  - payment: `pending` → `failed` (retry allowed) → `paid` | `expired` | `cancelled` → `refund_pending` → `refunded`
- **[assumed]** The customer can cancel an unpaid order (pending or failed) until the payment
  deadline. Cancel and expiry close the order the same way: stock and coupon released, counted
  as abandoned. After the deadline it expires instead; after payment only a refund is possible.
- **[assumed]** A failed payment does not cancel the order: the customer can retry until the
  10-minute window closes.
- **[given]** 10 minutes after creation an unpaid order expires, regardless of the browser.
  **[assumed]** Payment is rejected after `expiresAt` even if the worker has not processed the
  expiry yet — the deadline is enforced by the data, not by the worker's timing.
- **[assumed]** `completedOrdersCount` +1 on successful payment, `abandonedOrdersCount` +1 on
  expiry or cancellation. Refunds do not change these counters.

### Notifications
- **[given]** E-mail after successful payment; must not delay/affect payment; temporary failures
  must not lose notifications.
- **[assumed]** A refund confirmation e-mail is sent as well (same mechanism, low cost).
- **[assumed]** Delivery is at-least-once: in a crash right after the provider accepted the
  e-mail, it may be sent twice. The notification id is passed to the provider as an idempotency
  key, which real providers use to de-duplicate.

---

## 3. Architecture decisions

| Decision | Why | Alternative considered |
|---|---|---|
| **PostgreSQL** | Transactions + row-level locking are exactly what stock reservation, single-use coupons and payment-vs-expiry races need. | SQLite (no Docker needed) — rejected: cannot show multi-instance concurrency honestly. |
| **pg-boss** (queue in Postgres) | Delayed jobs (expiry), retries with exponential back-off, dead-letter queue, cron, safe with many workers (`SKIP LOCKED`) — without adding Redis. One less moving part to run and monitor. | BullMQ + Redis — fine, but an extra stateful component with no clear benefit at this scale. In production with very high volume: SQS / RabbitMQ behind the same `JobQueue` interface. |
| **Separate API and worker processes** | Different workloads: API is latency-sensitive and scales with traffic; worker scales with job volume. Background work never runs inside a request. | Single process with `setTimeout` — rejected: lost on restart, duplicated on multiple instances. |
| **DB row = source of truth, queue = delivery** (transactional outbox) | The notification / refund row is written in the same transaction as the business change. The job is enqueued after commit; if that fails or the job is lost, the worker's periodic sweep finds the row and re-enqueues it. Nothing depends on the queue being perfectly reliable. | Enqueue inside the transaction via pg-boss `db` option — couples the domain to pg-boss internals. |
| **Compare-and-set state transitions** (`UPDATE … WHERE status IN (…)`) | Makes every transition atomic and idempotent without explicit locks; payment and expiry can race safely — exactly one wins. | `SELECT … FOR UPDATE` — also correct, but more code and longer-held locks. |
| **Delayed job + periodic sweep for expiry** | Delayed job gives on-time expiry; the sweep (every minute) is the safety net if a job is lost. | Sweep only — simpler but up to 1 min late; delayed job only — no safety net. |
| **Idempotency-Key header** on create order & payment | Clients retry on network errors; a retry must not create a second order or a second charge. The key is bound to a fingerprint of the request: the same key with a different basket (or payment outcome) is rejected, not silently answered with the old order. | — |
| **Expected total on order creation** | The customer agrees to the total shown in the preview. If prices changed in between, the order is rejected (`409 PRICE_CHANGED`) and the preview refreshed, instead of charging a different amount. | Re-price silently — simpler, but the customer pays a total they never saw. |
| **Fastify + Zod + Prisma** | Fastify: fast, good TS support, built-in structured logging (pino). Zod: one place for request validation. Prisma: typed queries, migrations. | Express (older, less TS-friendly), TypeORM. |
| **Stable library majors** (Prisma 6, TS 5.9, Vite 7, Vitest 3, pg-boss 10) | Newer majors exist (Prisma 8 RC, TS 7) but are release candidates / very fresh. For a deliverable that must "just run", stability beats novelty. | Latest everything. |

---

## 4. Development log

Chronological record of what was done and why.

### 2026-12-05 — Analysis & setup
1. **Read the brief, extracted hidden rules.** The data structures carry rules the brief does not
   state: optional per-currency prices, `allowSellingWhenOutOfStock`, coupon categories and
   `expired`, the order counters. These became the "Business rules" section above.
2. **No seed data was attached** to the brief, although it says customers/products are
   "provided". Asked the recruiter; in the meantime generated `backend/prisma/seed-data.json`
   in exactly the structure from the brief, designed to cover edge cases (see §5).
3. **Infrastructure choice.** First idea was SQLite + DB-backed queue (zero install). Rejected
   because the brief emphasises production thinking (multiple instances, restarts) and SQLite
   cannot demonstrate row-level concurrency. Installed Docker Desktop + WSL2 → Postgres.
4. **Queue choice:** pg-boss over BullMQ/Redis — see §3.
5. **Installed Claude Code skills** (from a curated list): `frontend-design` (Anthropic) and
   `superpowers` (planning / TDD / debugging / verification workflows). Reviewed their content
   before installing; skipped the auto-run session hook.

### 2026-12-06 — Backend
6. **Project skeleton:** npm workspaces (`backend`, `frontend`), `docker-compose.yml` with
   `db`, one-off `migrate`, `api`, `worker`, `web` services. Extra databases `fena_test` /
   `fena_e2e` created by an init script so tests never touch dev data.
7. **Pricing as a pure function first** (`src/domain/pricing.ts`) with unit tests written
   alongside: VAT per country, category coupons, per-line half-up rounding, 100% coupon, invalid
   input. Money is integers only. 9/9 tests green before any DB code existed.
8. **Schema** (`prisma/schema.prisma`): seed structures kept (PriceList flattened into two
   nullable columns), plus `orders`, `order_items` (snapshots), `payment_attempts`, `refunds`,
   `notifications` (outbox), `order_events` (audit timeline). Indexes for the sweep queries.
9. **Order service:** validation shared by `quote` and `create`; stock and coupon reserved with
   conditional updates inside one transaction (items sorted by id to avoid deadlocks);
   idempotency keys; delayed expiry job enqueued after commit.
10. **Payment:** a single compare-and-set `UPDATE … WHERE paymentStatus IN (pending, failed) AND
    expiresAt > now` decides the outcome, so pay-vs-expire and double-pay are race-free.
    Confirmation e-mail row written in the same transaction (outbox).
11. **Worker:** handlers for expiry, e-mail send (retry 4× with exponential back-off, then
    dead-letter → `failed`, manually re-sendable), refund processing, and a cron sweep every
    minute (expire overdue orders, re-enqueue lost e-mails/refunds). All handlers idempotent.
12. **Smoke test by hand (curl):** order with `FURNITURE20` → discount only on the table
    (9 980), VAT 13 184 (per-line rounding), total 79 102 ✔; replay with same Idempotency-Key
    returns the same order ✔; coupon reuse → `COUPON_ALREADY_USED` ✔; failed → paid ✔;
    second payment → `ORDER_ALREADY_PAID` ✔; refund → `refunded` ✔; with 50% simulated e-mail
    failure the refund e-mail failed once and succeeded on the retry 3 s later ✔; unknown
    e-mail → `CUSTOMER_NOT_FOUND` ✔.

### 2026-12-06 — Tests, frontend, Docker, docs
13. **Integration tests on a real Postgres** (`fena_test`), API called via `fastify.inject`, queue
    and providers faked, clock injected (no waiting 10 minutes). Chosen scenarios: business-rule
    rejections, concurrency (oversell, coupon reuse, parallel payments), idempotency, expiry,
    e-mail retry/dead-letter/re-send, sweep recovery, refund, pagination.
14. **A green test was wrong.** The first "payment vs expiry race" test passed but could never
    fail: both sides used the same clock. Rewrote it to simulate clock skew (API: 1 ms left,
    worker: due). **Mutation check:** removed the status guard from `expireOrder` and ran the
    tests again. The new test *still passed*, because the worker always committed first.
    Added deterministic tests for both orderings; the mutant is now caught by 3 tests. Lesson:
    check that a test can fail, not just that it passes. 46/46 green.
15. **Frontend** (React + TanStack Query). Design direction chosen with the `frontend-design`
    skill: a price-list layout instead of a card grid, a receipt-style order page, and one loud
    element (the status band with the payment countdown). Statuses are text plus a colour
    marker, never colour alone. The countdown uses the server's clock offset; the server
    enforces the deadline anyway. Order page polls while a background change is expected
    (pending payment, refund, e-mail).
16. **Visual check with screenshots** (Playwright, 1280 px and 390 px): fixed a broken rule
    above the grand total (grid column gap).
17. **Bug: `tsx` does not load `.env`.** The worker ran with default settings. Fixed with
    `--env-file-if-exists=.env` in the dev scripts.
18. **Playwright e2e** on a separate stack (ports 3100/5174, database `fena_e2e`, payment window
    15 s) in two projects: Desktop Chrome and Pixel 7. Found before the first run: Playwright
    starts `webServer`s one by one and waits on a URL; the worker has no URL, and with
    `reuseExistingServer` it would silently not start. API and worker now start in one command.
    Also: the root package needed `"type": "module"` so the e2e setup can import the seeder.
    6/6 green, including "order expires with the browser closed".
19. **Docker images:** one backend image used for three roles (migrate / api / worker), and nginx
    for the static frontend + `/api` proxy. **Bug:** the API health check failed because in
    Alpine `localhost` → `::1` (IPv6) while the server listens on IPv4. Fixed with `127.0.0.1`.
20. **Scaling check:** `--scale api=2 --scale worker=2`. Requests were served by both API
    replicas (18/9), e-mail jobs split 2/2 between workers, 2 of 4 e-mails failed once
    (30% failure rate) and were delivered on retry.
21. **Docs:** README (setup, tests, decisions, limitations, production readiness),
    ARCHITECTURE.md (Mermaid diagrams), AI_USAGE.md.
22. **Self-review fix:** when two payments raced, the loser got a generic `ORDER_NOT_PAYABLE`,
    because the error was explained from the order as read *before* the transaction. It now
    re-reads the current state and returns `ORDER_ALREADY_PAID`. The test asserts the code.

### 2026-12-06 — Clean-code refactoring (behaviour unchanged, guarded by the tests)
23. **Backend: split by responsibility.**
    - `order-service.ts` and `lifecycle.ts` (~500 lines together) became `orders/commands/*`
      (customer actions), `orders/jobs/*` (worker), `validation.ts`, `queries.ts`.
    - `app.ts` became `api/routes/*` + `schemas.ts` (all request validation and limits in one
      place) + `error-handler.ts`.
    - `catalog/` holds read access to customers and products. Other modules own that data;
      keeping it separate shows the boundary.
24. **Backend: one source of truth for rules.**
    - Status lists (`['pending','failed']`) were repeated in three files. They now live in
      `domain/order-state.ts` (`canPay`, `canRefund`, `availableActions`), with unit tests.
    - The 9 hand-written `orderEvent.create` calls became `recordEvent()` with typed
      `ORDER_EVENT` names.
    - The outbox insert became `addToOutbox()`.
    - Magic numbers became named constants: sweep batch and staleness, job retry policy,
      provider latency.
    - The worker's queue → handler mapping is a typed table instead of repeated
      `boss.work` calls. Graceful shutdown is shared by API and worker (`shutdown.ts`).
25. **Tests: shared setup.** The DB reset (`TRUNCATE` + seed) was duplicated in integration and
    e2e setup and is now `test/reset-db.ts`. E2E ports, TTL and timeouts are in `e2e/env.ts`.
26. **Frontend: layers.**
    - The API is split into `api/{client,endpoints,types,queryKeys}`.
    - Data access goes only through hooks (`useOrder`, `useQuote`, `useOrderActions`, …), so
      components never touch fetch or cache keys. Each mutation hook knows which cached
      data it makes stale.
    - UI logic moved into hooks too: `useBasket`, `useCountdown`, `useIdempotencyKey`.
27. **Frontend: reusable components.**
    - `Totals` was duplicated in the basket and the receipt and is now one component.
    - `StatusText` covers order, payment and e-mail statuses. E-mail status was spelled
      differently on two pages ("Delivered" vs "Sent") and is now consistently "Sent".
    - Also extracted: `Button`, `Stepper`, `SegmentedControl`, `PageIntro`, `Header`.
    - Pages are composed from feature parts: `StatusBand`, `OrderActions`, `Receipt`,
      `OrderEmails`, `OrderTimeline`, `ProductRow`, `Basket`, `CouponSelect`, `MailItem`, …
    - Constants (poll intervals, limits, demo customers) and URL paths each live in one file.
28. **Verified after refactoring:** typecheck clean; 54 backend tests (46 before + 8 new for
    the state machine); 6/6 e2e on desktop and mobile; Docker images rebuilt and smoke-tested.
    The worker shuts down gracefully on SIGTERM.

### 2026-12-06 — Improvements after self-review
29. **Git history in logical commits** (setup, backend, tests, frontend, e2e, docs) and
    **GitHub Actions CI**: typecheck, Vitest on a Postgres service, Playwright, Docker build.
    `.gitattributes` forces LF so Windows and CI see the same files.
30. **Customer cancellation.** The brief asks for "available order actions"; an unpaid order had
    only "pay". Cancel and expiry do the same thing (close an unpaid order, release stock and
    coupon), so both now call one function, `closeUnpaidOrder`, a compare-and-set that differs
    only in the deadline condition (cancel: before it, expiry: at or after it). Cancel vs payment
    is race-free for the same reason as expiry vs payment (test: 10 concurrent rounds, exactly one
    wins each time). New payment status `cancelled`; paying a cancelled order → `ORDER_CANCELLED`.
    UI: "Cancel order" with a confirmation; stock and coupons are refreshed afterwards.
31. **`npm run db:reset`**: wipe orders, restore seed stock and coupons, for repeatable demos.
    The reset used by the tests moved next to the seed (`prisma/seed-lib.ts`), so tests, e2e and
    the script share one implementation. Queued jobs for deleted rows are harmless: every handler
    already skips rows that no longer exist.
32. **Idempotency-Key fingerprint.** Before, a reused key returned the first order even if the new
    request was a different basket, hiding a client bug. Now a sha256 of the canonical request
    (normalised e-mail, merged and sorted items, upper-case coupon) is stored with the order. Same
    meaning → same order; different basket → `422 IDEMPOTENCY_KEY_REUSED`. Payment: same key with a
    different outcome is rejected the same way.
33. **Price-change guard.** The basket sends the total it showed (`expectedTotalMinor`). If the
    catalogue price changed between preview and order, the order is refused with
    `409 PRICE_CHANGED` (details: expected and actual total), nothing is reserved, and the UI
    refreshes the preview. Optional field, so API clients without a preview still work.
34. **Verified:** typecheck clean; 68 backend tests (14 new: state machine, cancellation incl.
    race, fingerprint, price change); 8/8 e2e on desktop and mobile (new: cancel returns stock).
35. **First CI run found a real start-up bug.** E2E failed on GitHub with only "exit code 1":
    server logs went to stdout, which Playwright hides. With `stdout: pipe` the cause was
    visible: API and worker start together and both create the pg-boss queues; on a **fresh**
    database pg-boss creates tables and indexes and the two transactions **deadlock** (`40P01`),
    so the API crashed. Locally the queues already existed, so it never showed. In production
    it would hit the first rollout of several replicas. Reproduced with a test (4 instances, fresh
    schema, 5 rounds: failed every time), fixed by retrying queue creation on deadlock with a
    short random pause (creating a queue is idempotent), test now passes.

---

## 5. Seed data (edge cases on purpose)

| Customer | Country / currency | Why |
|---|---|---|
| alice@example.com | GB / GBP | valid `WELCOME10`, category coupon `FURNITURE20`, expired `SUMMER15` |
| liam@example.ie | IE / EUR | `TECH15` (electronics), `SAVE5` |
| emma@example.com | GB / GBP | no coupons |
| siobhan@example.ie | IE / EUR | expired `LOYAL25`, fractional `HOME12` (12.5%, furniture) |
| oliver@example.ie | IE / GBP | delivery country and currency differ |

| Product | Why |
|---|---|
| Ergonomic Office Chair | `inStock: 0`, `allowSellingWhenOutOfStock: true` → back-order |
| 27" 4K Monitor | `inStock: 0`, not allowed → cannot be ordered |
| Walnut Bookshelf | 2 left → concurrency / last-unit tests |
| Smart Speaker | GBP price only → not available to EUR customers |
| Ceramic Mug Set | EUR price only |
| Desk Lamp, Mug Set, Blanket | `category: null` → not discounted by category coupons |
