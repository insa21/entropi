# CONCURRENCY.md — Concurrency Safety in Entropi

## The Problem Space

At 1,000 orders/day, concurrency is not a theoretical concern. A payment API receives bursts of requests. A retry storm after a network blip can send the same idempotency key 100 times. A buggy client can fire two different payments for the same order simultaneously.

---

## Concurrency Mechanisms

### 1. Optimistic Concurrency Control (OCC)

**Mechanism**: `UNIQUE(aggregateId, version)` on `event_log`.

**How it works**:
- Thread A reads aggregate version 3
- Thread B reads aggregate version 3
- Thread A inserts version 4 → **succeeds**
- Thread B inserts version 4 → **PostgreSQL throws unique constraint violation**
- We catch `PrismaClientKnownRequestError { code: "P2002" }` and throw `VersionConflictError`

**Benefit**: No distributed lock manager needed. The database is the arbiter.

**Retry strategy**: Callers catching `VersionConflictError` should:
1. Re-read the aggregate from `EventLog`
2. Re-apply the command
3. Retry (with exponential backoff + jitter)

### 2. Idempotency Keys

**Mechanism**: `UNIQUE(idempotencyKey)` on `event_log`.

**How it works**:
- Client sends `Idempotency-Key: abc123` with payment request
- We check `event_log` for `idempotencyKey = "pay:abc123"` **before** calling Stripe
- If found → return cached result
- If not found → proceed, then insert with `idempotencyKey = "pay:abc123"`
- If two threads race on the same key, one insert wins; the other gets a P2002

**Critical invariant**: The idempotency key lookup happens **inside** the transaction where the event is appended. This prevents the TOCTOU (time-of-check, time-of-use) race.

### 3. Serializable Transactions

All write transactions use:
```typescript
await db.$transaction(async (tx) => { ... }, { isolationLevel: "Serializable" });
```

PostgreSQL's Serializable Snapshot Isolation (SSI) ensures:
- No phantom reads (new rows appearing mid-transaction)
- No non-repeatable reads (values changing mid-transaction)
- Write-write conflicts are detected and one transaction is aborted

### 4. Stripe Idempotency

Stripe's API accepts an `Idempotency-Key` header. We pass the same client key to Stripe. Even if our server crashes after Stripe processes the charge but before we record the event, a retry with the same key will return Stripe's cached result — no double charge.

---

## Race Condition Analysis

### Scenario: 100 concurrent payments, same order, same idempotency key

```
Time →

T1: Read idempotencyKey → not found
T2: Read idempotencyKey → not found (T1 hasn't committed yet)
...
T100: Read idempotencyKey → not found

T1: Call Stripe → succeeds, chargeId = "ch_abc"
T1: BEGIN SERIALIZABLE
T1: INSERT event_log (version=2, idempotencyKey="pay:key") → SUCCESS
T1: COMMIT

T2: Call Stripe → Stripe returns cached result (chargeId = "ch_abc", same key)
T2: BEGIN SERIALIZABLE
T2: INSERT event_log (version=2, idempotencyKey="pay:key") → UNIQUE VIOLATION
T2: → Either VersionConflictError or idempotency cache hit
T2: → Return T1's result

...same for T3 through T100
```

**Result**: Exactly 1 `PaymentConfirmed` event. Exactly 1 Stripe charge.

### Scenario: 2 concurrent payments, same order, DIFFERENT idempotency keys

```
T1: startPayment() → version 2 (PaymentProcessing)
T2: startPayment() → version 2 (PaymentProcessing) → UNIQUE VIOLATION → VersionConflictError
```

**Result**: T1 succeeds. T2 gets `VersionConflictError` and must retry after re-reading the aggregate (which is now in `processing` state, so the retry will throw `DuplicatePaymentError`).

---

## Test Verification

```bash
# Verify 100 concurrent payments → 1 PaymentConfirmed event
npm run test:concurrency

# Expected output:
# ✓ 100 concurrent payment attempts → exactly 1 PaymentConfirmed event
# ✓ All chargeIds are identical
# ✓ Ledger is balanced (net = 0.0000)
```

---

## Performance Under Load

- **Connection pooling**: Prisma's default pool size is 10. For 1,000 orders/day, this is sufficient.
- **Index coverage**: `(aggregateId, version)` composite index makes OCC checks O(log n).
- **Projection reads**: `OrderProjection` reads are O(1) by primary key.
- **Serializable overhead**: SSI has ~15% overhead vs READ COMMITTED. Acceptable for financial correctness.
