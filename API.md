# CRM Xeno — API Reference

**Base URL:** `http://localhost:3001`

**Auth:** Most endpoints require a `Bearer` token in the `Authorization` header.
Get one from `POST /api/auth/login`.

```text
Authorization: Bearer <jwt_token>
```

All IDs are CUID strings. Timestamps are ISO 8601.

---

## Auth (no token needed)

### Signup

```http
POST /api/auth/signup
Content-Type: application/json

{
  "email": "user@example.com",
  "password": "yourpassword",
  "name": "Your Name"
}
```

**Response** `201`:
```json
{
  "token": "eyJhbGci...",
  "user": { "id": "...", "email": "...", "name": "..." }
}
```

### Login

```http
POST /api/auth/login
Content-Type: application/json

{
  "email": "user@example.com",
  "password": "yourpassword"
}
```

**Response** `200`:
```json
{
  "token": "eyJhbGci...",
  "user": { "id": "...", "email": "...", "name": "..." }
}
```

---

## Business

All endpoints below require `Authorization: Bearer <token>`.

### Create Business

```http
POST /api/businesses
Content-Type: application/json

{
  "name": "Brew Coffee Chain",
  "industry": "Coffee Chain",
  "location": "Mumbai",
  "description": "Premium coffee chain with 5 outlets",
  "problem": "Customers do not come back",
  "goal": "Increase repeat purchases by 20%"
}
```

`name` and `industry` are required. Location, description, problem, goal are optional.

**Response** `201`: Full business object with `id`, `userId`, `createdAt`, `updatedAt`.

---

### List Businesses

```http
GET /api/businesses
```

**Response** `200`: Array of business objects (newest first).

---

### Get Business

```http
GET /api/businesses/:businessId
```

**Response** `200`: Single business object.

---

### Update Business

```http
PUT /api/businesses/:businessId
Content-Type: application/json

{ "name": "New Name", "goal": "New goal" }
```

All fields optional. Only send what you want to change.

---

## CSV Uploads

Upload customer, order, or event data as CSV files. Use **multipart/form-data** with the field name `file`.

### Upload Customers

```http
POST /api/uploads/:businessId/customers
Content-Type: multipart/form-data

file: customers.csv
```

**CSV columns:**

| Column | Required | Notes |
|--------|----------|-------|
| `customer_id` | Yes | Unique identifier for the customer |
| `name` | No | |
| `email` | No | |
| `phone` | No | |
| `city` | No | |
| `signup_date` | No | Date format (e.g., `2024-01-15`) |
| `preferred_channel` | No | `WHATSAPP`, `EMAIL`, or `SMS` |

**Response** `201`:
```json
{
  "fileType": "CUSTOMERS",
  "imported": 5,
  "errors": []
}
```

On validation failure, returns `400` with errors in the `errors` array.

---

### Upload Orders

```http
POST /api/uploads/:businessId/orders
Content-Type: multipart/form-data

file: orders.csv
```

**CSV columns:**

| Column | Required | Notes |
|--------|----------|-------|
| `order_id` | Yes | Unique identifier |
| `customer_id` | Yes | Must match a previously uploaded customer |
| `product_name` | Yes | Auto-creates product if new |
| `product_category` | No | |
| `amount` | Yes | Numeric (e.g., `150`) |
| `quantity` | No | Defaults to `1` |
| `order_date` | Yes | Date format |

**Response** `201`:
```json
{
  "fileType": "ORDERS",
  "imported": 8,
  "errors": [],
  "productsCreated": 4
}
```

---

### Upload Events

```http
POST /api/uploads/:businessId/events
Content-Type: multipart/form-data

file: events.csv
```

**CSV columns:**

| Column | Required | Notes |
|--------|----------|-------|
| `type` | Yes | `PRICE_HIKE`, `PRICE_DROP`, `NEW_PRODUCT`, `SEASONAL_SALE`, `OUT_OF_STOCK` |
| `description` | No | |
| `event_date` | Yes | Date format |
| `metadata` | No | Valid JSON string |

**Response** `201`:
```json
{
  "fileType": "EVENTS",
  "imported": 3,
  "errors": []
}
```

---

## AI Business Discovery

```http
POST /api/businesses/:businessId/discover
```

No request body. Analyzes your business data and returns suggestions.

**Response** `200`:
```json
{
  "suggestedMetrics": [
    { "name": "Coffee Purchase Frequency", "description": "..." }
  ],
  "suggestedSegments": [
    { "name": "Potential Churn", "description": "...", "rules": "..." }
  ],
  "suggestedCampaigns": [
    { "name": "Win Back Campaign", "description": "...", "channel": "WHATSAPP", "message": "..." }
  ]
}
```

Works with or without `OPENAI_API_KEY`. Falls back to smart defaults if key is missing.

---

## Metrics Engine

```http
POST /api/businesses/:businessId/metrics/run
```

Computes for every customer: total orders, total spend, last purchase date,
days since last purchase, favorite product.

**Response** `200`:
```json
{
  "customersUpdated": 5
}
```

---

## Segments

### Create Segment Manually

```http
POST /api/businesses/:businessId/segments
Content-Type: application/json

{
  "name": "High Value Customers",
  "description": "Customers who spend the most",
  "rules": [
    { "field": "totalSpend", "operator": "gt", "value": 5000 }
  ]
}
```

**Available fields:** `daysSinceLastPurchase`, `totalOrders`, `totalSpend`, `signupDate`, `lastPurchaseDate`

**Available operators:** `gt`, `gte`, `lt`, `lte`, `eq`, `ne`

**Response** `201`:
```json
{
  "id": "...",
  "businessId": "...",
  "name": "High Value Customers",
  "rulesJson": [ ... ],
  "audienceSize": 42,
  "createdAt": "...",
  "updatedAt": "..."
}
```

The `audienceSize` is computed automatically by counting matching customers.

---

### Create Segment via AI

```http
POST /api/businesses/:businessId/segments/ai
Content-Type: application/json

{
  "prompt": "Find customers who used to buy frequently but disappeared recently"
}
```

**Response** `200`:
```json
{
  "name": "Potential Churn",
  "description": "Customers who used to be active but haven't purchased recently",
  "rules": [
    { "field": "daysSinceLastPurchase", "operator": "gt", "value": 60 },
    { "field": "totalOrders", "operator": "gt", "value": 3 }
  ]
}
```

Does NOT auto-save to the database — returns the suggestion for you to review.
Save it by calling `POST .../segments` with the returned rules.

---

### List Segments

```http
GET /api/businesses/:businessId/segments
```

**Response** `200`: Array of segment objects (newest first).

---

### Get Segment

```http
GET /api/businesses/:businessId/segments/:segmentId
```

**Response** `200`: Single segment object.

---

## Campaigns

### Create Campaign

```http
POST /api/businesses/:businessId/campaigns
Content-Type: application/json

{
  "segmentId": "<segment_cuid>",
  "channel": "WHATSAPP",
  "message": "Enjoy 20% off your next coffee!"
}
```

`channel` must be one of: `WHATSAPP`, `EMAIL`, `SMS`.

**Response** `201`: Full campaign object with status `DRAFT`.

---

### List Campaigns

```http
GET /api/businesses/:businessId/campaigns
```

**Response** `200`:
```json
[
  {
    "id": "...",
    "channel": "WHATSAPP",
    "message": "...",
    "status": "DRAFT",
    "segment": { "name": "High Value Customers", "audienceSize": 42 }
  }
]
```

Each campaign includes the segment name and audience size.

---

### Get Campaign

```http
GET /api/businesses/:businessId/campaigns/:campaignId
```

**Response** `200`: Single campaign with full segment details (name, description, rules, audienceSize).

---

### AI Campaign Assistant

```http
POST /api/businesses/:businessId/campaigns/:campaignId/ai-assist
```

No request body. The AI reviews your campaign and suggests improvements.

**Response** `200`:
```json
{
  "channel": "WHATSAPP",
  "message": "We miss you! Enjoy 20% off on your next coffee at Brew Coffee Chain."
}
```

---

### Launch Campaign

```http
POST /api/businesses/:businessId/campaigns/:campaignId/launch
```

No request body. This:

1. Finds all customers matching the segment's rules
2. Creates a `CampaignRecipient` record for each
3. Sets campaign status to `SENT`
4. Fires each recipient to the channel service for delivery simulation

**Response** `200`:
```json
{
  "recipientsCreated": 5,
  "status": "SENT"
}
```

---

## Analytics

### Campaign Analytics

```http
GET /api/businesses/:businessId/campaigns/:campaignId/analytics
```

**Response** `200`:
```json
{
  "campaignId": "...",
  "sent": 5,
  "delivered": 4,
  "opened": 1,
  "clicked": 0,
  "failed": 0
}
```

---

### AI Campaign Insights

```http
GET /api/businesses/:businessId/campaigns/:campaignId/insights
```

Analyses campaign performance and generates recommendations.

**Response** `200`:
```json
{
  "summary": "Campaign performed with 80% delivery rate, 25% open rate...",
  "findings": [
    "Total 5 recipients targeted.",
    "4 messages delivered (80% delivery rate).",
    "1 recipient opened (25% open rate)."
  ],
  "recommendations": [
    "Add a clearer call-to-action to drive more clicks.",
    "Consider A/B testing different message variants."
  ]
}
```

---

## Recommended Flow (for your frontend)

```text
 1. POST /api/auth/signup           → Create account
 2. POST /api/auth/login            → Get token
 3. POST /api/businesses            → Create business
 4. POST /api/uploads/:bid/customers → Upload customers CSV
 5. POST /api/uploads/:bid/orders    → Upload orders CSV
 6. POST /api/businesses/:bid/discover  → Get AI suggestions
 7. POST /api/businesses/:bid/metrics/run → Compute profiles
 8. POST /api/businesses/:bid/segments   → Create segment
 9. POST /api/businesses/:bid/campaigns  → Create campaign
10. POST .../campaigns/:cid/ai-assist    → Refine message
11. POST .../campaigns/:cid/launch       → Send campaign
12. GET  .../campaigns/:cid/analytics    → See results
13. GET  .../campaigns/:cid/insights     → Get AI recommendations
```

The channel service (`localhost:3002`) handles delivery simulation automatically
when you launch a campaign — no manual action needed.
