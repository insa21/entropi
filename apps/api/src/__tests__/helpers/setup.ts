import { PrismaClient } from "@prisma/client";
import { EventStore } from "../../infrastructure/event-store";
import { Ledger } from "../../infrastructure/ledger";
import { StripeMock } from "../../infrastructure/stripe-mock";
import { ProjectionHandler } from "../../infrastructure/projection-handler";
import { OrderService } from "../../domain/order-service";
import { SettlementService } from "../../domain/settlement-service";

// =============================================================
// Test Helpers
//
// We use a real test database (set via TEST_DATABASE_URL) to
// ensure the OCC and ledger constraints behave exactly as in prod.
//
// Each test suite gets a fresh database state via beforeEach cleanup.
// =============================================================

const testDbUrl =
  process.env["TEST_DATABASE_URL"] ??
  process.env["DATABASE_URL"] ??
  "postgresql://entropi:entropi_dev_password@localhost:5432/entropi_test";

export function createTestPrisma(): PrismaClient {
  return new PrismaClient({
    datasources: { db: { url: testDbUrl } },
    log: [],
  });
}

export async function cleanDatabase(db: PrismaClient): Promise<void> {
  // Disable the append-only trigger temporarily so tests can clean up.
  // In tests we connect as the entropi user, but triggers require superuser
  // to disable. Instead, truncate via CASCADE which bypasses row-level triggers
  // (TRUNCATE does not fire row-level triggers in PostgreSQL).
  await db.$executeRawUnsafe(`TRUNCATE TABLE event_log, ledger_entry, order_projection, settlement_record RESTART IDENTITY CASCADE`);
}

export function createTestServices(db: PrismaClient) {
  const testEventStore = new EventStore(db);
  const testLedger = new Ledger(db);
  const testStripe = new StripeMock();
  const testProjectionHandler = new ProjectionHandler(db);

  const orderService = new OrderService(
    testEventStore,
    testLedger,
    testStripe,
    testProjectionHandler,
    db
  );

  const settlementService = new SettlementService(
    testEventStore,
    testLedger,
    testProjectionHandler,
    db
  );

  return {
    eventStore: testEventStore,
    ledger: testLedger,
    stripe: testStripe,
    projectionHandler: testProjectionHandler,
    orderService,
    settlementService,
  };
}

export function generateOrderId(): string {
  return `00000000-0000-4000-8000-${Date.now().toString(16).padStart(12, "0")}`;
}

export function generateCustomerId(): string {
  return `11111111-1111-4111-8111-${Math.random().toString(16).slice(2).padStart(12, "0")}`;
}
