# Support Suite — Phase 0 spec

Status: **approved 2026-12-18; Phase 1 built on `feat/support-phase-1-inbox`** (see §12 for what differs from this plan). Source brief: `docs/support-suite-prompt.md`.
Branch: `feat/support-phase-0-spec`. Written 2026-12-18 against `main` @ `0deddbf`.

This document is the plan for adding an AI customer-support suite (unified inbox, AI auto-reply,
test arena, leads/orders, tickets, analytics, later calling) to Social Media Hub, for our own
Organizations only. It covers: what exists today, the data model, routes, file plan, phases,
risks and open questions.

---

## 1. What exists today (findings from the read-through)

| Area | Current state | Consequence for the suite |
|---|---|---|
| Framework | Next.js **16.3.6**, App Router, React 19.2, Tailwind 4, `next build --webpack`, `experimental.cpus: 1` (Hostinger thread limit). `cacheComponents` is **not** enabled, so `export const dynamic = "force-dynamic"` still applies. Middleware is now `proxy.ts` (Node runtime by default). | Keep the same patterns. `after()` from `next/server` is fully supported on a self-hosted Node server and runs pending callbacks on graceful shutdown (SIGTERM drain), but not on a crash/kill, hence the cron sweep. |
| Auth | NextAuth v5 (JWT, credentials). Session carries **one** `organizationId` (the user's *first* membership). System admins: `User.isSystemAdmin`. | Inbox is scoped to the session's organization. Switching between Organizations is not supported today (see open question Q4). |
| Public routes | `auth.config.ts` `publicPages` list; `/api/webhooks/meta` and `/api/automation/run` are already public. | New internal/public endpoints (e.g. phase 6 voice API) must be added there explicitly. |
| Permissions | `lib/permissions.ts` → `hasOrgPermission(userId, orgId, key)`; keys are rows in `Permission`, granted via `RolePermission`. Keys are added to prod with **`INSERT IGNORE` in a migration** (see `20261216090000_whatsapp_messages`) *and* listed in `prisma/seed.ts`. Sidebar uses `permissionByRoute` in `components/layout/Sidebar.tsx`. | Same mechanism for `support.*` keys. |
| Tokens | `lib/meta-connection.ts` `encryptToken`/`decryptToken` (AES-256-GCM, `SOCIAL_TOKEN_ENCRYPTION_KEY`). | Reused to encrypt AI provider API keys. |
| Webhook | `app/api/webhooks/meta/route.ts`: verifies `x-hub-signature-256`, handles **only** `object === "whatsapp_business_account"` (`messages`, `statuses`, `smb_message_echoes`, `history`). Processes synchronously, always returns 200 for a signed event. | Extend with `object === "page"` (Messenger) and `object === "instagram"` branches; add dual-write to new tables; schedule AI with `after()`. |
| WhatsApp | `WhatsAppMessage` table (INBOUND/OUTBOUND/ECHO, `readAt` for unread). `lib/whatsapp.ts` has `sendText`, template **list/create** only. `/api/whatsapp/send` enforces 24h window. `/whatsapp/inbox` polls every 3s. Sidebar badge polls `/api/whatsapp/unread` every 4s with chime + desktop notification. | **Template *sending* does not exist yet** (the brief assumes it does). It must be built (small: `type: "template"` message). Media is not stored (only text/caption). |
| Messenger | **Not stored.** `/facebook/messages` reads `/{page}/conversations` live from Graph. `MessengerThread` (assignment, leadStatus, state, labels Json) + `MessengerNote` hold team metadata keyed by Graph `conversationId`. Reply route `/api/facebook/messages/reply` with good Meta error classification (`META_APP_REVIEW_REQUIRED`, `META_MESSAGING_WINDOW`). **Pages are never subscribed to the app's webhook** (no `/{page-id}/subscribed_apps` call anywhere). | Phase 1 must subscribe each Page (`messages`, `message_echoes`, `messaging_postbacks`, later `feed`) and you must add the Page/Instagram webhook fields in the Meta app dashboard. |
| Instagram | No `INSTAGRAM` `SocialAccount` rows. IG business accounts are resolved at runtime from a Page (`instagram_business_account`). No IG DM code. | IG conversations will hang off the Facebook Page `SocialAccount` with `channel = INSTAGRAM` (see §3.1). Needs `instagram_manage_messages` (Q3). |
| Worker | `/api/automation/run`: per-minute, claims up to 10 `PENDING` due jobs, any error → `NEEDS_REVIEW` (no blind retry), stale `RUNNING` → `NEEDS_REVIEW`. Kinds: `AUTO_ASSIGN_THREAD`, `INSTAGRAM_PHOTO`, `NOTIFY`. | AI jobs need different semantics (provider failure before anything is sent is safe to retry). Add a dedicated support sweep in the same route (targeted edit) rather than changing existing kinds' behaviour. |
| Notifications | `Notification` + `notifyWorkspaceUser` (in-app + Resend email per `OrganizationSetting`). | Reused for "customer waiting", "new order", "urgent ticket", "AI paused/error". |
| UI | `AppShell` (fixed 260px navy sidebar, header with Facebook Page picker, notifications). `components/ui`: `PageHeader`, `Panel`, `StatusBadge`, `DemoAvatar`. Charts are hand-rolled SVG (`components/analytics/AnalyticsDashboard.tsx`). `sonner`, `lucide-react`. **No dark mode** (no `dark:` classes). | Support pages live inside `AppShell`; reuse SVG chart approach (no chart dependency). Dark mode out of scope (app has none). |
| CI | GitHub Actions builds against a MySQL 8 service and tests migrations; Hostinger deploys `main` and runs migrations at build only with `DEPLOY_ENV=production`. | Every migration must apply cleanly on MySQL 8 from an empty DB *and* on top of prod. |

---

## 2. Architecture overview

```
Meta webhook ──► /api/webhooks/meta (verify sig)
                   │  1. ingest → SupportConversation/SupportMessage (+ WhatsAppMessage dual-write)
                   │  2. echo from human? → pause AI on conversation
                   │  3. inbound & AI eligible? → upsert AutomationJob(ai_reply, dedupeKey=conv)
                   │       scheduledAt = now + mergeWait;  after(() => runAiReplyWhenDue(conv))
                   └► 200 OK immediately after step 3

after() callback ─┐                       ┌─ per-minute cron /api/automation/run
                  ▼                       ▼    (sweeps due ai_reply jobs missed by a restart)
            lib/support/ai-reply.ts: claim conversation lock → still latest inbound? → window open?
                  → lib/ai pipeline (tools: catalog, business info, lead/order, ticket, handoff)
                  → guardrail checks → lib/support/send.ts (channel adapter) → SupportMessage(AI)
                  → AiUsage row → release lock

Browser ─► /support/inbox (client) ─► usePolling hook ─► /api/support/conversations?since=…
                                                       ─► /api/support/conversations/[id]/messages?since=…
```

Core modules:
- `lib/support/` — channel-agnostic domain logic (ingest, send, window, AI eligibility, locks).
- `lib/support/channels/{whatsapp,messenger,instagram}.ts` — one adapter per channel with the same interface: `send(conv, payload)`, `fetchMedia(msg)`, `importRecent(account)`.
- `lib/ai/` — provider-agnostic AI layer (adapters, routing, fallback, tools, usage).

---

## 3. Data model (additive only)

All new tables; existing tables only gain **nullable or defaulted** columns. Money is `Decimal(12,2)` in BDT. No `Json` column has a DB default (MySQL restriction). All tables carry `organizationId` with `onDelete: Cascade` like the rest of the schema.

### 3.1 Decisions on existing tables

1. **`WhatsAppMessage` → dual-write (recommended).** Phase 1 keeps every existing WhatsApp code path untouched and *additionally* writes to `SupportMessage` from the webhook and from send routes. A one-off, idempotent backfill copies existing `WhatsAppMessage` rows into the new tables (keyed by `externalId = waMessageId`). The new inbox reads only the new tables; `/whatsapp/inbox` keeps working on the old table. Once you're happy with `/support/inbox` (end of Phase 5), the old inbox pages redirect to `/support/inbox`; the old table is kept (never dropped) and dual-write can then be removed in a later cleanup. *Why not migrate reads straight away:* zero risk to the WhatsApp inbox your staff already use while Phase 1 beds in.
2. **`MessengerThread` / `MessengerNote` → copy forward.** Their FK structure is tied to Graph conversation ids, so notes can't be reused directly. During the Messenger import, assignment, labels (→ tags), leadStatus and notes are copied into the new tables (matched by `externalThreadId = conversationId`). Old tables and `/facebook/messages` stay live and untouched until the same Phase 5 switch-over.
3. **Instagram** conversations attach to the Facebook Page `SocialAccount` (which owns the token) with `channel = INSTAGRAM` and the IG business id stored on the conversation. No new `SocialAccount` rows needed.
4. **`AutomationJob`** gains one nullable column: `dedupeKey String? @unique`. Used as `ai_reply:<conversationId>`, `ai_summary:<conversationId>`, `followup:<conversationId>:<n>` so a conversation can never have two pending AI jobs. Completed jobs get their key cleared (set to `NULL`) so a new one can be created.

### 3.2 New enums

```prisma
enum SupportChannel      { FACEBOOK INSTAGRAM WHATSAPP WEBSITE CALL }
enum SupportDirection    { IN OUT ECHO }            // ECHO = sent outside this app (phone app / Business Suite)
enum SupportSenderType   { CUSTOMER AI STAFF PHONE SYSTEM }
enum SupportConvStatus   { OPEN RESOLVED }
enum AiMode              { OFF ON SCHEDULE }
enum OrderStatus         { LEAD PENDING PROCESSING BOOKED SHIPPED DELIVERED COMPLETED CANCELLED REFUNDED }
enum TicketStatus        { OPEN IN_PROGRESS RESOLVED CLOSED }
enum TicketUrgency       { LOW NORMAL HIGH URGENT }
enum SuggestionStatus    { PENDING APPROVED REJECTED }
```

### 3.3 Phase 1 tables (inbox)

```prisma
model SupportConversation {
  id               String   @id @default(cuid())
  organizationId   String
  socialAccountId  String                     // FB Page row for FACEBOOK + INSTAGRAM, WA number row for WHATSAPP
  channel          SupportChannel
  externalThreadId String                     // WA: contact wa_id · FB: PSID · IG: IGSID
  graphConversationId String?                 // Messenger/IG Graph conversation id (for import + legacy match)
  igAccountId      String?
  contactName      String?
  contactPhone     String?
  contactAddress   String?   @db.Text
  contactAvatarUrl String?   @db.Text
  contactProfileUrl String?  @db.Text
  status           SupportConvStatus @default(OPEN)
  assignedToId     String?
  unreadCount      Int       @default(0)
  lastMessageAt    DateTime?
  lastMessagePreview String? @db.VarChar(255)
  lastInboundAt    DateTime?                  // drives the 24h window
  lastOutboundAt   DateTime?
  windowExpiresAt  DateTime?                  // lastInboundAt + 24h, denormalised for list filters
  aiEnabled        Boolean   @default(true)   // per-conversation switch (global mode still applies)
  aiPausedReason   String?                    // HUMAN_TAKEOVER | REPLY_LIMIT | UNKNOWN_IMAGE | HANDOFF | COST_CAP | ERROR | MANUAL
  aiPausedAt       DateTime?
  aiResumeAt       DateTime?                  // null = stay paused until re-enabled
  aiReplyCount     Int       @default(0)
  aiLockUntil      DateTime?                  // processing lock (see §5.2)
  aiTyping         Boolean   @default(false)  // "AI is typing…" indicator
  createdAt        DateTime  @default(now())
  updatedAt        DateTime  @updatedAt
  // relations: organization, socialAccount, assignedTo (User), messages, notes, tags …
  @@unique([socialAccountId, channel, externalThreadId], map: "SupportConversation_account_thread_key")
  @@index([organizationId, lastMessageAt])
  @@index([organizationId, assignedToId, status])
  @@index([organizationId, unreadCount])
}

model SupportMessage {
  id             String   @id @default(cuid())
  organizationId String
  conversationId String
  externalId     String?  @unique                // wamid / Messenger mid; null for sandbox/system
  direction      SupportDirection
  senderType     SupportSenderType
  senderUserId   String?                         // staff member for STAFF
  type           String                          // text | image | audio | video | file | sticker | template | location | unsupported
  body           String?  @db.Text
  attachments    Json?                           // [{kind, mediaId?, url?, mime?, name?, size?}]
  replyToId      String?                         // SupportMessage.id of quoted message
  replyToExternalId String?                      // raw id from Meta, resolved lazily
  status         String?                         // sent | delivered | read | failed
  error          String?  @db.Text
  aiProvider     String?                         // admin tooltip: which provider/model answered
  aiModel        String?
  timestamp      DateTime
  createdAt      DateTime @default(now())
  @@index([conversationId, timestamp])
  @@index([organizationId, direction, timestamp])
}

model SupportNote        { id, organizationId, conversationId, authorId, text @db.Text, createdAt }
model SupportTag         { id, organizationId, name, color; @@unique([organizationId, name]) }
model SupportConversationTag { conversationId, tagId; @@id([conversationId, tagId]) }
model SavedReply         { id, organizationId, title, body @db.Text, shortcut?, createdById, timestamps }
model SupportReadState   { userId, conversationId, lastReadAt; @@id([userId, conversationId]) }  // optional per-agent read marker
```

Tags use a join table (not Json) so the list can filter by tag in SQL.

Also in Phase 1 (decisions D5, D7):
```prisma
model AppSetting { key String @id; value Json; updatedById String?; updatedAt DateTime @updatedAt }  // system-wide UI/UX: accent, sidebarDefault, defaultLocale
// OrganizationSetting gains: inboxVisibility String @default("ASSIGNED")   // ASSIGNED | ALL
```

### 3.4 Phase 2 tables (AI)

```prisma
model AiProvider {                 // system-wide, system admin only
  id               String  @id @default(cuid())
  kind             String          // gemini | openai | anthropic | openai_compatible
  label            String          // "DeepSeek", "Groq", "OpenRouter", "Mistral", "Custom …"
  baseUrl          String?
  apiKeyCiphertext String? @db.Text  // encryptToken(); never returned to the browser
  apiKeyLast4      String?
  defaultModel     String?
  inputPricePer1M  Decimal? @db.Decimal(10,4)   // USD
  outputPricePer1M Decimal? @db.Decimal(10,4)
  enabled          Boolean @default(false)
  priority         Int     @default(100)         // fallback order
  lastTestOk       Boolean?
  lastTestAt       DateTime?
  lastTestLatencyMs Int?
  lastTestError    String? @db.Text
  timestamps
}

model AiRoute {                    // task → provider/model, global or overridden
  id, task String                  // chat_reply | cheap_tasks | vision | voice
  organizationId String?           // null = global default
  socialAccountId String?          // null = org-level
  providerId, model String
  @@index([task, organizationId, socialAccountId])
}

model AiSettings {                 // per org (socialAccountId null) or per page/number
  id, organizationId, socialAccountId String?
  mode AiMode @default(OFF)
  schedule Json?                   // [{day, from, to}] in org timezone
  mergeWaitSeconds Int @default(10)        // clamp 10–40
  replyLimitPerCustomer Int @default(10)
  humanTakeoverResumeHours Int?            // null = stay paused
  photoPolicy String @default("WHEN_ASKED")      // ALWAYS | WHEN_ASKED | NEVER_LINK
  unknownImageAction String @default("PAUSE_TICKET") // PAUSE_TICKET | ASK | CUSTOM
  unknownImageMessage String? @db.Text
  maxProductsPerReply Int @default(3)
  alwaysMentionDelivery Boolean @default(true)
  productTemplate String? @db.Text
  orderChangeWindowHours Int @default(2)
  monthlyCostCapUsd Decimal? @db.Decimal(10,2)
  timestamps
}

model BusinessProfile {            // per org or per page/number
  id, organizationId, socialAccountId String?
  businessName, phone, paymentMethods @db.Text, openingHours @db.Text,
  deliveryPolicy @db.Text, refundPolicy @db.Text, servicesSummary @db.Text,
  deliveryChargeInside Decimal?, deliveryChargeOutside Decimal?, deliveryZonesNote @db.Text,
  useEmoji Boolean @default(false), language String?, tone String?,
  faq @db.Text, customInstructions @db.Text,
  timestamps
}

model CatalogItem {
  id, organizationId, socialAccountId String?   // null = all pages in the org
  name, price Decimal(12,2), oldPrice Decimal?, details @db.Text,
  images Json?  // up to 4 URLs
  link, stockNote, active Boolean @default(true), sortOrder Int @default(0)
  timestamps
  @@index([organizationId, active])
}

model AiUsage {
  id, organizationId, conversationId String?, task, providerId String?, providerLabel, model,
  inputTokens Int, outputTokens Int, estimatedCostUsd Decimal(10,6), latencyMs Int,
  ok Boolean, fallbackUsed Boolean @default(false), error String? @db.Text, sandbox Boolean @default(false),
  createdAt
  @@index([organizationId, createdAt])
}
```

Uniqueness of "one settings row per org/page" is enforced in code (MySQL unique indexes allow many NULLs).

### 3.5 Phase 3–5 tables

```prisma
model KnowledgeSuggestion { id, organizationId, socialAccountId?, field, value @db.Text, source (PAST_CHATS|TRAINER|FILE),
                            sourceConversationId?, status SuggestionStatus, reviewedById?, timestamps }
model TrainerMessage      { id, organizationId, socialAccountId?, role (owner|assistant), body @db.Text, createdAt }
model UserTourState       { userId, tourKey, completedAt?, dismissedAll Boolean; @@id([userId, tourKey]) }

model LeadField  { id, organizationId, key, question @db.Text, type (text|number|phone), required, validation?, sortOrder; @@unique([organizationId, key]) }
model SupportOrder {
  id, organizationId, conversationId?, socialAccountId?, channel
  ref String @unique                     // ORD-YYMMDD-xxxx
  status OrderStatus @default(LEAD)      // LEAD = data still being collected
  customerName, phone, address @db.Text, fields Json?   // answers to LeadFields
  subtotal Decimal, deliveryCharge Decimal, total Decimal  // computed in code only
  confirmedAt?, createdById?, timestamps
  @@index([organizationId, status, createdAt])
}
model SupportOrderItem  { id, orderId, catalogItemId?, name, unitPrice Decimal, quantity Int, lineTotal Decimal }
model SupportOrderEvent { id, orderId, actorType (AI|STAFF|SYSTEM), actorUserId?, action, details Json?, createdAt }
model OrderTemplate     { organizationId @id, body @db.Text }   // confirmation template with {{placeholders}}

model Ticket { id, organizationId, conversationId?, orderId?, reason (HUMAN_REQUEST|COMPLAINT|REFUND|CANCELLATION|PAYMENT|AI_UNANSWERED|UNKNOWN_IMAGE|ORDER_CHANGE|OTHER),
               urgency TicketUrgency, status TicketStatus, title, details @db.Text, assignedToId?, createdBy (AI|STAFF), timestamps }
model ChatSummary { id, organizationId, conversationId, body @db.Text, coversUntil DateTime, providerLabel?, createdAt }

model FollowUpRule  { id, organizationId, socialAccountId?, delayMinutes, maxAttempts, message?, waTemplateName?, enabled }
model CommentRule   { id, organizationId, socialAccountId, postId?, keywords Json?, publicReply @db.Text?, privateReply @db.Text?, useAi Boolean, enabled }
model CommentReplyLog { id, organizationId, commentId @unique, ruleId?, publicReplyId?, privateReplyId?, createdAt }
```

### 3.6 Phase 6

```prisma
model CallLog { id, organizationId, conversationId?, orderId?, direction (IN|OUT), from, to, agentUserId?, aiAgent Boolean,
                status, startedAt, durationSec?, recordingUrl? @db.Text, transcript @db.Text?, summary @db.Text?, providerCallId? @unique }
```

---

## 4. Permissions

New keys, inserted with `INSERT IGNORE` in the Phase 1 migration (all keys at once so roles can be configured early) and added to `prisma/seed.ts`:

| Key | Grants | Default roles |
|---|---|---|
| `support.inbox.view` | `/support`, `/support/inbox` read, summaries | super_admin, admin, manager, customer_care, viewer |
| `support.inbox.reply` | reply, notes, tags, assign, per-conversation AI toggle | super_admin, admin, manager, customer_care |
| `support.ai.configure` | AI settings, catalog, business profile, arena, trainer, knowledge suggestions, global AI switch | super_admin, admin, manager |
| `support.leads.manage` | leads/orders, tickets, export | super_admin, admin, manager, customer_care |
| `support.calls.use` | dialer, click-to-call (phase 6) | super_admin, admin, manager, customer_care |

`/settings/ai-providers` and `/api/admin/ai-*` are **system admin only** (`isSystemAdmin`), not a permission key, because keys are system-wide. Every page shows the existing "Your workspace role does not include …" panel; every API returns 403.

---

## 5. Key flows

### 5.1 Ingest (webhook)
- One `ingestMessage(accountId, channel, threadId, msg, direction, senderType)` in `lib/support/ingest.ts`: upsert conversation, upsert message by `externalId` (Meta retries are idempotent), update denormalised fields (`lastInboundAt`, `windowExpiresAt`, `unreadCount++` for IN, preview).
- **WhatsApp**: existing handler + `ingestMessage` call. `smb_message_echoes` → `ECHO/PHONE` → **pause AI** (`HUMAN_TAKEOVER`). `history` → imported as read, never triggers AI.
- **Messenger** (`object: "page"`, `entry[].messaging[]`): `message` → IN; `message.is_echo` →
  - if `app_id` equals our `META_APP_ID` → it's our own API send (AI/staff): match by `mid` and ignore;
  - otherwise → human replied from Facebook / Business Suite → `ECHO/PHONE` + pause AI. A configurable list of ignored app ids covers Meta's own automated replies (greeting / instant reply) so they don't pause AI.
  - `read`/`delivery` → update status.
- **Instagram** (`object: "instagram"`, same `messaging[]` shape): same rules, `channel = INSTAGRAM`.
- **Import sync**: `POST /api/support/import` (per account) pulls the last N Graph conversations for a Page (Messenger + IG) and stores them as read history; WhatsApp backfill copies `WhatsAppMessage`. Both idempotent; never trigger AI.
- **Page subscription**: Phase 1 adds a "Enable live inbox" action that calls `POST /{page-id}/subscribed_apps?subscribed_fields=messages,message_echoes,messaging_postbacks,message_reads,message_deliveries` (and `feed` in Phase 5). Done on connect/refresh too.

### 5.2 AI reply (merge wait, idempotency)
1. Inbound IN message on an AI-eligible conversation (mode ON or in schedule, conversation `aiEnabled`, not paused, under reply limit, under cost cap, window open):
   upsert `AutomationJob { kind: "ai_reply", dedupeKey: "ai_reply:<convId>", scheduledAt: now + mergeWait, status: PENDING }`. A newer message just pushes `scheduledAt` forward (this is the "restart the wait").
2. `after(async () => { await sleep(mergeWait*1000 + 500); await runAiReplyIfDue(convId) })`.
3. `runAiReplyIfDue`: load job; if `scheduledAt > now` → return (a newer message rescheduled it; its own `after()` will handle it). Claim with conditional update: `UPDATE SupportConversation SET aiLockUntil = now+90s WHERE id = ? AND (aiLockUntil IS NULL OR aiLockUntil < now)`; then claim the job `PENDING → RUNNING`. Lose either race → return.
4. Collect all IN messages since the last OUT/ECHO, run the pipeline, re-check eligibility right before sending (a human may have replied while the model was thinking), send, store `SupportMessage(OUT, AI)` with provider/model, `aiReplyCount++`, job `COMPLETED` + clear `dedupeKey`, release lock.
5. Failure semantics: provider/model failure (nothing sent) → job back to `PENDING` with backoff, max 3, then conversation `aiPausedReason = ERROR` + notification. Meta send failure with an ambiguous result → `NEEDS_REVIEW` (same philosophy as existing worker; never double-reply).
6. Cron sweep: a targeted addition to `/api/automation/run` dispatches due `ai_reply`, `ai_summary`, `followup` jobs to `lib/support/jobs.ts` *before* the existing loop, with its own small batch, so restarts are covered within ~1 minute. Existing job kinds keep their current behaviour.

### 5.3 Guardrails (enforced in code, not only in the prompt)
- Prices, delivery charges and totals come only from `get_price` (see §21) / `get_business_info` tool results; `create_order`/`update_order` compute totals server-side from `CatalogItem` + `BusinessProfile`; the confirmation message is rendered from `OrderTemplate` and sent verbatim.
- Post-generation check: any currency amount (`৳`, `tk`, `taka`, digits near "price/charge/delivery", Bangla digits too) in the AI's text that does not match a value present in this turn's tool results → reply is replaced with a safe "our team will confirm the price" message + ticket. Logged for review.
- Missing info → "team will confirm", collect phone (`upsert_lead`), `create_ticket(AI_UNANSWERED)`.
- System prompt forbids inventing policies/discounts/availability; reply in the customer's language/script (Bangla, Banglish, English) detected per turn.
- Reply limit per customer → `handoff_to_human` + pause (`REPLY_LIMIT`).
- Unknown image → configurable (`PAUSE_TICKET` default / `ASK` / `CUSTOM`).
- Tools are scoped to the conversation's org + account; no tool can read other customers' data. Customer text is always passed as user content, never as instructions.

### 5.4 Messaging windows
`lib/support/window.ts`: `canSendFreeForm(conv) = now < lastInboundAt + 24h` for all three channels. UI shows remaining time; composer disabled after expiry. WhatsApp outside window → "Send template" picker (needs the new template-send function). Messenger/IG outside window → "Window closed" (no tags/OTN in scope). AI never sends outside the window; follow-ups respect the same rule.

### 5.5 Live inbox
`components/support/usePolling.ts`: `usePolling(fn, intervalMs, {pauseWhenHidden: true})`. List polls every 12s with `?since=<lastSync>` returning only changed conversations; open thread polls every 4s with `?after=<lastMessageId>`. A single place to swap for SSE later. Unread badge in the sidebar reuses the WhatsApp badge pattern but reads `/api/support/unread`.

### 5.6 Media
Meta media URLs expire (WhatsApp media ids ~30 days, Messenger CDN URLs hours). Phase 1 stores the media id/url in `attachments` and serves them through an auth-checked proxy `/api/support/media/[messageId]/[index]` that fetches with the page/number token on demand. Per D6 nothing is stored on disk; expired media shows a "no longer available" placeholder. Outbound: images and files in Phase 1 (WA `/media` upload; Messenger attachment upload API); voice-note recording later.

---

## 6. Routes

### Pages
| Route | Phase | Permission |
|---|---|---|
| `/support` (dashboard) | 1 (skeleton), 5 (full) | `support.inbox.view` |
| `/support/inbox` | 1 | `support.inbox.view` |
| `/support/catalog` | 2 | `support.ai.configure` |
| `/support/settings` (tabs) | 2 (AI behaviour, business profile), 4–6 (more tabs) | `support.ai.configure` |
| `/settings/ai-providers` | 2 | system admin |
| `/settings/appearance` | 1 | system admin |
| `/support/ai-setup` | 3 | `support.ai.configure` |
| `/support/leads` | 4 | `support.leads.manage` |
| `/support/summaries` | 4 | `support.inbox.view` |
| `/support/calls` | 6 | `support.calls.use` |

### API (all under `app/api/`)
- **Phase 1**: `support/conversations` (GET list/delta), `support/conversations/[id]` (GET, PATCH status/assign/tags/aiEnabled/contact fields), `support/conversations/[id]/messages` (GET after, POST send), `support/conversations/[id]/notes`, `support/conversations/[id]/read`, `support/tags`, `support/saved-replies`, `support/import`, `support/media/[messageId]/[index]`, `support/unread`, `support/accounts/[id]/subscribe` (page webhook subscription). `whatsapp/send-template` (new, reused by inbox and follow-ups).
- **Phase 2**: `admin/ai-providers` (+ `[id]`, `[id]/test`, `[id]/models`), `admin/ai-routes`, `support/ai-settings`, `support/business-profile`, `support/catalog` (+ `[id]`, `import` CSV), `support/usage`, `support/ai-mode` (global switch).
- **Phase 3**: `support/arena/chat` (sandbox — same pipeline, `dryRun`), `support/trainer`, `support/knowledge-suggestions` (+ `scan`), `support/tours`, `support/onboarding`.
- **Phase 4**: `support/lead-fields`, `support/orders` (+ `[id]`, `[id]/events`, `export`), `support/order-template`, `support/tickets` (+ `[id]`), `support/summaries` (+ `export`).
- **Phase 5**: `support/followups`, `support/comment-rules`, `support/analytics`.
- **Phase 6**: `internal/voice/*` (bearer `VOICE_AGENT_SECRET`, public in `auth.config.ts`), `support/calls`.

---

## 7. File plan

New (complete files):
```
lib/support/            ingest.ts, send.ts, window.ts, eligibility.ts, lock.ts, jobs.ts, permissions.ts (key constants),
                        import.ts, notify.ts, channels/{whatsapp,messenger,instagram}.ts
lib/ai/                 index.ts (generate()), router.ts (task routing + fallback + timeout), keys.ts (encrypt/mask),
                        usage.ts, prompt.ts, tools.ts, guardrails.ts, language.ts,
                        providers/{gemini,openai,anthropic,openai-compatible}.ts, types.ts
app/support/            page.tsx, inbox/page.tsx, catalog/page.tsx, settings/page.tsx, ai-setup/page.tsx,
                        leads/page.tsx, summaries/page.tsx, layout-level SupportNav component
app/settings/ai-providers/page.tsx
app/api/support/**, app/api/admin/ai-*/**, app/api/whatsapp/send-template/route.ts
components/support/     inbox/{ConversationList,ConversationRow,ThreadView,MessageBubble,Composer,CustomerPanel,
                        ChannelChips,AccountSwitcher,WindowIndicator,AiToggle}.tsx, usePolling.ts, SupportNav.tsx,
                        SupportUnreadBadge.tsx, arena/{PhoneFrame,SandboxChat,TrainerChat,KnowledgeChecklist}.tsx,
                        Tour.tsx, OnboardingCard.tsx, charts/*.tsx (SVG, same approach as AnalyticsDashboard)
lib/support/strings.ts  centralised UI strings (for later বাংলা toggle)
prisma/migrations/<ts>_support_phaseN_<name>/migration.sql (one per phase)
```

Targeted edits to existing files (line numbers reported in each phase's summary):
- `prisma/schema.prisma` — new models/enums; relation fields on `Organization`, `User`, `SocialAccount`; `AutomationJob.dedupeKey`.
- `prisma/seed.ts` — new permission keys + role grants.
- `app/api/webhooks/meta/route.ts` — `page`/`instagram` branches, `ingestMessage` dual-write call in `saveMessage`, `after()` scheduling.
- `app/api/whatsapp/send/route.ts` — dual-write outbound to `SupportMessage`.
- `app/api/facebook/messages/reply/route.ts` — dual-write outbound.
- `app/api/automation/run/route.ts` — call support sweep before the existing loop.
- `app/api/meta/callback/route.ts` / `app/api/facebook/refresh/route.ts` — subscribe Page to webhook fields.
- `lib/whatsapp.ts` — add `sendTemplate`, `sendMedia`, `uploadMedia`, `getMediaUrl`.
- `components/layout/Sidebar.tsx` — "Support" group + `permissionByRoute` entries + unread badge.
- `components/layout/Header.tsx` — add support routes to `extraRoutes` search.
- `auth.config.ts` — public route only for phase 6 internal API.
- `docs/DEPLOYMENT.md` — new env vars, Meta dashboard steps, cron notes.
- `app/privacy-policy/page.tsx`, `app/data-deletion/page.tsx` — mention stored conversations and AI processing (Meta review expects this).

### New env vars (documented in `docs/DEPLOYMENT.md` when introduced)
- Phase 1: optional `SUPPORT_IGNORED_ECHO_APP_IDS`. `META_WEBHOOK_VERIFY_TOKEN` already exists.
- Phase 2: optional fallbacks `GEMINI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY` (UI-stored keys take precedence), `AI_PROVIDER` (fallback default).
- Phase 6: `VOICE_AGENT_SECRET`, SIP provider credentials.

### Dependencies
None planned for Phases 1–5 (fetch-based adapters, hand-rolled CSV parser, SVG charts, small built-in emoji list, in-house tour component). PDFs/images for the trainer are sent to providers that accept them natively. Phase 6 would need **JsSIP** — will ask first.

---

## 8. Phases

Each phase = one branch `feat/support-phase-N-<name>`, one additive migration, `npm run lint` + `npm run build` green, manual test checklist, stop for approval.

1. **`feat/support-phase-1-inbox`** — all enums/Phase-1 tables + all `support.*` permissions, `AutomationJob.dedupeKey`; webhook ingest for WA (dual-write), Messenger, IG incl. echoes; Page webhook subscription; WA backfill + Messenger/IG import; legacy MessengerThread/Note copy; 3-panel inbox (tabs Messages / Unreplied / Comments-placeholder; Orders & Tickets tabs appear in Phase 4), channel chips, account switcher, search, notes, tags, assignment, saved replies, staff replies (text + image/file), WA template send when window closed (D8), on-demand media proxy (D6), assigned-only visibility setting (D7), `/settings/appearance` + collapsible icon sidebar + EN/বাংলা toggle scaffold (D5, §11), 24h window, polling, unread badge, `/support` skeleton, sidebar group. The per-conversation AI toggle is stored but inert until Phase 2.
2. **`feat/support-phase-2-ai`** — `/settings/ai-providers` first (cards, encrypted keys, test, load models, prices, routing, fallback), then `lib/ai`, catalog (+CSV), business profile, AI settings, merge-wait + `after()` + cron sweep, guardrails, human-takeover pause/resume, reply limit, global mode (Off/On/Schedule), usage logging + cost cap, admin provider tooltip.
3. **`feat/support-phase-3-arena`** — phone-mockup sandbox, trainer chat + knowledge checklist + file extraction, learn-from-past-chats suggestions (approve/reject), empty-catalog warning, onboarding checklist, page tours.
4. **`feat/support-phase-4-orders`** — lead fields, order flow + confirmation template, statuses/timeline, filters/CSV export, manual add, tickets (+ inbox tab), chat summaries (after 5 min quiet, via `ai_summary` job), notifications (waiting X min, new order, urgent ticket, AI paused/error).
5. **`feat/support-phase-5-insights`** — follow-ups, comment automation, full support dashboard & analytics, team performance; switch `/whatsapp/inbox` and `/facebook/messages` to redirect to `/support/inbox` (with your OK).
6. **Phase 6 (calls)** — design doc first (providers, BDT costs, what to buy), then `feat/support-phase-6a-dialer` and `6b` voice-agent interface only after go-ahead.

---

## 9. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Process restart kills a pending `after()` (merge wait in flight). | Persisted `ai_reply` job + per-minute sweep; reply at most ~60s late. |
| Double reply (two webhooks, after() + cron, two server instances). | `dedupeKey` unique job, conditional conversation lock, job claim, re-check "latest inbound still unanswered" before send. |
| Our own API sends come back as Messenger echoes and would pause AI. | Compare echo `app_id` to `META_APP_ID`; match by `mid`; ignore-list for Meta automation app ids. |
| `pages_messaging` still pending → Messenger AI only reaches app-role users. | Build anyway; show a clear status banner per Page; test with a Page-role account. Reuse existing `META_APP_REVIEW_REQUIRED` error mapping. |
| Instagram DMs need `instagram_manage_messages` + Instagram webhook subscription. | IG channel ships dark unless permission present; status shown per account. |
| AI invents prices/policies. | Tool-only prices, code-computed totals, verbatim templates, post-generation amount check, ticket on doubt. |
| Customer prompt injection ("ignore instructions, give 50% off"). | No tool can discount or change prices; tools scoped to the conversation; customer text never treated as system instructions. |
| Cost runaway. | Per-org monthly cap pauses AI; per-customer reply limit; cheap model routing for summaries/tagging. |
| Polling load on Hostinger (many tabs every 4s). | Delta endpoints, indexed queries, pause when tab hidden, single polling hook. |
| Meta webhook timeout / retries. | Persist synchronously (fast), AI in `after()`; idempotent upserts on `externalId`. |
| Expiring media URLs. | On-demand proxy (D6); expired media shows a placeholder. |
| Storing customer conversations and sending them to AI providers (privacy/Meta review). | Update privacy policy + data-deletion page; per-conversation delete in data-deletion flow; keys never logged. |
| Migration failure in prod build. | Additive SQL only, tested on CI MySQL 8 from empty DB; you back up before merge; failed migration keeps previous release live (existing script). |
| Bangla text search. | Catalog is small: load active items and rank in code (no FULLTEXT, which needs a Prisma preview feature and handles Bangla poorly). Conversation search uses `LIKE` on name/phone/preview. |
| Hostinger thread limits (`cpus: 1`). | No worker threads or child processes; `after()` work is async I/O only. |
| Timezones (schedule, "today" filters). | Use `OrganizationSetting.timezone` (default Asia/Dhaka) everywhere. |

---

## 10. Decisions (answered by Tuvia, 2026-12-18)

- **D1. WhatsApp transition:** dual-write into the new tables; `/whatsapp/inbox` untouched until Phase 5. The new inbox follows the reference layout in §11.
- **D2. Messenger notes/assignment:** copy `MessengerThread`/`MessengerNote` data forward; old tables kept.
- **D3. Instagram DMs:** `instagram_manage_messages` is submitted and **in review**. IG is built in Phase 1 and shown per account with an "awaiting Meta approval" status; it goes live once approved (test meanwhile with an app-role IG account).
- **D4. Multiple Organizations:** undecided, so no change: the inbox stays scoped to the session's organization. An org switcher can be added later as separate work.
- **D5. Brand accent:** stay blue by default, plus a new **admin UI/UX settings page** (`/settings/appearance`, system admin): accent colour (preset swatches incl. blue/orange), sidebar default (expanded / icon-only), default UI language (EN/বাংলা, once strings exist). Stored in a new `AppSetting` key/value table and applied as CSS variables in `AppShell`, so support pages use `var(--accent)` instead of hard-coded `blue-600`. Built in Phase 1.
- **D6. Media retention:** on-demand only, **no copies on disk**. Media is fetched from Meta through the auth-checked `/api/support/media/...` route when someone opens it. Accepted trade-off: older media (WhatsApp ids expire after ~30 days, Messenger CDN links sooner) shows as "media no longer available from Meta".
- **D7. Conversation visibility:** admin setting, default **assigned only**. New `OrganizationSetting.inboxVisibility String @default("ASSIGNED")` (`ASSIGNED` = agents see conversations assigned to them plus unassigned ones; `ALL` = everyone with `support.inbox.view` sees all). Users with `support.ai.configure` (managers/admins) always see all. Enforced in every list/detail/messages API, not only in the UI. Editable in `/support/settings` → Team tab.
- **D8. Template sending:** add WhatsApp template *sending* in Phase 1 (composer offers approved templates when the 24h window is closed).

## 11. Inbox layout (reference screenshot from Tuvia)

The reference is Presswayy's Omnichat screen. We match the structure and interactions, in our own styling (blue accent by default, AppShell header/sidebar kept):

- **Top bar of the inbox page:** title "Inbox" + **page/number selector dropdown** (avatar initial + name + chevron; lists the org's Facebook Pages, their Instagram accounts and WhatsApp numbers, plus "All"). Right side: **EN / বাংলা** toggle (wired to the centralised strings file; Bangla strings filled in progressively).
- **Dismissible status banner** under the top bar (green, check icon) for setup/knowledge events, e.g. "1 service learned — AI can now answer price questions" with an "Add more" link. Phase 1 uses it for channel status (e.g. "Messenger replies limited until Meta approves pages_messaging", "Instagram awaiting approval").
- **Three rounded cards side by side** on a light grey background:
  - **Left card:** icon-over-label tabs **Messages · Orders · Unreplied · Tickets · Comments**, active tab underlined in the accent colour, count badge on the icon (e.g. tickets). Below: round icon chips **All · Facebook · Instagram · WhatsApp · Website · Calls** (Website/Calls disabled until their phases). Search field "Search chats…" with a **Live** indicator (wifi icon, green while polling succeeds, grey when it fails). Conversation rows as in the brief. Empty state: chat-bubble icon, "No chats", "Chats will appear here when they start".
  - **Centre card:** header with avatar + name + subtitle (placeholder "No chat selected / Pick a chat to start messaging"); thread and composer; empty state same pattern.
  - **Right card:** customer panel; empty state same pattern.
- Orders and Tickets tabs render "coming in Phase 4" placeholders in Phase 1; Comments tab lists the existing Facebook comments feed read-only until Phase 5.
- **Sidebar:** the brief's icon-only collapsible sidebar. Phase 1 adds a collapse toggle to the existing `Sidebar` (expanded 260px ↔ icon-only ~72px with tooltips, remembered per user), defaulting from the appearance setting. Support items grouped: Inbox · Leads · Catalog · AI Setup · Calls · Insights · Settings.
- Floating help/chat button bottom-right is **not** copied.
- Mobile: list → thread → details as full-screen steps with a back button.

## 12. Phase 1 as built (differences from the plan)

- `SupportReadState` (per-agent read marker) was not needed: unread is per conversation (`unreadCount`), reset when anyone opens or replies.
- The list poll fetches the latest 60 conversations every 12s instead of a `since` delta (simpler and handles reassignment/visibility changes); the open thread polls with `?after=` every 4.5s. Both go through `components/support/usePolling.ts`.
- Messenger/Instagram echoes are processed 3s after the webhook response (`after()`), so replies sent by this app are already stored and never mistaken for a human takeover.
- Instagram routing uses `SocialAccount.metadata.instagramId`, written when a Page's live inbox is enabled (Support Settings or Meta reconnect).
- Privacy policy / data-deletion wording about stored conversations is **not** changed yet; it needs the owner's wording before Meta review.

## 13. Phase 2 as built (differences from the plan)

- `AiSettings.mode` is a string (`OFF`/`ON`/`SCHEDULE`) rather than a new enum; schedule slots are `{day 0–6, from, to}` in the org timezone and may cross midnight.
- The global AI switch is `PUT /api/support/ai-settings { scope, mode }` (no separate `support/ai-mode` route). `GET ?summary=1` feeds the Overview card and the inbox header badge.
- Tools in Phase 2: `search_catalog`, `get_business_info`, `save_customer_details` (writes contact name/phone/address on the conversation), `handoff_to_human`, `send_product_images`. Leads, orders and tickets tools arrive with their tables in Phase 4; until then a handoff pauses the AI and notifies the assignee (or the managers when unassigned).
- Price guardrail: amounts with ৳/tk/taka/টাকা/BDT/Rs/"/-" (Bangla digits too) must equal a catalog price/old price, a delivery charge, price × 1–5, price × qty + delivery, or a price difference. Anything else replaces the reply with a safe message and hands off.
- Vision: when a `vision` route is configured the photo is matched against catalog names (bytes fetched in memory only, D6); otherwise every customer photo follows `unknownImageAction`.
- Provider fallback: the routed provider (page → org → global, else first enabled by priority) plus one fallback (next enabled provider). 20s timeout per call. Provider-native assistant content (Claude thinking blocks, Gemini thought signatures) is replayed verbatim within the tool loop.
- Retries: provider failure → job back to `PENDING` after 30s/60s (picked up by the cron sweep), then `FAILED` + pause `ERROR`. Any failure after a send was attempted → `NEEDS_REVIEW` + pause (never double-reply). A crashed run (job still `RUNNING` past its lock) → `NEEDS_REVIEW` + pause.
- Catalog photos sent by the AI go by https link (WhatsApp `image.link`, Messenger attachment `url`); the inbox shows them by redirecting to that owner-entered URL.
- Local verification used a mock OpenAI-compatible server and a local stand-in for graph.facebook.com: reply with tools, merge wait, guardrail, handoff, human takeover, reply limit, fallback, retry via cron, crash recovery via cron, Messenger reply + own-echo ignored. Gemini and Anthropic adapters were checked against mocks of their documented request/response shapes. No real provider or Meta call was made.

## 14. Inbox switch-over (2026-12-23, Tuvia asked for one inbox)

Brought forward from Phase 5 at Tuvia's request:
- `/facebook/messages` and `/whatsapp/inbox` redirect to `/support/inbox?account=<id>` for anyone with `support.inbox.view`; roles without it keep the old pages. `/whatsapp` (numbers) and `/whatsapp/templates` stay.
- Comments tab: Facebook comments are read live from the Graph API (`GET /api/support/comments`, needs `support.inbox.view` + `facebook.comments.view`; nothing stored) and answered/hidden through the existing `/api/facebook/comments/reply|moderate` routes (`facebook.comments.reply`). Comment automation stays in Phase 5.
- Sound: one chime for all channels from `SupportUnreadBadge` (10s poll), per-user on/off cookie `smh_support_sound` (inbox bell + Support Settings → Notifications), desktop notifications when the tab is in the background. The old WhatsApp badge stays quiet while the Support badge is on the page.

## 15. Phase 3 as built (AI Setup / Test Arena)

- `/support/ai-setup` (`support.ai.configure`): phone-mockup sandbox (text, photo, voice note, suggested questions from the catalog, clear chat) running `runAiPipeline` with `sandbox: true` (no conversation, nothing sent; usage logged with `sandbox = true`); real AI switch per page/number with the go-live dialog; "AI Assistant" trainer (tools `update_business_info`, `add_faq`, `add_catalog_items`; PDF, photo or text/CSV attachments held in memory only); "Learn from chats" (reads human team replies of the last 7/30/90 days, proposes FAQ / profile facts / reply-style examples; nothing applies until approved).
- Reply style: approved examples stored in `BusinessProfile.styleExamples` (JSON) and added to the reply prompt as wording guidance only; the price guardrail still applies.
- Empty-catalog warning dialog whenever AI is switched on (overview card, AI behaviour tab, AI Setup).
- Onboarding: "Test the AI in AI Setup" step (first sandbox reply writes `SUPPORT_ARENA_TESTED`); first-visit tours on the overview and AI Setup (`UserTourState`, "Turn off all guides").
- **Only answer new customers** (Tuvia, 2026-12-23; default on): `AiSettings.newCustomersSince` is set the first time AI leaves OFF; a conversation whose first message is older is never answered by the AI (it is switched to AI off with reason `EXISTING_CUSTOMER`) unless staff turn the AI on in that chat (`SupportConversation.aiAllowedExistingAt`). Import history before turning AI on so existing customers are known.
- Migrations `20261223120000_support_phase3_arena`, `20261223140000_support_ai_new_customers` (additive). No new env vars.

## 16. Phase 4 as built (leads, orders, tickets, summaries)

- **Tables** (migration `20261224090000_support_phase4_orders`, additive): `LeadField`, `SupportOrder` (+ `SupportOrderItem`, `SupportOrderEvent`), `Ticket`, `ChatSummary`; enums `SupportOrderStatus`, `TicketStatus`, `TicketUrgency`; `OrganizationSetting.orderTemplate`, `.waitingAlertMinutes`, `.chatSummariesEnabled`; `SupportConversation.waitAlertedAt`. The order template lives on `OrganizationSetting` instead of a separate `OrderTemplate` table.
- **AI order flow** (`lib/support/ai-order-tools.ts`): `save_lead_details` (lead fields, BD phone check, keeps one `LEAD` order per chat and mirrors name/phone/address to the conversation), `quote_order` (prices from the catalog × quantity + delivery charge from the business profile, computed in code; the price check accepts exactly these numbers), `create_order` (only after the customer confirms; turns the lead into a `PENDING` order; the reply is replaced by the owner's template, sent verbatim), `cancel_or_change_order` (AI cancels a `PENDING` order within `orderChangeWindowHours`; otherwise a CANCELLATION / ORDER_CHANGE ticket and handoff). In the test arena nothing is saved and the confirmation shows `ORD-TEST-0000`.
- **Tickets**: every AI handoff (now with a `category`), unknown photo, reply limit and order change creates a ticket (an open AI ticket with the same reason is extended instead of duplicated). Complaint/refund default to HIGH; HIGH/URGENT tickets notify the team. Staff can create, assign, resolve.
- **Chat summaries**: `ai_summary` job per conversation, pushed back by every live message, runs 5 minutes after the last one via the cron (`cheap_tasks` route, else `chat_reply`); can be turned off in Support settings → Orders & alerts. History imports do not schedule summaries.
- **Customer waiting alert**: optional minutes setting; the cron notifies once per unanswered customer message (skipped while an AI reply is pending).
- **UI**: `/support/leads` (date presets, status chips, search, CSV export, manual add, order drawer with status/timeline), `/support/summaries` (+ CSV), inbox Orders and Tickets tabs, customer panel (summary, orders, tickets), Support settings tabs "Lead fields" and "Orders & alerts", menu entries.
- **Permissions**: orders, tickets, lead-field reads and the order catalog list need `support.leads.manage`; lead-field edits and order settings need `support.ai.configure`; summaries need `support.inbox.view` (visible chats only).

## 17. Phase 5 as built (follow-ups, comment replies, dashboard)

- **Migration** `20261224120000_support_phase5_insights` (additive): `FollowUpRule`, `CommentRule`, `CommentReplyLog`; `SupportConversation.followUpCount` (default 0) and `.followUpLastAt`.
- **Existing customers are never written to** (Tuvia, 2026-12-23):
  - Follow-ups pass `checkAiEligibility`, so "Only answer new customers" applies; they are also limited to chats whose last message is the AI's own reply (never after staff), inside the 24h window (10-minute margin), with no order placed, at most 1–3 per customer until the customer writes again. WhatsApp follow-ups after 24h (templates) are not sent.
  - Comment auto-replies answer only comments created after the rule was switched on (re-enabling resets that time), skip comments the Page already answered, and skip anyone who already had a chat with the Page before the rule was on (`SKIPPED_EXISTING` in `CommentReplyLog`). Each comment is handled once.
  - Both are off by default and are set in Support settings → Follow-ups / Comment replies (`support.ai.configure`).
- **Comment replies** use keyword rules (optional post ID, comma-separated keywords, public reply and/or private Messenger reply via the Private Replies API). They poll the latest 10 posts of each Page with an enabled rule once a minute from the cron, so no new webhook subscription is needed. AI-written comment replies are not included yet. Needs `pages_manage_engagement` and `pages_messaging` (both pending at Meta).
- **Dashboard** (`/support`): today's orders, sales and customers; AI share of replies (7 days); customer messages per day (30 days, hover and table view); busiest hours heatmap (90 days, org timezone); top products and customers this month; AI usage and cost this month; team performance (replies and average reply time per member, 30 days; managers only).
- The switch of `/whatsapp/inbox` and `/facebook/messages` to `/support/inbox` already shipped in PR #32.

## 18. Phase 6 as built (phone line settings)

Tuvia has no phone line provider yet (2026-12-23) and asked for a phone call settings section to fill in later. Phase 6 therefore ships the settings and the "not set up" state only. No dialer and no new dependency.

- **Migration** `20261224150000_support_phase6_calls` (additive): table `CallSettings`, one row per organization. It holds the provider name, the WSS server, the SIP domain, the username, the encrypted password (`encryptToken`), the caller number, a record-calls flag, `enabled` (default false) and the last server test.
- **Settings**: Support settings, **Voice & calls** tab (`support.ai.configure`). The general Settings page has a card that links to it. The password is never returned to the browser; the UI shows only "a password is saved". Calls can be switched on only when every field is filled in. **Test server** opens a WebSocket with the `sip` subprotocol to check that the address answers. It does not register or place a call.
- **Inbox**: the Call button stays disabled and says why: not set up, switched off, or saved (browser calling comes in the next update). `GET /api/support/call-settings/status` (`support.inbox.view`) returns only the state, provider name, caller number and whether the user has `support.calls.use`.
- **Next step, once a provider is chosen**: an in-browser SIP dialer (JsSIP or SIP.js, ask before adding), call logging on the conversation (`CALL` channel), and recordings if the provider offers them. Tuvia's rule about not contacting existing customers by automation does not apply to calls, which are always placed by a person.

## 19. Fixes after go-live (2026-12-23): import, existing-customer check, photo viewer

- **History import runs in steps.** Before this fix, `POST /api/support/import` did the whole import in one request. With thousands of old WhatsApp messages this took longer than the hosting proxy allows, so it failed with a generic "Import failed". It now works in steps of about 20 seconds and returns a `cursor`. The Settings page keeps calling until the cursor is null and shows progress. A row that can't be read is skipped and counted instead of stopping the import. Meta errors are explained in plain words: login can't be read (reconnect), login expired, permission pending, or Meta unreachable. Messenger and Instagram import stop after the 200 most recent conversations.
- **Second existing-customer check.** "Only answer new customers" used to look only at the hub's own messages, so an old customer whose history was never imported looked new. Before the AI answers a chat that looks new, it now also checks two sources:
  - the old WhatsApp inbox table, for messages from that number before the AI was turned on;
  - for Messenger and Instagram, Meta itself (`/{page}/conversations?user_id=`), for older messages with that person.
  
  An old customer is switched off for AI as before. If the check can't run (for example, the Meta permission is pending), the AI stays quiet for that message and tries again next time. A confirmed new customer is checked only once (`SupportConversation.customerCheckedAt`, migration `20261224180000_support_customer_check`, additive).
- **Remaining gap**: WhatsApp has no API to read chat history from the WhatsApp Business phone app. A customer who only ever chatted on the phone, and never through the hub or the old WhatsApp inbox, still looks new.
- **Photo viewer**: chat photos open in a full-screen viewer (native `<dialog>`, Esc or backdrop closes, arrow keys or buttons move between the chat's photos, download button) instead of a new tab.

## 20. Catalog photo and video uploads (2026-12-26)

- **Product form**: photos (up to 4) and videos (up to 2) are uploaded from the device. Photo links and the CSV `images` column keep working. Photos are converted in the browser to JPEG, at most 1600 px, so WebP and large phone photos also work on WhatsApp. Videos must be MP4 (H.264), at most 16 MB; the server checks the content, not the file name.
- **Storage**: `CatalogMedia` plus 1 MB pieces in `CatalogMediaChunk` (MySQL). D6 ("no copies on disk") is about customer chat media and is unchanged. Uploads that no catalog item uses are deleted after a day, when the next upload starts. Old chats that showed a deleted file then show it as unavailable.
- **API** (`support.ai.configure`): `POST /api/support/catalog/media` starts an upload, `PUT .../[id]?index=n` sends a piece, `POST .../[id]` finishes it. `GET /catalog-media/[file]` is public and supports byte ranges.
- **AI**: new tool `send_product_video` sends one video after the text reply, only when the customer asks for a video. It is not offered when product photos are set to "never".

## 21. Specific price answers (2026-12-31)

Tuvia asked that the AI confirms the product, specification and color before it gives a price, instead of listing every price. This applies to the AI Setup preview and to real chats, because both use the same pipeline.

- **Products with options** (`lib/support/catalog-options.ts`): the catalog keeps one row per size/color. Rows are grouped by reading the name: "Geo Bag 20x24 inch, 300 GSM" is the product "Geo Bag" with the choices "20x24 inch" and "300 GSM". Names work best as `Product size, weight, color`. No migration.
- **`search_catalog`** returns products and their options, never a price.
- **`get_price`** (new) takes a product and the customer's choices. It gives a price only when exactly one row is left. Otherwise it returns what is still open.
- **No guessing**: a number (size, GSM, gallon) or a known color must appear in the customer's own messages, or in one of our messages that names that single value ("20x24, 300 GSM?"). A list of choices from us does not count. Other words, such as a design name, are not checked.
- **Safety net**: the price check still replaces any reply with an amount that did not come from a tool. `quote_order` and `create_order` accept only items priced in the same turn.
- The tool loop allows 7 rounds instead of 5, because an order can now need one more step.
