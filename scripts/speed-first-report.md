# First-impression speed report

Measured with `node scripts/speed-first.js <base>` (two passes) plus browser CDP for gate-ready.

## Budgets

| Moment | Local target | Prod target | Hard fail |
|--------|--------------|-------------|-----------|
| `GET /` TTFB | ≤ 400ms | ≤ 800ms | > 2s |
| Gate form ready | ≤ 1.5s | ≤ 2.5s | > 4s |
| `/api/me` | ≤ 300ms | ≤ 600ms | > 2s |
| `/api/sample` | ≤ 800ms | ≤ 1.5s | > 3s |
| `/api/notes` | ≤ 400ms | ≤ 800ms | > 2s |
| Gate `bundle.js` decoded | ≤ 450KB | ≤ 450KB | > 900KB |
| `/api/choose` lookup (cookie) | ≤ 3s | ≤ 8s | > 12s |

## Before fix (production + local monolith)

| Check | Local | Production |
|-------|-------|------------|
| `GET /` TTFB | ~10–60ms | pass 1 **408ms**, pass 2 81ms |
| `/api/me` | 1ms (401) | 77–124ms |
| `/api/sample` serial | 30–255ms warm | pass 1 **627ms**, pass 2 139ms |
| Parallel guest wall | ~90–120ms | ~180–240ms |
| Blocking JS | **one** `bundle.js` **1,997,433** bytes decoded (~504KB gzip) | same |
| Blocking CSS | **one** `bundle.css` **637,409** bytes | same |
| Gate ready (CDP, guest) | ~20–120ms with warm disk cache | wait off by ~0–300ms after `/api/me` path; DCL ~119ms |

**Verdict:** API budgets mostly **PASS**. First impression risk was **asset weight**: every guest parsed ~2MB JS + ~637KB CSS before the gate felt done on a cold phone network.

## Fixes shipped locally

1. **Split bundles** ([`script-bundle.js`](../script-bundle.js)): gate-critical JS/CSS first; remainder as deferred `bundle-more.js` / `bundle-more.css`.
   - Gate JS ≈ **342KB** (was 2.0MB blocking)
   - Gate CSS ≈ **141KB** (was 637KB as one sheet)
   - Rest loads with `defer` / second stylesheet so the sign-in form is not waiting on Find/Fantasy/Admin.
2. **`/api/sample` hold** (30s) + warm tick ~2.5s after listen so the double guest fetch is cheap after boot.

## After fix (local)

| Check | Pass 1 (after sample warm) | Pass 2 |
|-------|----------------------------|--------|
| Gate `bundle.js` | **342,165b** PASS | same |
| Gate `bundle.css` | 141,433b | same |
| `bundle-more.js` | 1,655,267b (deferred) | same |
| Guest APIs | PASS when sample hold is warm | PASS |

Cold restart before the 2.5s sample warm can still miss the local `/api/sample` 800ms target once; after warm, sample is ~1–20ms.

## Production (pre-deploy)

Harness on `https://parlayoftheday.com` still serves the **old single bundle** until this ships. Re-run after deploy:

```bash
node scripts/speed-first.js https://parlayoftheday.com
```

Expect gate `bundle.js` ≤ 450KB and a second `bundle-more.js` line.

## Signed-in path

Not timed in this pass (no `SPEED_COOKIE`). To measure board + choose:

```bash
SPEED_COOKIE='pod=…' node scripts/speed-first.js http://127.0.0.1:3000
```

Earlier CDP (signed-in, warm): `/api/board` ~85KB transfer / ~1.1MB decoded; one `/api/choose` ~1.0s. Board payload size is the next first-desk follow-up after deploy.

## How to re-run

```bash
node scripts/speed-first.js http://127.0.0.1:3000
node scripts/speed-first.js https://parlayoftheday.com
# optional member cookie:
SPEED_COOKIE='…' node scripts/speed-first.js https://parlayoftheday.com
```

Writes `scripts/speed-first-last.json`.

## Slow 3G browser loop (CDP: 50 KB/s, 2000 ms RTT)

Target: gate sign-in interactive in **≤ 5s** (web.dev Slow 3G load goal).

| Iteration | Gate ready / DCL | Notes |
|-----------|------------------|-------|
| Before fixes | **~32s** | `bundle-more.js` deferred still blocked DCL; logo/share fought for bandwidth |
| After post-gate `bundle-more` + deferred heavy images | **~10s** | more no longer blocks gate |
| After leaner gate + desk hydrate after sign-in | **~5.0s** | only `bundle.css` + `bundle.js` before the form |

Gate bundle is now membership/desk only (~33 KB gzip JS, ~11 KB gzip CSS). Desk art, ticker, logo, and the rest of the app load after the form is up.
