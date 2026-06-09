# Entropi — Production Financial Order System

[![CI/CD](https://github.com/your-org/entropi/actions/workflows/ci.yml/badge.svg)](https://github.com/your-org/entropi/actions)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-blue.svg)](https://www.typescriptlang.org/)

A production-grade financial order processing platform built on **Event Sourcing**, **CQRS**, and **Double-Entry Accounting**. Handles 1,000+ orders/day with zero data corruption under concurrent load.

---

## Quick Start

### Prerequisites
- Node.js 20+
- Docker & Docker Compose
- PostgreSQL 16+ (or use Docker)

### 1. Clone & Install

```bash
git clone https://github.com/your-org/entropi.git
cd entropi
npm install
```

### 2. Configure Environment

```bash
cp .env.example .env
# Edit .env with your Supabase connection string
```

### 3. Start Local Database

```bash
docker-compose up postgres -d
```

### 4. Run Migrations

```bash
cd apps/api
npx prisma migrate dev --name init
# After migration, run the SQL constraints:
npx prisma db execute --file prisma/init.sql
```

### 5. Start Development Servers

```bash
# From root
npm run dev
# API: http://localhost:4000
# Web: http://localhost:3000
```

---

## API Reference

All endpoints return `{ success: true, data: ... }` or `{ success: false, error: { code, message } }`.

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/v1/orders` | Create order |
| `POST` | `/api/v1/orders/:id/pay` | Process payment (requires `Idempotency-Key` header) |
| `POST` | `/api/v1/orders/:id/refund` | Request refund |
| `GET`  | `/api/v1/orders/:id` | Get order projection |
| `GET`  | `/api/v1/orders/:id/events` | Get event log |
| `GET`  | `/api/v1/orders/:id/ledger` | Get ledger entries |
| `POST` | `/api/v1/settle` | Run daily settlement |
| `GET`  | `/api/v1/settlements` | Settlement history |
| `GET`  | `/api/v1/verify-ledger/:id` | Verify ledger balance |
| `GET`  | `/api/v1/dashboard/stats` | Dashboard statistics |
| `GET`  | `/health` | Health check |

---

## Example Workflow

```bash
# 1. Create an order
curl -X POST http://localhost:4000/api/v1/orders \
  -H "Content-Type: application/json" \
  -d '{"orderId":"550e8400-e29b-41d4-a716-446655440000","customerId":"6ba7b810-9dad-11d1-80b4-00c04fd430c8","amount":"100.00","paymentMethod":"card"}'

# 2. Pay the order (with idempotency key)
curl -X POST http://localhost:4000/api/v1/orders/550e8400-e29b-41d4-a716-446655440000/pay \
  -H "Idempotency-Key: unique-key-abc123"

# 3. Check the order
curl http://localhost:4000/api/v1/orders/550e8400-e29b-41d4-a716-446655440000

# 4. Verify ledger is balanced (should return net: "0.0000")
curl http://localhost:4000/api/v1/verify-ledger/550e8400-e29b-41d4-a716-446655440000

# 5. Run settlement
curl -X POST http://localhost:4000/api/v1/settle
```

---

## Running Tests

```bash
# All tests (requires PostgreSQL)
cd apps/api && npx jest --coverage

# Unit tests only (no DB required)
npx jest --testPathPattern=fee-calculation

# Concurrency tests
npm run test:concurrency
```

---

## Deployment

### Railway (API)
1. Connect your GitHub repo to Railway
2. Set environment variables: `DATABASE_URL`, `DIRECT_URL`, `STRIPE_USE_MOCK`
3. Railway auto-detects `railway.toml` and deploys

### Vercel (Web)
1. Import project in Vercel dashboard
2. Set `NEXT_PUBLIC_API_URL` to your Railway API URL
3. Deploy from `apps/web`

### Supabase (Database)
1. Create a new project at supabase.com
2. Copy the connection string to `DATABASE_URL`
3. Run `prisma migrate deploy` to apply the schema

---

## Project Structure

```
entropi/
├── apps/
│   ├── api/                  # Fastify backend
│   │   ├── prisma/           # Schema + migrations + init.sql
│   │   └── src/
│   │       ├── domain/       # Aggregates, domain services
│   │       ├── infrastructure/ # Event store, ledger, Stripe mock
│   │       ├── routes/       # Fastify route handlers
│   │       └── __tests__/    # Jest test suites
│   └── web/                  # Next.js 14 frontend
│       └── src/
│           ├── app/          # App Router pages
│           ├── components/   # React components
│           └── lib/          # API client, queries, store
├── packages/
│   └── shared/               # Shared types, schemas, utilities
├── docker-compose.yml
└── turbo.json
```

---

## Architecture Overview

See [`ARCHITECTURE.md`](./ARCHITECTURE.md) for detailed design decisions.

- **Event Sourcing**: All state changes are immutable events in `EventLog`
- **CQRS**: Commands write to event log; queries read from `OrderProjection`
- **Double-Entry Accounting**: Every money movement has balanced debit+credit
- **Optimistic Concurrency**: `UNIQUE(aggregateId, version)` prevents split-brain writes
- **Idempotency**: Every mutation requires `Idempotency-Key`; replays never double-charge
