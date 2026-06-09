# ARCHITECTURE.md — Entropi System Design

## Overview

Entropi is built on four foundational patterns that work together to deliver correctness, auditability, and resilience:

1. **Event Sourcing** — state is a function of events
2. **CQRS** — command and query responsibilities are separated
3. **Double-Entry Accounting** — every monetary movement is balanced
4. **Optimistic Concurrency Control** — concurrent writes are safe

---

## Event Sourcing

### Why Event Sourcing?

Traditional CRUD systems overwrite state. If a bug corrupts an order's `payment_received` field, the correct value is gone. With Event Sourcing, the `payment_received` amount is computed by replaying `PaymentConfirmed` events — the original value can never be lost.

### EventLog Design

```
event_log
├── id              (CUID)
├── aggregateId     (orderId — the entity being mutated)
├── eventType       (OrderCreated, PaymentConfirmed, etc.)
├── payload         (JSONB — event-specific data)
├── version         (monotonically increasing per aggregateId)
├── timestamp       (timestamptz — when the event occurred)
└── idempotencyKey  (optional — maps client key to event)
```

**UNIQUE(aggregateId, version)** is the OCC lock. It is impossible for two writers to create version N for the same aggregate; one will succeed and the other will get a unique constraint violation.

**Append-only enforcement**: A PostgreSQL trigger on `event_log` raises an exception on any UPDATE or DELETE attempt, ensuring historical events can never be modified.

### Event Replay

```
EventLog → replay → OrderAggregate.apply() → current state
```

The `OrderAggregate.reconstitute(events[])` static method loads an aggregate by replaying its events. The `ProjectionHandler.rebuildAllProjections()` method wipes and rebuilds the entire `OrderProjection` table from the `EventLog`.

---

## CQRS

### Command Side (Write)

```
HTTP Request
  → Fastify Route Handler
  → Domain Service (validates idempotency)
  → OrderAggregate.load() (via EventStore.loadEvents())
  → Aggregate.command() → new DomainEvent
  → DB Transaction (Serializable):
      ├── EventStore.appendEvent()
      ├── Ledger.post()
      └── ProjectionHandler.apply()
```

The DB transaction ensures the three writes (event, ledger, projection) are always atomic. Either all succeed or all roll back.

### Query Side (Read)

```
HTTP Request
  → Fastify Route Handler
  → OrderProjection (single row read — O(1))
```

Queries never touch `EventLog`. The `OrderProjection` table is a denormalized snapshot designed for fast reads. It is updated by the projection handler within the same transaction as each command.

---

## Double-Entry Accounting

### Why Double-Entry?

Double-entry is the 500-year-old standard for financial correctness. For every debit, there is an equal credit. The invariant `SUM(debits) - SUM(credits) = 0` mathematically proves that no money was created or destroyed by a sequence of operations.

### Accounts

| Account | Represents |
|---------|-----------|
| `order_balance` | Amount the customer owes |
| `order_pending` | Expected payment inflow |
| `payment_received` | Actual payment received |
| `fees_owed` | Platform fee owed |
| `seller_payout` | Amount paid to seller |

### Ledger Flows

**Order Created** (`amount = $100`):
```
DEBIT  order_balance   100.0000   ← customer owes $100
CREDIT order_pending   100.0000   ← we expect $100
Net: 0 ✓
```

**Payment Confirmed** (fee = $3, payout = $97):
```
DEBIT  payment_received  100.0000  ← $100 received
CREDIT order_balance     100.0000  ← clears order balance
DEBIT  fees_owed           3.0000  ← fee allocated
CREDIT payment_received    3.0000  ← fee deducted from payment
DEBIT  order_pending     100.0000  ← clears pending
CREDIT order_balance     100.0000  ← (mirror entry)
Net: 0 ✓
```

**Settlement** (payout = $97):
```
DEBIT  seller_payout    97.0000  ← sent to seller
CREDIT payment_received 97.0000  ← deducted from received
Net: 0 ✓
```

### Database Constraint

```sql
ALTER TABLE ledger_entry
  ADD CONSTRAINT debit_xor_credit
  CHECK (
    (debit IS NOT NULL AND credit IS NULL) OR
    (debit IS NULL AND credit IS NOT NULL)
  );
```

This prevents any bug from creating a row with both, or neither, debit and credit set.

---

## Optimistic Concurrency Control

### The Problem

If two requests simultaneously read version 3 and both try to write version 4, one will corrupt the other's state.

### Our Solution

1. The event store's `appendEvent()` relies on `INSERT` with the expected version.
2. PostgreSQL's `UNIQUE(aggregateId, version)` constraint makes this atomic.
3. The loser gets `PrismaClientKnownRequestError { code: "P2002" }`.
4. We catch this and re-throw as `VersionConflictError`.
5. The caller must re-read the aggregate and retry.

### Serializable Isolation

All transactions use `ISOLATION LEVEL SERIALIZABLE` (PostgreSQL SSI). This prevents phantom reads and non-repeatable reads that could cause correctness issues even without write conflicts.

---

## Idempotency

### Payment Idempotency Flow

```
POST /orders/:id/pay
  Header: Idempotency-Key: client-generated-uuid

1. Check EventLog for idempotencyKey = "pay:{key}"
   → If found: return cached result (no Stripe call)
   → If not found: proceed

2. Insert PaymentProcessing event (marks intent)
3. Call Stripe.processPayment(idempotencyKey)
   → Stripe is also idempotent on this key
4. Insert PaymentConfirmed event with idempotencyKey = "pay:{key}"
   → UNIQUE(idempotencyKey) prevents duplicate if two requests race
```

### Settlement Idempotency

`SettlementRecord` has `UNIQUE(settlementDate)`. Running settlement twice for the same date returns the first result without creating new ledger entries.

---

## Technology Choices

| Layer | Choice | Reason |
|-------|--------|--------|
| Framework | Fastify | 2x faster than Express; built-in schema validation |
| ORM | Prisma | Type-safe queries; migration tooling; connection pooling |
| Money | Decimal.js | Arbitrary precision; no IEEE 754 floating-point errors |
| Validation | Zod | Runtime + compile-time type safety; coercion |
| Frontend | Next.js 14 App Router | React Server Components; built-in optimization |
| State (client) | Zustand | Minimal boilerplate; TypeScript-first |
| Data fetching | TanStack Query | Caching, polling, mutation management |
| Charts | Recharts | Composable; works well with dark themes |
