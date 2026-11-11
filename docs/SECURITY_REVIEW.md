# Security review (Phase 7, 2026-11-11)

Scope: the full repository at branch `phase-7/production`. Method: code review of every request path, dependency audit, automated tests (unit, HTTP and MySQL integration), and browser checks against a running server.

## Dependency audit

| Finding | Severity | Action | Result |
|---|---|---|---|
| zod < 4.6.6: memory exhaustion on oversized constrained collections | High | Upgraded to zod 4.6.7 (pinned). Feed-config validation adjusted so its error messages do not depend on the zod version. | `npm audit` (server): 0 vulnerabilities |
| vite ≤ 6.4.3 and esbuild: development server could be read by other sites | High (dev only) | Upgraded to vite 8.3.5 with @vitejs/plugin-react 6.1.2 | `npm audit` (client): 0 vulnerabilities |
| react-router 6.0.0 – 7.17.0: open redirect and SSR constructor injection | Moderate | Upgraded to react-router-dom 7.18.5. The app uses no SSR hydration. | Verified in a real browser (63 page and viewport checks) |
| New dependency nodemailer | — | 10.2.1 pinned: no dependencies of its own, released more than two weeks before adoption | 0 vulnerabilities |

Versions were chosen at least two weeks after their release, as a supply-chain precaution. CI now runs `npm audit --audit-level=high` on every push.

## Code review findings and fixes

| Area | Finding | Status |
|---|---|---|
| SQL | All 18 interpolated SQL strings were checked. Each inserts code constants, generated `?` lists, or fragments chosen from fixed maps; user values always use placeholders. A defensive `ORDER BY` fallback was added. | No injection found |
| Sessions | JWT HS256 in httpOnly SameSite=Strict Secure cookies. Cookie lifetime = token lifetime. `session_version` is checked on every API request, so password reset and account deletion revoke all sessions. | Fixed in Phase 6 |
| Session check scope | The session lookup ran on every request, including static files. | Fixed: `/api` only |
| CSRF | Double-submit token, constant-time and byte-length safe. Only `/api/webhooks/` is exempt (server-to-server, shared-secret auth). Tested. | OK |
| Login | Per-IP limit (20 per 15 min) plus a **new per-account limit** (10 failed attempts per email per 15 min; successful logins not counted). Timing-equalised for unknown emails. | Added |
| One-time tokens | 32 random bytes; only SHA-256 hashes stored; atomic single use; 24 h or 1 h expiry; a new token voids older ones | OK |
| Account enumeration | Forgot-password gives the same answer for every email. Registration still reveals an existing email (409), an accepted trade-off. | Documented |
| Headers | New CSP: scripts from this origin only, images from https, fonts from Google, `frame-ancestors 'none'`, `object-src 'none'`. HSTS. `X-Content-Type-Options`. Referrer policy. No `X-Powered-By`. CSP verified to block injected inline script. | Added |
| HTML injection in server-rendered metadata | All values HTML-escaped; JSON-LD escapes `<`, U+2028 and U+2029. Tested with `</script>` payloads. | OK |
| Proxy and IP | `TRUST_PROXY` is configurable, so rate limits and click hashes see the real client IP behind Caddy or a CDN | Added |
| Secrets | Only in env files (git-ignored, mode 600 in production). Never logged: request logs drop query strings, and the Gemini/Cuelinks keys never appear in URLs that are logged, in errors or in responses. The `log` mail transport is refused in production. | OK |
| Outbound links | Offer URLs validated at import (http/https, no credentials). The client opens only http(s). Cuelinks tracking URLs are used only over https. | OK |
| AI assistant | Model output is checked: product ids restricted to the context, and money amounts must match catalogue prices or the text is withheld. Prompt data is marked as data, not instructions. Global daily cap plus per-IP limits. | OK |
| Webhook | Disabled until a 24+ character secret is set; constant-time compare; idempotent; never overwrites API data | OK |
| Uploads and file paths | No user file uploads. The feed config path is operator-controlled. | N/A |

## Residual risks (accepted or for the founder to decide)

1. A copied session token stays valid until it expires (2 h) unless the password is reset or the account deleted.
2. Rate-limit counters are in memory, per process. Running more than one Node process needs a shared store, such as Redis.
3. Registration reveals whether an email already has an account.
4. The CSP allows `'unsafe-inline'` styles, because React style attributes are used. Scripts are not affected.
5. Gemini free tier: Google may use prompts to improve its products, and EEA, UK and Swiss users require the paid tier (see docs/AI_ASSISTANT.md).
6. No independent penetration test has been done. Consider one before significant traffic.
