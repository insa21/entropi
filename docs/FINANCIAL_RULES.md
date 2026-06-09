# FINANCIAL_RULES.md — Business Logic & Accounting Rules

## Fee Calculation

**Rule**: Platform fee = 3% of order amount, rounded to 4 decimal places (ROUND_HALF_UP).

**Implementation**: Always use `Decimal.js`. Never use native JavaScript `number` for money.

```typescript
import { calculateFee } from "@entropi/shared";

const { fee, payout, feeRate } = calculateFee("100.00");
// fee    = "3.0000"
// payout = "97.0000"
// feeRate = "0.03"
```

**Why not native JS**:
```javascript
// WRONG — floating point error:
100.00 * 0.03 === 3.0000000000000004

// CORRECT — Decimal.js:
new Decimal("100.00").mul("0.03").toFixed(4) === "3.0000"
```

**Storage**: All monetary values are stored as `DECIMAL(18,4)` — 18 digits total, 4 decimal places. This supports amounts up to $99,999,999,999,999.9999.

---

## Order Lifecycle

```
OrderCreated
    │
    ├─→ PaymentProcessing ──→ PaymentConfirmed ──→ FeeCalculated
    │                    │                   │
    │                    └─→ PaymentFailed    └─→ SettlementProcessed
    │                         (retry allowed)      (terminal)
    │
    └─→ (direct) RefundRequested ──→ RefundProcessed (terminal)
```

### State Machine Rules

| Current State | Allowed Commands |
|---------------|-----------------|
| `pending` | pay, (view) |
| `processing` | (automatic) → confirm or fail |
| `confirmed` | refund, settle |
| `failed` | pay (retry) |
| `refund_requested` | (automatic) → process refund |
| `refunded` | (none — terminal) |

Attempting an invalid transition throws `InvalidStateTransitionError`.

---

## Ledger Rules

### Rule 1: Every entry is either debit XOR credit
The `debit_xor_credit` CHECK constraint enforces this at the database level.

### Rule 2: Every posting batch must balance
```
SUM(debits in batch) = SUM(credits in batch)
```
This is validated in `Ledger.validatePostingBalance()` before any INSERT.

### Rule 3: `verifyLedgerBalance(orderId)` must always return net = 0
```typescript
const { balanced, net } = await ledger.verifyLedgerBalance(orderId);
assert(balanced === true);
assert(net === "0.0000");
```
If this returns false, there is a bug in the system. The `LedgerImbalanceError` should alert on-call.

### Rule 4: Ledger is append-only
Ledger entries are never updated or deleted. Corrections are made by posting reversing entries.

---

## Idempotency Rules

### Rule 1: Every mutation requires an `Idempotency-Key`
```
POST /orders/:id/pay
Headers: Idempotency-Key: <client-generated UUID>
```

### Rule 2: Same key + same request = same response, no side effects
- Same key: return cached event
- No new Stripe charge
- No new ledger entries
- No new events

### Rule 3: Same key + different request = `IdempotencyConflictError`
(Not currently implemented — the system simply returns the cached result. In a stricter implementation, it would hash the request payload and compare.)

---

## Settlement Rules

### Rule 1: Only `confirmed` orders with no `settlementId` are settled
```sql
WHERE payment_status = 'confirmed' AND settlement_id IS NULL
```

### Rule 2: Settlement is idempotent per date
`UNIQUE(settlementDate)` on `SettlementRecord` ensures at-most-once execution per calendar day.

### Rule 3: Settlement amount = `payoutAmount` (amount - fee)
```
seller_payout = amount × (1 - 0.03)
```

### Rule 4: Settlement creates exactly two ledger entries per order
```
DEBIT  seller_payout    [payoutAmount]
CREDIT payment_received [payoutAmount]
```

---

## Refund Rules

### Rule 1: Only `confirmed` orders can be refunded
Attempting to refund a `pending` or `failed` order throws `InvalidStateTransitionError`.

### Rule 2: Already-refunded orders cannot be refunded again
Once in `refunded` state, the state machine prevents any further transitions.

### Rule 3: Refund amount = full order amount (partial refunds not yet implemented)

### Rule 4: Refund creates reversing ledger entries
```
DEBIT  order_balance    [amount]    ← reverse the payment received
CREDIT payment_received [amount]    ← deduct from payment received
```

---

## Decimal Precision Policy

| Operation | Decimal Places | Rounding |
|-----------|---------------|----------|
| Storage | 4 | ROUND_HALF_UP |
| Fee calculation | 4 | ROUND_HALF_UP |
| API responses | 4 | (stored value) |
| UI display | 2 | (truncate for display only) |

**Never truncate stored values.** Always use `toFixed(4)` for persistence, `toFixed(2)` only for UI display strings.
