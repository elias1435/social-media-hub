@AGENTS.md

## Modules

Each company can have modules switched on or off (`/settings/modules`, system admins). Full guide: `docs/modules.md`.
- Every new page and API route belongs to a module, or is deliberately shared (team, settings, activity log). Pages call `moduleOffPage("<key>")` first; API routes use `hasOrgPermission` / `getSupportAccess(permission, "<key>")` / `hasModule`; background jobs skip companies whose module is off.
- A new module goes in `lib/modules/registry.ts` with `defaultOn: false`.

## Support Suite

AI customer-support suite (unified inbox, AI auto-reply, test arena, leads/orders, tickets, analytics, later calls). Full brief: `docs/support-suite-prompt.md`. Approved plan: `docs/support-suite-spec.md`. For our own Organizations only: no billing, no public signup, no reselling.

### How we work
- Before every session: `git status` and `git pull --ff-only origin main`. Never work on `main`.
- Read first: this file, `AGENTS.md` (Next.js 16: read the relevant guide in `node_modules/next/dist/docs/` before using any Next API), `docs/DEPLOYMENT.md`, `prisma/schema.prisma`, and the files the spec touches.
- One phase at a time, each on its own branch `feat/support-phase-N-<name>`, pushed for a PR. Each phase ends with `npm run lint` and `npm run build` passing, then stop and give a manual test checklist (incl. a test Facebook account messaging the Page, never a real customer, and a WhatsApp coexistence number: echo → AI pauses).
- Never replace existing files wholesale: targeted edits, and report file + line numbers changed. New files can be written complete.
- Migrations are additive only (new tables/columns, nullable or defaulted). Never drop or rename. Migrations run at build only when `DEPLOY_ENV=production`; the owner backs up the Hostinger DB before merging.
- Reuse what exists: `SocialAccount` + `encryptToken`/`decryptToken`, Organization/Membership/roles, `hasOrgPermission`, `ActivityLog`, `Notification`/`notifyWorkspaceUser`, `AutomationJob` + `/api/automation/run`, `sonner`, `lucide-react`, Tailwind 4. New permission keys (`support.inbox.view`, `support.inbox.reply`, `support.ai.configure`, `support.leads.manage`, `support.calls.use`) go in via `INSERT IGNORE` in a migration and in `prisma/seed.ts`.
- Ask before adding any npm dependency; prefer `fetch` over SDKs.
- Secrets only in env vars (or encrypted in DB for AI provider keys), documented in `docs/DEPLOYMENT.md`, never committed, never logged, never sent to the browser.
- Definition of done per phase: lint + build pass, migration additive and tested on MySQL, env vars documented, permission check on every new page and API route (restricted user gets 403), test checklist, changed-files summary with line ranges.

### Hosting constraints
- Hostinger Node.js app (standalone Next server, long-running), deployed from `main`. MySQL only. No Redis, no separate worker. Cron = one authenticated POST per minute to `/api/automation/run`.
- AI replies: webhook responds 200 at once and processes with `after()`; also persist an `AutomationJob` (`ai_reply`) so the cron sweeps up anything missed after a restart. Idempotent: lock per conversation, never double-reply.
- Message merge wait: default 10s (configurable 10–40s); a new inbound message restarts the wait; then answer all pending messages in one reply.
- Live inbox uses polling (4–5s open thread, 10–15s list) behind one hook so it can become SSE later.
- Voice/AI calls (phase 6) run as an external service behind an authenticated internal API; design doc first.

### Meta rules
- Messenger/Instagram/WhatsApp free-form replies only within 24h of the customer's last message; outside it, show "window closed" (WhatsApp: approved templates only). AI never sends outside the window.
- `pages_messaging`, `pages_manage_posts`, `pages_manage_engagement` and `pages_read_user_content` were approved by Meta (submission of 2026-12-29; app Published). `pages_manage_metadata` (Page webhooks) and `instagram_manage_messages` are unconfirmed. WhatsApp is live and is the first channel for AI testing.
- Human takeover: WhatsApp `ECHO` (phone app) or a Messenger echo not sent by our app (Business Suite) pauses AI for that conversation (default: stay paused until re-enabled; optional auto-resume after X hours).
- One webhook URL only: extend `app/api/webhooks/meta/route.ts`, keep signature verification.

### AI guardrails
- Prices, delivery charges and totals come only from catalog/settings via tools; totals computed in code; order confirmation sent verbatim from the template.
- Missing info → say the team will confirm, collect phone, create a ticket. Never invent policies, discounts or availability.
- Reply in the customer's language/script (Bangla, Banglish, English). Per-customer AI reply limit, then hand off. Unknown image → configurable (default: pause AI + ticket).
- Provider-agnostic `lib/ai/` with tool calling; providers and keys configured in `/settings/ai-providers` (system admin only, keys encrypted, shown as last 4 only); no hard-coded model names; fallback to next enabled provider; log usage and cost in `AiUsage`.

### UI
- Presswayy-style layout and interactions (3-panel inbox, phone-mockup sandbox, checklist cards) in our own design and brand; never copy their code, assets or styling. Stay consistent with the existing AppShell, mobile-responsive. Keep UI strings centralised for a later বাংলা toggle.
