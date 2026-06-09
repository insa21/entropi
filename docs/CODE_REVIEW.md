# CODE_REVIEW.md — Analysis of `recordPayment` Function

## Original Function

```typescript
async recordPayment(orderId, amount, idempotencyKey) {
  const order = await db.order.findUnique({ where: { id: orderId } });

  if (order.payment_received > 0)
    throw new Error('Already paid');

  const existing = await db.financialEvent.findUnique({ where: { idempotencyKey } });

  if (existing) return existing;

  const payment = await stripeAPI.charge(amount);

  const event = await db.financialEvent.create({
    data: {
      aggregateId: orderId,
      eventType: 'PaymentConfirmed',
      payload: { amount, chargeId: payment.id },
      idempotencyKey,
      version: order.version + 1
    }
  });

  await db.order.update({ where: { id: orderId }, data: { payment_received: amount } });

  return event;
}
```

---

## Issue 1: Race Condition (CRITICAL)

**Problem**: The check `if (order.payment_received > 0)` and the subsequent Stripe charge + DB write are not atomic. Two concurrent requests can both pass the check before either writes:

```
T1: findUnique → payment_received = 0 → passes check
T2: findUnique → payment_received = 0 → passes check
T1: stripeAPI.charge → ch_abc
T2: stripeAPI.charge → ch_def  ← DOUBLE CHARGE
```

**Fix**: Use optimistic locking. The `UNIQUE(aggregateId, version)` constraint atomically prevents both writes. The loser gets a constraint violation, not a silent duplicate.

```typescript
// Fixed: check happens implicitly via unique constraint
// The INSERT of version = order.version + 1 will fail if another writer
// already inserted that version
```

---

## Issue 2: Missing Transaction (CRITICAL)

**Problem**: `stripeAPI.charge()`, `db.financialEvent.create()`, and `db.order.update()` are three separate operations with no transaction. A crash after step 1 but before step 3 produces:
- Stripe: charged ✓
- Event log: created ✓
- Order table: NOT updated → state mismatch forever

**Fix**: Wrap DB writes in a serializable transaction. The Stripe call must be outside the transaction (can't wrap network I/O in DB tx), but the event + state update must be atomic:

```typescript
const charge = await stripe.processPayment(amount, idempotencyKey); // outside tx

await db.$transaction(async (tx) => {
  await tx.eventLog.create({ ... });
  await tx.orderProjection.update({ ... });
  await tx.ledgerEntry.createMany({ ... });
}, { isolationLevel: "Serializable" });
```

---

## Issue 3: Double-Charge on Retry (CRITICAL)

**Problem**: The idempotency check happens **before** Stripe, but if the server crashes **after** Stripe charges and **before** `financialEvent.create`, a retry will:
1. Not find the idempotency key (event was never created)
2. Call Stripe again → second charge

**Fix**: Record a "PaymentProcessing" event **before** calling Stripe. On retry, detecting a `PaymentProcessing` event means Stripe may have been called. Use Stripe's own idempotency key to safely retry:

```typescript
// Step 1: Record intent (before Stripe)
await insertProcessingEvent(idempotencyKey);

// Step 2: Call Stripe with same idempotency key
const charge = await stripe.charge(amount, idempotencyKey);
// Even if server crashed after step 1, retry will call Stripe
// which will return the cached result (no double charge)
```

---

## Issue 4: Floating-Point Precision Error (HIGH)

**Problem**: `amount` is used as a JavaScript `number`. This causes:
```javascript
0.1 + 0.2 === 0.30000000000000004  // NOT 0.3
100 * 0.03 === 3.0000000000000004  // NOT 3.0
```

Stored in the database or used in a ledger comparison, these errors compound.

**Fix**: Use `Decimal.js` for all monetary arithmetic:
```typescript
import { Decimal } from "decimal.js";

const fee = new Decimal(amount).mul("0.03").toDecimalPlaces(4).toFixed(4);
// "3.0000" — always exact
```

---

## Issue 5: Versioning Outside Transaction (CRITICAL)

**Problem**: `version: order.version + 1` is computed from a value read before the transaction. Another writer can increment to the same version number:

```
T1 reads: version = 3 → writes version = 4
T2 reads: version = 3 → also tries to write version = 4
→ Second write either silently overwrites (if no unique constraint)
  or errors with a non-descriptive message
```

**Fix**: The `UNIQUE(aggregateId, version)` constraint makes this safe. The constraint violation is caught and re-thrown as `VersionConflictError` with a clear message.

---

## Issue 6: State Machine Not Enforced (HIGH)

**Problem**: `if (order.payment_received > 0)` is the only guard. It doesn't protect against:
- Paying a `refunded` order
- Paying an order in `processing` state
- Paying an order in `failed` state when it shouldn't be retried

**Fix**: The `OrderAggregate.startPayment()` method enforces the full state machine:
```typescript
if (state !== "pending" && state !== "failed") {
  if (state === "confirmed") throw new DuplicatePaymentError(orderId);
  throw new InvalidStateTransitionError(orderId, state, "pay");
}
```

---

## Issue 7: No Rollback on Partial Failure (HIGH)

**Problem**: If `db.order.update()` fails after `db.financialEvent.create()`, the event exists in the log but the order projection is stale. The ledger and event log are now inconsistent.

**Fix**: All three writes are in the same serializable transaction. If any step fails, all roll back atomically.

---

## Fixed Implementation

See [`apps/api/src/domain/order-service.ts`](./apps/api/src/domain/order-service.ts) for the production-grade implementation that addresses all 7 issues.

Key properties of the fix:
- ✅ Idempotency check is the **first** operation
- ✅ `PaymentProcessing` event recorded **before** Stripe call
- ✅ Stripe called with the client's idempotency key
- ✅ Event + ledger + projection written in one **serializable transaction**
- ✅ All money handled via `Decimal.js`
- ✅ Full state machine enforced in `OrderAggregate`
- ✅ OCC via `UNIQUE(aggregateId, version)` constraint
