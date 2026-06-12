# Tradeoffs & System Design Decisions

## Scale Assumption

This CRM is designed for **small-to-mid-market brands** with:
- **Customers:** 1K – 100K
- **Orders:** 10K – 1M
- **Campaign recipients:** 100 – 50K per campaign
- **Concurrent users:** 1 – 20

Everything below is evaluated against this assumption. At materially higher scale, different choices would be made — noted in each section.

---

## Architecture Decisions

### Channel Service as a Separate Process

| Decision | Separate Express process (`packages/channel-svc`) |
|----------|-----------------------------------------------------|
| **Why** | The assignment explicitly requires a two-service callback-driven loop. Separate process also means it can be scaled independently, deployed on different instances, and failure in one doesn't crash the other. |
| **At scale** | Replace with a proper queue (Bull/bullmq or SQS). Each channel type gets its own queue with different throughput profiles. Channel service becomes a fleet of workers subscribing to queues. |

### PostgreSQL via Prisma ORM

| Decision | Prisma ORM with PostgreSQL |
|----------|---------------------------|
| **Why** | Prisma provides type-safe queries, migrations, and a clean schema definition. PostgreSQL is reliable, supports JSON, and handles our scale assumptions easily. |
| **At scale** | Add read replicas for analytics queries. Use materialized views for campaign stats instead of COUNT queries. Shard by `businessId` for multi-tenant isolation. |

### In-Memory Async Processing for Campaign Launch

| Decision | Fire-and-forget `axios.post` to channel service per recipient |
|----------|--------------------------------------------------------------|
| **Why** | Simple, keeps launch endpoint fast. The channel service processes each recipient independently. |
| **At scale** | Never do this. Push to a queue with batch processing. Use a job scheduler for retries with exponential backoff across service restarts. Implement rate limiting per channel (WhatsApp has different throughput than SMS). |

---

## Data Model Tradeoffs

### Segment Rules as JSON

| Decision | `rulesJson` stored as unstructured JSON on the Segment model |
|----------|--------------------------------------------------------------|
| **Why** | Flexible — rules can be any shape without schema migrations. The rule engine (`ruleEngine.ts`) interprets them. |
| **Downside** | Cannot query "which segments reference field X" without scanning all rows. No DB-level validation of rule structure. |
| **At scale** | Normalise rules into a `segment_rules` table with `segment_id`, `field`, `operator`, `value` columns. Add a rules DSL with validation. |

### Computed Customer Metrics

| Decision | `totalOrders`, `totalSpend`, `daysSinceLastPurchase` stored directly on Customer |
|----------|----------------------------------------------------------------------------------|
| **Why** | Segment queries become simple WHERE clauses instead of JOIN + GROUP BY. The metrics engine (`POST .../metrics/run`) computes them on demand. |
| **Downside** | Stale data if orders are imported after metrics run. Must re-run metrics after each import. |
| **At scale** | Use triggers or CDC to keep metrics fresh. Or compute via materialized views. |

### Campaign Analytics via COUNT

| Decision | `GET .../analytics` runs `GROUP BY status COUNT` on CampaignRecipient |
|----------|----------------------------------------------------------------------|
| **Why** | Simple, always accurate, no sync issues. |
| **At scale** | Maintain a `campaign_stats` table updated via triggers or queue. COUNT queries on millions of rows get expensive. Redis counters for real-time dashboards. |

### AttributedOrder as Separate Model

| Decision | `AttributedOrder` model links orders to campaigns instead of adding `campaignId` to Order |
|----------|-------------------------------------------------------------------------------------------|
| **Why** | Clean separation of concerns. An order's campaign attribution is a marketing decision, not an order property. Supports multiple attribution models (first-touch, last-touch). |
| **At scale** | Add attribution window configuration. Add campaign exclusion rules (don't attribute if customer received 2+ campaigns). |

---

## Security Tradeoffs

### No Rate Limiting

| Decision | API endpoints have no rate limiting |
|----------|-------------------------------------|
| **Why** | Internal tool for small teams. Not exposed to public internet in current form. |
| **At scale** | Add rate limiting per user per endpoint. 100 req/min for reads, 10 req/min for writes. |

### Receipt Callback Without Auth

| Decision | `POST /api/receipt` has no authentication |
|----------|-------------------------------------------|
| **Why** | Internal service-to-service within the same network. Simplifies the channel service. |
| **At scale** | Add shared API key or mTLS between services. Validate that only the channel service can call receipt. |

### JWT Sessions

| Decision | Simple JWT with 7-day expiry stored in `Authorization` header |
|----------|--------------------------------------------------------------|
| **Why** | Stateless, no session store needed. Good enough for the scale assumption. |
| **At scale** | Short-lived access tokens (15 min) + refresh tokens. Add token revocation list. Consider OAuth2/OIDC. |

---

## AI Integration Tradeoffs

### OpenAI Dependency

| Decision | GPT-4o-mini for AI features, with rule-based fallback when no API key |
|----------|----------------------------------------------------------------------|
| **Why** | AI features gracefully degrade. Fallback logic produces reasonable suggestions from data alone. |
| **At scale** | Cache AI responses per business profile. Add prompt versioning. Implement A/B testing for prompt quality. Consider fine-tuned models for segment generation. |

### Synchronous AI Calls

| Decision | AI calls block the response (discovery, AI assist, insights) |
|----------|-------------------------------------------------------------|
| **Why** | Simple implementation. AI calls to GPT-4o-mini complete in 2-5s which is acceptable for a back-office tool. |
| **At scale** | Make AI calls async with webhook callback. Show "processing" state. Use streaming responses for real-time UX. |

---

## What Was Consciously Not Built

| Feature | Reason |
|---------|--------|
| **Real-time WebSocket updates** | Polling via GET endpoints is fine for a back-office CRM with our scale assumption. |
| **RBAC / multi-role users** | Each user owns their businesses. No org-level roles needed. |
| **Audit logging** | Not required for the assignment scope. Would add an `audit_log` table for production. |
| **Scheduled campaigns** | Time-based campaign scheduling adds complexity without demonstrating core architecture. |
| **Campaign A/B testing** | Would need campaign variants, split audience, and statistical analysis. Interesting but out of scope. |
| **Export (CSV/PDF)** | Analytics data is available via API. Frontend can handle export. |
| **Webhook notifications** | Post-campaign notifications (Slack, email) are nice but not core to the CRM. |
| **Multi-language messages** | Message templates assume a single language. |
| **Draft/preview messages** | Messages are plain text. Template variables would need a rendering engine. |

---

## Deployment Notes

- **API:** `packages/api` — Express on port 3001
- **Channel Service:** `packages/channel-svc` — Express on port 3002
- **Database:** PostgreSQL via Prisma ORM
- **State:** Channel service is stateless. All state lives in PostgreSQL.
- **To run:** `npm run dev -w packages/api && npm run dev -w packages/channel-svc`
