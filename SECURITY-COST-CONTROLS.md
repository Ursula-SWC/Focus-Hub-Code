# Focus Resource Hub v1: security and cost controls

Updated 18 November 2026

## Implemented in the application

### Edge response cache

The Worker caches the public home/events page and resource directory with Cloudflare's `caches.default` cache. Cache keys use the exact page path and omit query parameters because these pages do not vary by query string. Successful public pages are fresh for 60 seconds and have a 5 minute stale-while-revalidate window. A second edge copy is retained for up to 24 hours and is served if D1 returns an error. It is marked `x-hub-cache: STALE` and `Cache-Control: no-store` so clients do not extend the stale period. This Worker cache reduces repeat D1 queries, but a cache lookup still starts a Worker invocation.

Only successful, public `GET` responses enter the cache. Authenticated pages and admin APIs keep `private, no-store`; error responses are not cached. Cache storage is best-effort and location-local, so a first visitor in a Cloudflare location still queries D1. Static files remain served by the Site platform. Cloudflare does not cache HTML by default at its CDN; an owner-controlled cache rule for the three public paths could reduce Worker invocations too, if the managed hostname supports that feature.

### Rate limits

Cloudflare Worker Rate Limiting bindings run before application routing. The limits use the edge-provided `CF-Connecting-IP`, never a caller-provided forwarding header. Admin writes are subject to both admin limits.

| Traffic | Limit | Scope |
| --- | ---: | --- |
| Public home, resources, events | 120 requests / 60 seconds | Per IP, shared across these pages |
| Admin page and read APIs | 30 requests / 60 seconds | Per IP |
| Admin save, import, delete APIs | 30 admin requests and 10 write requests / 60 seconds | Per IP, both counters apply |
| Sign-in, sign-out, callback | 20 requests / 60 seconds | Per IP |

Search and event filters run in the browser against the already-rendered listing; there is no search API or per-keystroke D1 query. Resource and event pages use the public page limit. D1-backed admin reads and writes use the admin limits. Cloudflare's binding limits are approximate and per location, so they reduce abuse and accidental bursts but are not a globally strict quota. If a binding is unavailable, the Worker remains available; Cloudflare edge controls and authenticated authorization remain necessary safeguards.

### Administration access

The admin page requires ChatGPT sign-in and an email present in `ADMIN_EMAILS`; signed-in accounts outside that allowlist return to the public hub. Every admin API independently checks sign-in and the same allowlist before touching D1. Mutations also require JSON and reject cross-site requests. Admin responses are never cached. Request bodies are capped at 1 MB, and imports are capped at 50 entries per call.

## Hosting dashboard actions still required

The Sites source and deployment interface can update Worker code, but it does not expose the Cloudflare zone's Bot Fight Mode, WAF, billing, or account notification settings. Those controls were not changed by this source update.

1. **Bot filtering:** In the Cloudflare account that owns the public hostname, review Security > Settings and enable Bot Fight Mode if available. Start in the least disruptive mode and watch challenges/blocks, because legitimate community users may use assistive technology, shared networks, or older devices. Add only narrowly scoped exceptions after reviewing real traffic.
2. **Edge cache and firewall:** Review Security Events after enabling bot filtering. If the hostname supports Cloudflare Cache Rules, cache only anonymous `GET` requests for `/`, `/events`, and `/resources` for 60 seconds; bypass `/admin*`, `/api/admin*`, and sign-in/callback paths. Add managed or rate limiting rules for abusive paths only if the hostname supports those rules. Keep the application cache and rate limits as additional layers.
3. **Budget controls:** Review Workers usage and D1 row metrics in the Cloudflare dashboard. On a paid, usage-billed account, configure Workers spend alerts and a budget alert before setting a hard spending limit. A Worker spending limit applies to the account, not this Site, and can stop unrelated Workers too. Pick amounts based on the charity's account-wide budget.
4. **Free plan alerts:** Confirm the account's notification recipients can receive Cloudflare usage emails. Review Workers requests and D1 rows read/written weekly during launch, then monthly once traffic is predictable. Investigate sustained growth before upgrading or adding services.
5. **Admin allowlist:** `ADMIN_EMAILS` is now set in production to the Site owner's account only. Review it when staff or volunteer roles change; add only approved administrators.

## Free tier and resilience notes

Cloudflare currently documents Workers Free as 100,000 requests per day and D1 Free as 5 million rows read per day, 100,000 rows written per day, and 5 GB total storage. Free daily counters reset at 00:00 UTC. Cloudflare enforces D1 daily read/write limits; once exceeded, D1 queries fail until reset. This means cached public pages may continue to work in Cloudflare locations that have a valid cached copy, but cache misses and uncached admin operations can fail during the quota window. The 24-hour stale copy improves availability, but Cloudflare Cache API storage is not a durable archive and does not guarantee every location has a copy.

The D1 query filters by indexed `status` and `kind`; search/filtering adds no server queries. Keep the listing modest, review D1 `rows_read` and `rows_written`, and retain database backups. If traffic regularly approaches free limits, move to a paid usage plan after reviewing a month of measurements; do not add a second database or storage service without a clear need.

## Remaining risks

- The public host is on the managed `chatgpt.site` domain. This project does not own that DNS zone, so account-level bot mode, custom cache rules that can bypass Worker execution, WAF rules, and spending limits cannot be asserted from source code. These need an owner with access to the underlying Cloudflare account.
- Rate limits are approximate and independent in each Cloudflare location. A distributed bot can exceed the configured rate across locations. Use WAF/bot controls at the zone edge for broader filtering.
- Cache copies are location-local and may be evicted. The stale fallback is a resilience aid, not a service-level availability guarantee; stale public information can be up to 24 hours old during a D1 outage.
- If D1 daily limits or a Worker account spending limit is reached, admin writes stop until service resumes. Keep a recent export/backup and use the published public pages as the visitor-facing fallback.
- If the `ADMIN_EMAILS` allowlist is removed or incorrect, no signed-in user receives admin access. Keep it limited to approved administrators.

## References

- [Cloudflare Workers Rate Limiting API](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)
- [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
- [Cloudflare D1 pricing and limits](https://developers.cloudflare.com/d1/platform/pricing/)
- [Cloudflare spending limits and alerts](https://developers.cloudflare.com/billing/manage/spend-management/)
