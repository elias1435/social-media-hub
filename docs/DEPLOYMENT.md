# Social Media Hub — Production rollout (2026-11-26)

## Deployment safety

This release adds additive Prisma tables for invitations, settings, notifications, Messenger collaboration, automation jobs, analytics snapshots and Ads action auditing.

**GitHub Actions verifies the build but does not deploy to Hostinger.** Hostinger's Git integration must deploy `main`.

Hostinger does NOT run `npm start` (it starts the standalone server directly). Migrations run during `npm run build` only when the environment variable `DEPLOY_ENV=production` is set in Hostinger. Preview, CI and local builds skip the build-time migration step; CI still explicitly tests migrations against its isolated MySQL service. If a migration fails, the build fails and the previous version stays live.

Set `DEPLOY_ENV=production` only in the production build environment. Ensure preview builds do not inherit this setting before enabling it. Before merging schema changes, take a Hostinger database backup.

1. Back up the database and record its restore point.
2. Confirm Node.js 22 and correct production `DATABASE_URL`.
3. Configure the environment variables below securely in Hostinger, not in GitHub or client-side configuration. Set `DEPLOY_ENV=production` in the production Hostinger environment variables, and verify it is not set for previews.
4. Deploy the commit and verify `npx prisma migrate status` and application logs.
5. Visit `https://social.ashikinternational.com/api/version` to verify release (this is not a migration status check).
6. Test login, existing Facebook Page connections, Post publishing, Messenger inbox, role editor, user invite, and settings.
7. Use a restricted test account; verify prohibited routes and API actions return 403.
8. Schedule a *test* Instagram photo, then manually invoke worker in controlled environment, verify successful Meta publication and job status.
9. Test Ads live controls only with a safe test account/campaign, after Meta approval and server allowlisting.
10. Review production logs and failure statuses. Roll back application code to the last known-good commit if needed. Additive tables may remain; do not automatically drop production data.

## Required environment variables (never commit values)

- Existing: `DATABASE_URL`, `AUTH_URL`, `AUTH_SECRET`, `SOCIAL_TOKEN_ENCRYPTION_KEY`, `META_APP_ID`, `META_APP_SECRET`, `META_REDIRECT_URI`, `META_LOGIN_CONFIG_ID`.
- Email invitations and email notifications: `RESEND_API_KEY`, `EMAIL_FROM`. Use a verified sending domain; invitation links expire after seven days.
- Worker: `CRON_SECRET` (random secret of at least 32 characters). Do not expose it in the browser or logs.
- Ads: `META_ADS_ACCESS_TOKEN` with the approved `ads_management` permission and authorized assets. `META_ADS_LIVE_CHANGES_ENABLED=true` enables the code path. `META_ADS_ALLOWED_ACCOUNT_IDS` is a comma-separated allowlist of permitted `act_...` IDs (or bare numeric IDs). Without the allowlist, live changes are rejected.

## Cron

Configure a single Hostinger or trusted scheduler job per minute that makes an authenticated **POST** to:

`https://social.ashikinternational.com/api/automation/run`

with HTTP header `Authorization: Bearer <CRON_SECRET>`.

Run once daily to collect Facebook follower/like snapshots:

`https://social.ashikinternational.com/api/analytics/collect`

with the same bearer secret and method POST.

This must run from a secure scheduler. Do not paste the secret into the site content, public logs, or a GitHub Actions workflow.

The worker claims due jobs atomically. Jobs with ambiguous external Meta failures are put into `NEEDS_REVIEW` rather than blindly retried. Operators must inspect these in Content Planner.

## Meta permissions and integration limitations

- Meta approved `pages_messaging`, `pages_manage_posts`, `pages_manage_engagement` and `pages_read_user_content` (submission of 2026-12-29) and the app is Published. The 24-hour messaging window still applies. Reading and changing Page webhook subscriptions (the live inbox) also needs `pages_manage_metadata`, whose approval is not confirmed here. After a permission is approved, reconnect the Pages (Facebook Pages → Add Page) so their saved tokens carry it; Facebook Page → Diagnostics lists what each token has.
- Standard Page videos use the existing resumable upload endpoint. Reels use the separate Meta Page Reels API and a **publicly hosted HTTPS video URL**, with options to publish or schedule. Meta processing remains asynchronous.
- Instagram scheduling uses a persisted job and the cron worker, not Meta's native feed scheduler. Only linked professional accounts and public HTTPS photo URLs are supported.
- Ads changes require explicit typed confirmation, system-admin access, current Marketing API authorization, server enablement, and the account allowlist. The initial live controls support campaign status and campaign daily budget; complete campaign/ad-set/creative creation remains separate.
- Historical Facebook follower/like snapshots accumulate only after daily collector configuration. Ads insights are read live for system admins only, because ad accounts are not yet mapped to per-organization access.

## Support / rollback

If production reports missing database tables, do not repeatedly redeploy or delete data. Confirm the migration was applied against the correct database, and inspect Hostinger logs. If the migration fails, keep the previous release running while resolving the SQL or access issue.

The release probe `/api/version` only indicates code version, not that Meta or worker jobs are healthy.

## Support Suite: Phase 1 (unified inbox)

Migration `20261218180000_support_phase1_inbox` is additive: new `Support*`, `SavedReply` and `AppSetting` tables, `OrganizationSetting.inboxVisibility` (default `ASSIGNED`), nullable unique `AutomationJob.dedupeKey`, and the `support.*` permission keys (granted by role key to super_admin/admin/manager, customer_care and viewer). Back up the database before merging.

Environment variables:
- `SUPPORT_IGNORED_ECHO_APP_IDS` (optional): comma-separated Meta app ids whose Messenger/Instagram echoes are automated replies (for example Business Suite instant replies) and must not pause AI. Leave empty until an automated echo is seen pausing a conversation; the app id appears in the webhook log.
- No other new variables. `META_WEBHOOK_VERIFY_TOKEN`, `META_APP_ID` and `META_APP_SECRET` are reused. Media is fetched from Meta on demand; nothing is stored on disk.

Meta app dashboard (one-time, the webhook URL stays `/api/webhooks/meta`):
1. Webhooks → **Page** object: subscribe to `messages`, `message_echoes`, `message_reads`, `message_deliveries`, `messaging_postbacks`.
2. Webhooks → **Instagram** object: subscribe to `messages` (and `message_echoes` if offered). DMs stay limited until `instagram_manage_messages` is approved.
3. In the app, open **Support Settings → Channels** and click **Enable live inbox** on each Page (reconnecting Pages via Meta login also does this), then **Import recent chats** / **Copy WhatsApp history**. Imports are idempotent and never trigger replies.

After deploy, verify: `/support/inbox` loads for an admin, a restricted role gets the access panel and 403 from `/api/support/*`, and a test WhatsApp message appears in both `/whatsapp/inbox` and `/support/inbox`.

## Support Suite: Phase 2 (AI auto-reply)

Migration `20261219090000_support_phase2_ai` is additive: new tables `AiProvider`, `AiRoute`, `AiSettings`, `BusinessProfile`, `CatalogItem`, `AiUsage`. No existing column changes, no new permissions (Phase 1 already added `support.ai.configure`). Back up the database before merging.

AI is **off** after deploy. Nothing replies to customers until someone switches it on in Support → Overview or Support Settings → AI behaviour.

Setup after deploy:
1. A system admin opens **Settings → AI Providers**, adds a provider, pastes its API key, clicks **Load models**, picks a model, enters the prices per 1M tokens (for cost estimates), clicks **Test connection** and enables it. Keys are encrypted with `SOCIAL_TOKEN_ENCRYPTION_KEY` and shown only as `••••last4`. If that encryption key ever changes, re-enter the AI keys too (same as Meta tokens).
2. Optional: a second enabled provider becomes the fallback (lower priority number answers first). Optional per-task routing (customer replies / cheap tasks / vision) at the bottom of the same page; **vision** needs an image-capable model, otherwise customer photos follow the "unknown photo" rule.
3. Fill **Support → Catalog** (or import CSV) and **Support Settings → Business profile** (delivery charges, payment methods, policies). The AI only quotes amounts found there.
4. Test with a WhatsApp coexistence number first, then switch **AI behaviour** to *Always on* or *Schedule*.

Environment variables (all optional, UI-stored keys always win):
- `GEMINI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`: fallback key for a provider card of that type that has no key saved.
- `AI_PROVIDER` (`gemini` | `openai` | `anthropic`) + `AI_MODEL`: used only when no provider is enabled in the UI. Leave unset normally.
- `CRON_SECRET` (existing): the per-minute `POST /api/automation/run` now also sweeps AI replies (retries after provider errors, replies dropped by a crash/restart). Keep the cron running.

Behaviour notes for the owner:
- Replies wait the merge time (default 10s; a new customer message restarts it), then answer all pending messages in one reply. AI never sends outside the 24h window.
- A reply from the WhatsApp Business phone app or Business Suite pauses the AI for that conversation (default: until re-enabled in the inbox; optional auto-resume after N hours).
- The AI pauses and notifies the team on: handoff, reply limit, an unrecognised photo, provider failure (after 3 tries), or a reply that mentioned a price not found in the catalog/business profile (the customer gets a safe "team will confirm" message instead; logged as `SUPPORT_AI_GUARDRAIL_BLOCKED`).
- Monthly cost cap (AI behaviour tab) stops replies when the estimated spend reaches it. Estimates use the prices typed on the provider card.

### Support Suite Phase 3 (AI Setup / Test Arena)

- No new environment variables. Migrations `20261223120000_support_phase3_arena` and `20261223140000_support_ai_new_customers` are additive; back up the database before merging.
- Before turning AI on, import history (Support Settings → Channels → "Copy WhatsApp history" / "Import recent chats"). "Only answer new customers" (default on) treats everyone whose first message is older than the moment AI was first turned on as an existing customer, and the AI never replies to them.

### Support Suite Phase 4 (leads, orders, tickets, summaries)

- No new environment variables. Migration `20261224090000_support_phase4_orders` is additive; back up the database before merging.
- The per-minute cron (`/api/automation/run`) now also writes chat summaries (5 minutes after a chat goes quiet, using the AI provider) and sends "customer waiting" alerts when that setting is on. Summaries can be turned off in Support settings → Orders & alerts.
- Before the AI takes real orders, check Support settings → Lead fields and → Orders & alerts (confirmation message), and set both delivery charges in the business profile: without a delivery charge the AI hands the order to the team instead of placing it.

### Support Suite Phase 5 (follow-ups, comment replies, dashboard)

- No new environment variables. Migration `20261224120000_support_phase5_insights` is additive; back up the database before merging.
- Follow-ups and comment auto-replies are off until switched on in Support settings, and both run from the per-minute cron. Comment replies read each Page's latest 10 posts once a minute (one Graph API call per Page with an active rule).
- Comment replies need Meta to approve `pages_manage_engagement` (public replies) and `pages_messaging` (private replies). Until then they only work for people with a role on the Meta app.

### Support Suite Phase 6 (phone line settings)

- No new environment variables. The SIP password entered in Support settings, Voice & calls, is encrypted with `SOCIAL_TOKEN_ENCRYPTION_KEY`. If that key changes, enter the password again.
- Migration `20261224150000_support_phase6_calls` is additive. Back up the database before merging.
- The server test makes one outgoing WebSocket (wss) connection from the Hostinger app to the provider's address. Outbound connections must be allowed, which is the default on Hostinger.

### Support Suite: catalog photo and video uploads

- Migration `20261226080000_support_catalog_uploads` is additive: `CatalogItem.videos` and the tables `CatalogMedia` and `CatalogMediaChunk`. Back up the database before merging.
- Uploads are stored in MySQL, because Hostinger replaces the app folder on every deployment. Database backups therefore include them and get larger.
- Optional environment variable `CATALOG_MEDIA_MAX_MB` (default 500): total space for uploads. Hostinger stops all writes to a database that is over its plan limit, so keep this well below the limit shown in hPanel → Databases.
- Uploaded files are public at `/catalog-media/<random id>.jpg|mp4`, because WhatsApp and Messenger download them by link. `AUTH_URL` must be the public https address of the hub, otherwise the AI skips uploaded photos and videos.

## Modules (on or off per company)

- Migration `20270102090000_organization_modules` is additive: one new table, `OrganizationModule`. No new environment variables, no new permissions. Back up the database before merging.
- After the deploy every existing company keeps all its modules. Only the YouTube sample pages disappear from the menu, because that module is not built yet.
- Guide: `docs/modules.md`.

## Companies

- No migration, no new environment variables, no new npm packages.
- **Settings → Companies** (system administrators only): create a company, choose its modules, invite people, rename it, suspend it. There is no public signup.
- A new company starts with the standard roles from `lib/default-roles.ts` (also used by the seed) and one `OrganizationModule` row per module, so nothing is switched on by accident.
- Invitation emails need `RESEND_API_KEY` and `EMAIL_FROM`. Without them the screen shows the invitation link to copy.
- One Facebook Page or WhatsApp number belongs to one company. Connecting one that another company uses is refused until it is disconnected there.
- Suspending a company signs its people out, and stops everything the hub sends or publishes for it. Incoming messages are still saved. A company with a system administrator in it cannot be suspended.
- Shared by all companies for now: AI providers and their cost, the Meta Ads token (system administrators only), and the catalog upload limit `CATALOG_MEDIA_MAX_MB`.
- One person can be in one company only. Team and Roles are still managed by system administrators.
