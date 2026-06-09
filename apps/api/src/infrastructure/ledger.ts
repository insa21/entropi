import { Prisma, PrismaClient } from "@prisma/client";
import { Decimal } from "decimal.js";
import { LedgerImbalanceError } from "@entropi/shared";
import { prisma as defaultPrisma } from "./database";

// =============================================================
// Ledger — Double-Entry Accounting Implementation
//
// Architecture Decision: Double-entry accounting ensures the
// invariant that SUM(debits) - SUM(credits) = 0 for any order.
// This catches bugs that single-entry systems would silently hide.
//
// Every financial movement is recorded as two rows:
//   - One with a debit (money flows OUT of account)
//   - One with a credit (money flows INTO account)
//
// Example: Order created for $100
//   DEBIT  order_balance    100.0000  ← customer owes
//   CREDIT order_pending    100.0000  ← we expect to receive
//
// The XOR constraint (debit IS NULL XOR credit IS NULL) is enforced
// at the DB level so no application bug can corrupt the ledger.
// =============================================================

export type LedgerAccountName =
  | "order_balance"
  | "order_pending"
  | "payment_received"
  | "fees_owed"
  | "seller_payout";

export interface LedgerPostingLine {
  account: LedgerAccountName;
  debit?: string | null;
  credit?: string | null;
}

export interface LedgerPostingResult {
  entries: Array<{
    id: string;
    orderId: string;
    account: string;
    debit: string | null;
    credit: string | null;
    timestamp: Date;
  }>;
}

type PrismaTransactionClient = Omit<
  PrismaClient,
  "$connect" | "$disconnect" | "$on" | "$transaction" | "$use" | "$extends"
>;

export class Ledger {
  constructor(private readonly db: PrismaClient = defaultPrisma) {}

  /**
   * Post a set of ledger lines for an order.
   * All lines are inserted atomically within the provided transaction.
   *
   * Validates that the posting is balanced (sum(debits) = sum(credits))
   * before inserting. This is a pre-condition validation; the DB CHECK
   * constraint is the authoritative enforcement.
   */
  async post(
    orderId: string,
    lines: LedgerPostingLine[],
    tx?: PrismaTransactionClient
  ): Promise<LedgerPostingResult> {
    const client = tx ?? this.db;

    // Validate balance of this posting batch
    this.validatePostingBalance(lines);

    const entries = await Promise.all(
      lines.map((line) =>
        (client as PrismaClient).ledgerEntry.create({
          data: {
            orderId,
            account: line.account,
            debit: line.debit ? new Prisma.Decimal(line.debit) : null,
            credit: line.credit ? new Prisma.Decimal(line.credit) : null,
          },
        })
      )
    );

    return {
      entries: entries.map((e) => ({
        id: e.id,
        orderId: e.orderId,
        account: e.account,
        debit: e.debit?.toFixed(4) ?? null,
        credit: e.credit?.toFixed(4) ?? null,
        timestamp: e.timestamp,
      })),
    };
  }

  /**
   * Verify that the ledger is balanced for a given order.
   *
   * SUM(debits) - SUM(credits) must equal 0.
   *
   * @throws LedgerImbalanceError if balance ≠ 0
   */
  async verifyLedgerBalance(orderId: string): Promise<{ balanced: boolean; net: string }> {
    const entries = await this.db.ledgerEntry.findMany({
      where: { orderId },
    });

    if (entries.length === 0) {
      return { balanced: true, net: "0.0000" };
    }

    let net = new Decimal(0);

    for (const entry of entries) {
      if (entry.debit) {
        net = net.plus(new Decimal(entry.debit.toString()));
      }
      if (entry.credit) {
        net = net.minus(new Decimal(entry.credit.toString()));
      }
    }

    const netStr = net.toFixed(4);

    if (!net.isZero()) {
      throw new LedgerImbalanceError(orderId, netStr);
    }

    return { balanced: true, net: netStr };
  }

  /**
   * Get all ledger entries for an order, ordered by timestamp.
   */
  async getEntriesForOrder(orderId: string): Promise<
    Array<{
      id: string;
      orderId: string;
      account: string;
      debit: string | null;
      credit: string | null;
      timestamp: Date;
      runningBalance: string;
    }>
  > {
    const entries = await this.db.ledgerEntry.findMany({
      where: { orderId },
      orderBy: { timestamp: "asc" },
    });

    let running = new Decimal(0);

    return entries.map((e) => {
      if (e.debit) {
        running = running.plus(new Decimal(e.debit.toString()));
      }
      if (e.credit) {
        running = running.minus(new Decimal(e.credit.toString()));
      }

      return {
        id: e.id,
        orderId: e.orderId,
        account: e.account,
        debit: e.debit?.toFixed(4) ?? null,
        credit: e.credit?.toFixed(4) ?? null,
        timestamp: e.timestamp,
        runningBalance: running.toFixed(4),
      };
    });
  }

  /**
   * Get aggregated totals for settlement reporting.
   */
  async getSettlementTotals(since?: Date, until?: Date): Promise<{
    totalRevenue: string;
    totalFees: string;
    totalPayouts: string;
  }> {
    const whereClause = {
      timestamp: {
        ...(since && { gte: since }),
        ...(until && { lte: until }),
      },
    };

    const [revenue, fees, payouts] = await Promise.all([
      this.db.ledgerEntry.aggregate({
        where: { account: "payment_received", debit: { not: null }, ...whereClause },
        _sum: { debit: true },
      }),
      this.db.ledgerEntry.aggregate({
        where: { account: "fees_owed", debit: { not: null }, ...whereClause },
        _sum: { debit: true },
      }),
      this.db.ledgerEntry.aggregate({
        where: { account: "seller_payout", debit: { not: null }, ...whereClause },
        _sum: { debit: true },
      }),
    ]);

    return {
      totalRevenue: new Decimal(revenue._sum.debit?.toString() ?? "0").toFixed(4),
      totalFees: new Decimal(fees._sum.debit?.toString() ?? "0").toFixed(4),
      totalPayouts: new Decimal(payouts._sum.debit?.toString() ?? "0").toFixed(4),
    };
  }

  /**
   * Validate that a set of posting lines is internally balanced.
   * sum(debits) must equal sum(credits) in the batch.
   */
  private validatePostingBalance(lines: LedgerPostingLine[]): void {
    let debits = new Decimal(0);
    let credits = new Decimal(0);

    for (const line of lines) {
      if (line.debit && line.credit) {
        throw new Error(
          `Ledger line for account ${line.account} has both debit and credit set`
        );
      }
      if (!line.debit && !line.credit) {
        throw new Error(
          `Ledger line for account ${line.account} has neither debit nor credit set`
        );
      }
      if (line.debit) debits = debits.plus(new Decimal(line.debit));
      if (line.credit) credits = credits.plus(new Decimal(line.credit));
    }

    if (!debits.equals(credits)) {
      throw new Error(
        `Ledger posting is not balanced: debits=${debits.toFixed(4)}, credits=${credits.toFixed(4)}`
      );
    }
  }
}

export const ledger = new Ledger();
