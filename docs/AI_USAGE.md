# AI-assisted development

I used **Claude Code** (Claude Opus, in VS Code) as a pair programmer for the whole task. I made the
decisions and set the direction; the AI analysed, proposed, wrote code and ran the checks. Every
step was reviewed, run and tested before moving on. A running log of actions and the reasons
for them is kept in [SPEC.md](SPEC.md#4-development-log).

## How AI was used at each stage

| Stage | What the AI did | What I decided / checked |
|---|---|---|
| **Requirements analysis** | Summarised the brief and pulled out the rules hidden in the data structures: optional per-currency prices, `allowSellingWhenOutOfStock`, coupon categories, order counters. Flagged that the seed data mentioned in the brief was missing. | Which assumptions to make. Asked the recruiter about the seed data. |
| **Planning** | Proposed the stack, status model and reliability approach (outbox, compare-and-set transitions, delayed job + sweep). | Rejected the first "zero-install SQLite" proposal: the brief stresses production thinking, so I wanted real Postgres. Added Playwright e2e and a spec log. |
| **Research** | Checked current package versions. Read the installed **pg-boss type definitions and SQL** to confirm the API (e.g. that `createQueue` is idempotent via `ON CONFLICT DO NOTHING`) instead of relying on memory. | Chose stable major versions over release candidates. |
| **Implementation** | Wrote the domain, API, worker, UI and tests incrementally. Money logic came first, as a pure function with unit tests. | Reviewed each module. |
| **Review & validation** | Ran unit, integration and e2e tests, curl smoke tests, screenshots at desktop and mobile sizes, and a 2×API + 2×worker scaling check. | Looked at the screenshots and results. |

## Representative interactions

**1. Pushing back on a "simpler" infrastructure proposal**

> **AI:** Docker isn't installed. Recommended: SQLite + a job queue in a DB table, zero install…
>
> **Me:** *"But the requirement is production-like."*
>
> **AI:** Agreed that SQLite can't demonstrate row-level concurrency across instances. It proposed
> Postgres + pg-boss (queue in the same database, no Redis) and installed Docker Desktop and WSL2.

**2. Catching a test that tested nothing (mutation check)**

All 44 tests passed on the first run, which is suspicious. When the AI reviewed the
"payment vs expiry race" test, it found the test could never fail: both operations used the same
clock, so expiry was never due. It rewrote the test to simulate clock skew between the API and
the worker. It then **deliberately broke the production code** (removed the status check in
`expireOrder`) to confirm the new test fails. The first rewrite still passed against the broken
code, because the worker always committed first. Deterministic tests for both orderings were
added, and the mutant was then caught by 3 tests.

**3. Bugs found by running things, not by reading code**

- `tsx` does not load `.env`. The worker silently used defaults (email failure rate 0). Found
  in the worker's startup log and fixed with `--env-file-if-exists`.
- Docker health check failed: in Alpine `localhost` resolves to IPv6 `::1`, while the server
  listened on IPv4. Found from the container logs and `wget` inside the container.
- Playwright's sequential `webServer` start would have skipped the worker, because it waits on a
  URL that the API had already made available. Fixed by starting API and worker in one command.
  The expiry e2e test would otherwise have only "passed" by luck or failed for the wrong reason.

**4. Prompts used** (originally in Ukrainian, translated)

- "Analyse the task and first tell me briefly what needs to be done."
- "We also need Playwright, and a spec file where you record the actions with explanations."
- "Review this list of Claude Code skills and install the ones that fit." → installed
  `frontend-design` and `superpowers` after reviewing their contents. Third-party skills can
  execute code, so their scripts were inspected first.

## What I would not delegate

- Business assumptions (single-use coupons, reserving stock at creation, no restock on refund).
  The AI proposed them; I accepted or changed them knowingly.
- Trusting a green test suite without checking that the tests can fail.
- Anything that touches the machine or the outside world (installing software, publishing)
  without seeing what it does first.
