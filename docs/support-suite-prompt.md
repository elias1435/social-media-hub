# Prompt for Claude Code — AI Customer Support Suite for Social Hub

> Paste everything below this line into Claude Code, opened in the `social-media-hub` repo.

---

You are working in my existing repo **social-media-hub** (live at https://social.ashikinternational.com). I want to add a full **AI customer-support suite** to it, modelled on the features and UX of **Presswayy** (a Bangladeshi AI inbox product, described in detail below). This is **for my own businesses only** (Ashik International, Geo Market BD, and any other Organization in the app) — **no billing, no public signup, no reselling**.

Do **not** start writing code yet. Follow the "How we work" section first.

## 1. How we work (my rules — follow strictly)

0. **Before every session**: run `git status` and `git pull --ff-only origin main` (my local copy auto-syncs, but confirm). Never work directly on `main`; commit on the phase branch and push it so I can open a PR.
1. **Read first:** `CLAUDE.md`, `AGENTS.md` (this is Next.js 16 — read the relevant guides in `node_modules/next/dist/docs/` before using any Next API), `docs/DEPLOYMENT.md`, `prisma/schema.prisma`, `lib/whatsapp.ts`, `lib/meta-connection.ts`, `lib/permissions.ts`, `app/api/webhooks/meta/route.ts`, `app/api/automation/run`, `app/whatsapp/**`, `app/facebook/messages/**`, `components/facebook/Messenger*`, `components/whatsapp/**`, `components/layout/**`.
2. Then write **`docs/support-suite-spec.md`** (the plan: data model, routes, phases, risks) and **add a "Support Suite" section to `CLAUDE.md`** summarising the rules in this prompt. Show me both and **wait for my approval**.
3. Work **one phase at a time**, each on its own branch (`feat/support-phase-N-<name>`), ending with `npm run lint` + `npm run build` passing. Stop after each phase and give me a test checklist.
4. **Never replace whole files blindly.** When changing an existing file, make targeted edits and tell me the file + line numbers you changed. New files can be complete.
5. **Database migrations must be additive only** (new tables/columns, nullable or defaulted). Never drop/rename existing columns or tables. Follow `docs/DEPLOYMENT.md` (migrations run at build when `DEPLOY_ENV=production`; I take a Hostinger DB backup before merging).
6. Reuse what exists: `SocialAccount` (encrypted tokens), `Organization`/`Membership`/roles & permissions, `ActivityLog`, `Notification`, `AutomationJob` + `/api/automation/run` worker, `sonner` toasts, `lucide-react` icons, Tailwind 4. Add new permission keys into the existing permission system (e.g. `support.inbox.view`, `support.inbox.reply`, `support.ai.configure`, `support.leads.manage`, `support.calls.use`).
7. Ask me before adding any new npm dependency; prefer `fetch` over SDKs where it's simple.
8. All secrets in env vars, documented in `docs/DEPLOYMENT.md` (never committed).

## 2. Hosting constraints (design around these)

- Production is a **Hostinger Node.js app** running the Next.js standalone server (a long-running process), deployed from `main` via Hostinger Git. Cron = one authenticated POST per minute to `/api/automation/run`. No Redis, no separate worker process, MySQL only.
- Therefore:
  - **AI replies** must be triggered from the webhook using Next's `after()` (respond 200 to Meta immediately, then process). Also persist an `AutomationJob` (kind `ai_reply`) so the per-minute cron **sweeps up anything missed** if the process restarted. Make processing idempotent (lock per conversation; never double-reply).
  - **"Message merge wait"**: after an inbound message, wait N seconds (default 10, configurable 10–40). If another inbound message arrives for that conversation in that window, restart the wait; then answer all pending messages in one reply.
  - **Live inbox**: start with lightweight polling (every 4–5s on the open conversation, 10–15s on the list) behind a small hook, so it can later be swapped for SSE.
  - **Voice/AI calls** (phase 6) cannot run inside Hostinger; design them as an external service with a clean interface (see §8).

## 3. Meta platform rules (must be respected in code)

- **Messenger/Instagram**: replies allowed within the **24-hour standard messaging window** from the customer's last message. Outside it, don't send (show "window closed" in the UI). `pages_messaging` Advanced Access is **submitted and pending** for my Meta app — until approved, Messenger AI replies only reach people with a role on the app. Build it anyway; surface the status clearly. **WhatsApp is already approved and live**, so WhatsApp is the first real channel to test AI replies on.
- **WhatsApp (Cloud API, coexistence with the WhatsApp Business app)**: free-form replies only inside the 24h customer-service window; outside it only approved **templates** (template sending already exists — reuse it). Staff also reply from their phones: messages arriving as **`ECHO`** (already modelled in `WhatsAppDirection`) mean **a human took over → pause AI for that conversation** (configurable auto-resume after X hours, default: stay paused until re-enabled from the inbox).
- Same rule for Messenger: if a page admin replies from Facebook/Meta Business Suite (message echo), pause AI for that thread.
- One Meta app, one webhook URL (`app/api/webhooks/meta/route.ts`) — extend it, don't create a second one. Keep signature verification.

## 4. Feature scope (Presswayy-equivalent, adapted)

### 4.1 Unified Inbox (`/support/inbox`) — the centrepiece
- **Store every message** for Facebook Messenger, Instagram DM and WhatsApp in unified tables (Messenger is currently fetched live and not stored — the webhook must now persist messages; add a one-off "import recent conversations" sync from the Graph API for existing threads). Keep `WhatsAppMessage` working; either write to both during transition or migrate reads to the new tables — propose which in the spec.
- **3-panel layout**:
  - **Left**: tabs **Messages / Orders / Unreplied / Tickets / Comments**; channel filter chips **All · Facebook · Instagram · WhatsApp · (Website, Calls later)**; page/number switcher (like Presswayy's "Video Book ▾" selector, scoped to the user's Organizations); search by name or phone; "Live" indicator; each row = avatar, name, channel icon, last message preview, time, unread badge, AI-on/off dot, assigned agent.
  - **Centre**: chat thread (bubbles, images, audio/voice, attachments, reply-to-message quote), composer with emoji, attachments, saved replies, and **AI ON/OFF toggle for this conversation**; 24h-window indicator; "AI is typing…" state; mark who sent each outbound message (AI / staff name / phone echo).
  - **Right**: customer panel — name, phone, address, channel profile link, **tags**, **internal notes** (reuse/extend `MessengerNote`/`MessengerThread` labels & assignment), lead/order status, **AI chat summary** (phase 4), order history, **assign to team member**, click-to-call button (phase 5).
- Notifications (existing `Notification` + email via Resend): customer waiting for reply X minutes, new order, urgent ticket, AI paused/error.

### 4.2 AI Assistant (per Organization, per connected page/number)
- Global **AI switch** per channel account (Off / Always on / **Schedule** — e.g. only outside office hours), shown on the dashboard and inbox header.
- **Knowledge sources**:
  - **Services/Products catalog** (`/support/catalog`): name, price, optional old price, details (free text: packages, delivery time, coverage area, terms), up to 4 images, link, stock note, active toggle ("AI may offer this"). CSV import.
  - **Business profile** filled conversationally (see 4.3): business name, services & charges, payment methods, phone, opening hours, delivery/refund policy, emoji yes/no, language/tone.
  - **FAQ / custom instructions** free-text.
  - **Learn from past chats**: scan stored conversations, extract candidate facts (business info, prices staff quoted), show them as **suggestions the owner approves** — never auto-apply.
  - **Content Training** (later phase): pull Page posts/photos/reels and let the owner link them to catalog items, so when a customer sends a screenshot of a post the AI knows which product it is.
- **Guardrails** (important — Presswayy's AI invented a "no discount" policy in my test):
  - Prices, totals, delivery charges ONLY come from the catalog/settings, never generated. The model must call a tool to get prices; final order totals are computed in code.
  - If info is missing → say the team will confirm, collect phone, create a ticket. Never invent policies, discounts, or availability.
  - Reply in the customer's language/script (Bangla, Banglish, English).
  - **Per-customer AI reply limit** (e.g. 10) then hand off to staff.
  - Unknown image (not matching catalog): configurable action — pause AI + ticket (default), ask customer, or send a custom message.
- **Implementation**: provider-agnostic `lib/ai/` module (`AI_PROVIDER` = `gemini` | `openai`, keys in env), using **function/tool calling** with tools such as `search_catalog`, `get_business_info`, `upsert_lead`, `create_order`, `update_order`, `create_ticket`, `handoff_to_human`, `send_product_images`. The catalog is small, so retrieval can be MySQL FULLTEXT/LIKE + passing relevant items in context (no vector DB needed now).
- **Cost tracking** (no billing): log tokens + estimated cost per AI call in an `AiUsage` table; show per-Organization monthly usage; optional monthly cap setting that pauses AI when reached.

### 4.2a AI Providers — admin settings page (`/settings/ai-providers`, system admin only)
API keys are entered in the admin UI, **not** hard-coded in env (env vars only as optional fallback).
- **Providers to support** (one card each, enable/disable, "Test connection" button that makes a tiny real call and shows latency + success):
  - **Google Gemini** (Gemini API key) — own adapter.
  - **OpenAI** (API key) — own adapter.
  - **Anthropic Claude** (API key) — own adapter.
  - **OpenAI-compatible providers via one generic adapter** (base URL + key + model): **DeepSeek**, **Groq**, **OpenRouter** (gateway to many cheap models), **Mistral**, plus a **"Custom OpenAI-compatible"** entry where I type any base URL.
- **Per provider fields**: API key (write-only: stored **encrypted** with the existing `SOCIAL_TOKEN_ENCRYPTION_KEY` helper, UI shows only `••••last4`, never returned to the browser), optional base URL, default model (text field + "Load models" button that calls the provider's models endpoint when available), price per 1M input/output tokens (editable, used for cost estimates), status (last test result + time).
- **Model routing** (global defaults, overridable per Organization and per connected page/number):
  - `chat_reply` (customer replies) — must support tool calling,
  - `cheap_tasks` (chat summaries, tagging, extracting knowledge suggestions),
  - `vision` (customer photos/screenshots → match catalog),
  - `voice` (later, phase 6).
- **Fallback chain**: if the primary provider errors or times out (e.g. 20s), retry once on the next enabled provider; log which one answered in `AiUsage`.
- Never send API keys to the client, never log them, record key changes in `ActivityLog` (without the value). Do not hard-code model names that might be outdated — let me pick them in the UI.
- Model provider/model used per AI message is visible to admins in the inbox message tooltip (for debugging).

### 4.3 AI Setup / Test Arena (`/support/ai-setup`) — copy Presswayy's UX
- **Left: phone mockup** (iPhone-style frame) with a **sandbox chat** that runs the exact same AI pipeline but never sends anything to Meta: text, image upload, voice note; tappable suggested questions generated from the catalog ("What's the charge for X?"); clear-chat button; AI on/off switch for the real page with a confirm dialog ("This turns on auto-replies to REAL customers").
- **Right: "AI Assistant" trainer chat**: the owner writes in plain language ("delivery charge inside Dhaka 60, outside 120") and the assistant updates the business profile / FAQ, showing a checklist card of what's known vs missing (**Business name · Services & charges · Payment · Phone · Opening hours · Refund policy · Emoji**) with ✏️ edit buttons, asking for missing items one at a time. Attach files (PDF/price list image) to extract info. "Start over" button.
- Warning modal when enabling AI with an empty catalog (Presswayy shows a "now vs after training" example: "Hair spa charge?" → "Sorry, not sure" vs "Hair spa ৳1,500 — 1 hour"). Build our own version of that idea.

### 4.4 Leads & Orders (`/support/leads`)
- AI collects data defined by **Lead Fields** (editable list: key, question text, type text/number, required, validation) — defaults: customer name, phone (BD format validation), address, product/service, quantity. AI never re-asks fields already given.
- Order/lead records: ref number (e.g. `ORD-YYMMDD-xxxx`), customer, phone (click-to-call), channel, items, subtotal/delivery/total (computed in code), status **Pending → Processing → Booked (courier) → Shipped → Delivered → Completed / Cancelled / Refunded**, timeline, link to conversation. Date filters (today, yesterday, 3/7/30 days, custom), status filter, search, CSV export, manual "Add lead".
- **Order confirmation template** with placeholders `{{customer_name}} {{phone}} {{address}} {{items}} {{subtotal}} {{delivery_charge}} {{total}} {{order_ref}}`, sent verbatim (AI never rewrites numbers).
- Post-confirmation change rules: AI may change/cancel within X hours; after that (or once booked/shipped) → ticket for staff.
- Optional later: Steadfast / Pathao courier booking.

### 4.5 Tickets & Team
- Tickets auto-created for: customer asks for a human, complaint, refund, cancellation, payment question, AI can't answer, unknown image. Ticket tab in inbox with urgency, assignee, status.
- Assignment + "share chat to a team member", role-based visibility using existing roles.
- **Chat summary**: after a conversation is quiet 5 min, AI writes a short dated timeline (who did what, phone numbers, callback requests, next action) shown in the inbox right panel + `/support/summaries` with export.
- **AI follow-ups**: re-engage customers who went quiet before ordering (within the 24h window; WhatsApp after 24h only via approved template), configurable delay and max attempts, via `AutomationJob`.
- **Comment automation**: auto-reply to Facebook/Instagram post comments (public reply + optional private reply to inbox), keyword rules + AI, per-post enable. Reuse existing comments code.

### 4.6 Support Dashboard & Analytics (`/support`)
- Cards: AI status (Off/On/Schedule switcher), today's orders, customers, sales; 7-day chat performance (messages in, AI replies, staff replies, automation %); connected channels with status; top customers/products this month; message activity chart by day; busiest hours heatmap (90 days); team performance (replies, avg response time per member); AI usage & cost.

### 4.7 Onboarding checklist & guided tours (Presswayy's UX touches)
- Setup progress card with % bar: **Connect a channel → Add services/products → Fill business info → Test in arena → Turn on AI**, each step expandable with its action button.
- First-visit **page tours** (small step popovers "Step 1/5 … Next / Skip this page / Turn off all guides"), stored per user. Build a tiny in-house tour component (no heavy dependency).
- Optional **English / বাংলা UI toggle** (later phase; keep strings centralised so it's easy).

## 5. UI/UX direction

Match Presswayy's **layout and interaction patterns** (3-panel inbox, phone-mockup sandbox, checklist cards, soft rounded cards, orange accent, clean whitespace, icon-only collapsible sidebar with grouped sections: Inbox · Leads · Catalog · AI Setup · Calls · Insights · Settings), but in **our own design and brand** — do not copy their code, assets, logo or exact styling. Keep it consistent with the existing Social Hub shell/sidebar. Mobile-responsive (inbox collapses to list → thread → details). Dark mode if the app already supports it.

## 6. Settings (`/support/settings`, tabs)

AI behaviour (reply limit, merge wait 10–40s, product photo policy: always / only when asked / never-send-link-instead, unknown-image action, order change windows, max products per reply, always mention delivery charge, price/product display template) · Business profile · Lead fields · Follow-ups · Comments · Notifications · Voice & calls · Data copy (copy catalog/training from one page to another within an Organization).

## 7. Suggested data model (adjust after reading the schema; additive only)

`SupportConversation` (org, socialAccount, channel FB/IG/WA, externalThreadId, contact fields, aiEnabled, aiPausedReason, aiReplyCount, lastInboundAt, lastOutboundAt, windowExpiresAt, assignedToId, tags, unreadCount, status) · `SupportMessage` (conversation, externalId unique, direction IN/OUT/ECHO, senderType CUSTOMER/AI/STAFF/PHONE, senderUserId, type, body, attachments Json, replyToId, status, timestamp) · `CatalogItem` · `BusinessProfile` (per socialAccount or org) · `KnowledgeSuggestion` · `AiSettings` · `LeadField` · `Lead`/`Order` + `OrderItem` + `OrderEvent` · `Ticket` · `ChatSummary` · `AiUsage` · `CallLog` (phase 5) · `UserTourState`. Reuse `MessengerThread`/`MessengerNote` where sensible or migrate their data forward — propose in the spec.

## 8. Phases (each = one branch/PR, stop after each)

1. **Foundation & unified inbox**: tables, webhook persistence for Messenger/IG/WhatsApp (incl. echoes), import sync, 3-panel inbox UI with tabs, filters, search, notes, tags, assignment, staff replies, 24h-window logic, polling.
2. **AI auto-reply**: AI Providers admin page (§4.2a) first, then `lib/ai`, catalog, business profile, AI settings, merge-wait + `after()` + cron sweep, guardrails, human-takeover pause, per-conversation toggle, usage logging.
3. **AI Setup / Test Arena**: phone-mockup sandbox, trainer chat with knowledge checklist, learn-from-past-chats suggestions, empty-catalog warning, onboarding checklist + tours.
4. **Leads, orders & tickets**: lead fields, order flow + confirmation template, statuses, filters/export, tickets, chat summaries, notifications.
5. **Follow-ups, comment automation, support dashboard & analytics, team performance.**
6. **Browser calling**: (a) **Dialer** — a business SIP number from a Bangladeshi IPTSP (09609-type line) or another SIP provider that supports **SIP over WebSocket (WSS)**; in-browser softphone with **JsSIP** (ask before adding), click-to-call from inbox/leads, call logs + recordings (from the provider), `CallLog` table. (b) **AI voice agent** — runs as a **separate small service** (not on Hostinger), e.g. LiveKit Agents (or similar) bridging the SIP trunk to a realtime voice model (OpenAI Realtime / Gemini Live), using the same catalog/business profile through an authenticated internal API exposed by this app; inbound call answering + outbound callback to leads; transcripts + summary saved to the conversation. For phase 6, first write a short design doc with provider options, costs in BDT and what I need to buy/sign up for, then wait for my go-ahead.

## 9. Definition of done (every phase)

- Lint + build pass; Prisma migration is additive and tested locally against MySQL.
- New env vars documented in `docs/DEPLOYMENT.md`.
- Permission checks on every new page and API route (restricted user gets 403).
- A manual test checklist for me, including testing with a Page-role test account (because `pages_messaging` is pending) and a WhatsApp coexistence number (echo → AI pauses).
- Short summary of changed files with line ranges.

Start now with step 1 of §1 (read the files), then produce the spec + CLAUDE.md section and wait for my approval.
