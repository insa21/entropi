-- =============================================================
-- Entropi — Post-migrate constraints
-- Safe to re-run (checks before adding)
-- =============================================================

-- XOR constraint: exactly one of debit/credit non-null
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'debit_xor_credit' AND conrelid = 'ledger_entry'::regclass
  ) THEN
    ALTER TABLE ledger_entry
      ADD CONSTRAINT debit_xor_credit
      CHECK (
        (debit IS NOT NULL AND credit IS NULL) OR
        (debit IS NULL AND credit IS NOT NULL)
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'debit_positive' AND conrelid = 'ledger_entry'::regclass
  ) THEN
    ALTER TABLE ledger_entry
      ADD CONSTRAINT debit_positive
      CHECK (debit IS NULL OR debit > 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'credit_positive' AND conrelid = 'ledger_entry'::regclass
  ) THEN
    ALTER TABLE ledger_entry
      ADD CONSTRAINT credit_positive
      CHECK (credit IS NULL OR credit > 0);
  END IF;
END;
$$;

-- Append-only trigger function
CREATE OR REPLACE FUNCTION prevent_event_log_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'event_log is append-only: % operations are not permitted', TG_OP;
END;
$$ LANGUAGE plpgsql;

-- Append-only triggers (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'event_log_no_update') THEN
    CREATE TRIGGER event_log_no_update
      BEFORE UPDATE ON event_log
      FOR EACH ROW EXECUTE FUNCTION prevent_event_log_mutation();
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'event_log_no_delete') THEN
    CREATE TRIGGER event_log_no_delete
      BEFORE DELETE ON event_log
      FOR EACH ROW EXECUTE FUNCTION prevent_event_log_mutation();
  END IF;
END;
$$;

-- Covering indexes (camelCase — matching Prisma output)
CREATE INDEX IF NOT EXISTS idx_event_log_aggregate_version
  ON event_log ("aggregateId", version);

CREATE INDEX IF NOT EXISTS idx_event_log_event_type
  ON event_log ("eventType");

CREATE INDEX IF NOT EXISTS idx_ledger_order_id
  ON ledger_entry ("orderId");

CREATE INDEX IF NOT EXISTS idx_order_projection_status
  ON order_projection ("paymentStatus");

CREATE INDEX IF NOT EXISTS idx_order_projection_settlement
  ON order_projection ("settlementId");
