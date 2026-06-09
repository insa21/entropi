import { Prisma, PrismaClient } from "@prisma/client";
import { DomainEvent } from "@entropi/shared";
import { VersionConflictError, OrderNotFoundError } from "@entropi/shared";
import { prisma as defaultPrisma } from "./database";

// =============================================================
// Event Store
//
// Architecture Decision: The event store is the canonical source
// of truth. All other state (OrderProjection, LedgerEntry) is
// derived by replaying events.
//
// Optimistic Concurrency Control:
// We rely on the UNIQUE(aggregateId, version) constraint. If two
// concurrent commands try to append version N, one will succeed
// and the other will get a unique constraint violation, which we
// catch and re-throw as VersionConflictError.
//
// The caller must:
//   1. Load current aggregate state (reading latest version)
//   2. Apply command → produce new event with version = current + 1
//   3. Call appendEvent() — if it throws VersionConflictError,
//      reload and retry.
// =============================================================

export interface AppendEventOptions {
  aggregateId: string;
  eventType: string;
  payload: Record<string, unknown>;
  version: number; // expected next version
  idempotencyKey?: string;
  tx?: Omit<PrismaClient, "$connect" | "$disconnect" | "$on" | "$transaction" | "$use" | "$extends">;
}

export interface StoredEvent {
  id: string;
  aggregateId: string;
  eventType: string;
  payload: Record<string, unknown>;
  version: number;
  timestamp: Date;
  idempotencyKey: string | null;
}

export class EventStore {
  constructor(private readonly db: PrismaClient = defaultPrisma) {}

  /**
   * Append a new event to the log.
   * Uses the UNIQUE(aggregateId, version) constraint for OCC.
   *
   * @throws VersionConflictError if another writer already appended this version
   * @throws Error if idempotencyKey collision with different content
   */
  async appendEvent(options: AppendEventOptions): Promise<StoredEvent> {
    const client = options.tx ?? this.db;

    try {
      const event = await (client as PrismaClient).eventLog.create({
        data: {
          aggregateId: options.aggregateId,
          eventType: options.eventType,
          payload: options.payload as Prisma.InputJsonValue,
          version: options.version,
          idempotencyKey: options.idempotencyKey ?? null,
        },
      });

      return this.mapToStoredEvent(event);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError) {
        // P2002 = Unique constraint violation
        if (err.code === "P2002") {
          const fields = (err.meta?.["target"] as string[]) ?? [];

          if (
            fields.includes("aggregate_id") &&
            fields.includes("version")
          ) {
            // Read the current version to give a helpful error
            const latest = await this.getLatestVersion(options.aggregateId);
            throw new VersionConflictError(
              options.aggregateId,
              options.version,
              latest
            );
          }

          // idempotencyKey collision — return the existing event
          if (fields.includes("idempotency_key") && options.idempotencyKey) {
            const existing = await (client as PrismaClient).eventLog.findUnique({
              where: { idempotencyKey: options.idempotencyKey },
            });
            if (existing) {
              return this.mapToStoredEvent(existing);
            }
          }
        }
      }
      throw err;
    }
  }

  /**
   * Load all events for an aggregate, ordered by version ascending.
   * This is used to reconstruct aggregate state from scratch (event replay).
   */
  async loadEvents(aggregateId: string): Promise<StoredEvent[]> {
    const events = await this.db.eventLog.findMany({
      where: { aggregateId },
      orderBy: { version: "asc" },
    });

    return events.map(this.mapToStoredEvent);
  }

  /**
   * Load events after a specific version (for incremental projection rebuild).
   */
  async loadEventsAfterVersion(
    aggregateId: string,
    afterVersion: number
  ): Promise<StoredEvent[]> {
    const events = await this.db.eventLog.findMany({
      where: {
        aggregateId,
        version: { gt: afterVersion },
      },
      orderBy: { version: "asc" },
    });

    return events.map(this.mapToStoredEvent);
  }

  /**
   * Get the latest version number for an aggregate.
   * Returns 0 if no events exist (new aggregate).
   */
  async getLatestVersion(aggregateId: string): Promise<number> {
    const latest = await this.db.eventLog.findFirst({
      where: { aggregateId },
      orderBy: { version: "desc" },
      select: { version: true },
    });
    return latest?.version ?? 0;
  }

  /**
   * Check if an event with the given idempotency key already exists.
   * Returns the existing event if found, null otherwise.
   */
  async findByIdempotencyKey(
    idempotencyKey: string
  ): Promise<StoredEvent | null> {
    const event = await this.db.eventLog.findUnique({
      where: { idempotencyKey },
    });
    return event ? this.mapToStoredEvent(event) : null;
  }

  /**
   * Load all events for a given event type (for settlement processing).
   */
  async loadEventsByType(
    eventType: string,
    options?: { since?: Date; until?: Date }
  ): Promise<StoredEvent[]> {
    const events = await this.db.eventLog.findMany({
      where: {
        eventType,
        timestamp: {
          ...(options?.since && { gte: options.since }),
          ...(options?.until && { lte: options.until }),
        },
      },
      orderBy: { timestamp: "asc" },
    });

    return events.map(this.mapToStoredEvent);
  }

  /**
   * Replay all events for an aggregate to reconstruct DomainEvents.
   */
  async replayAggregate(aggregateId: string): Promise<DomainEvent[]> {
    const events = await this.loadEvents(aggregateId);
    return events.map((e) => ({
      aggregateId: e.aggregateId,
      eventType: e.eventType as DomainEvent["eventType"],
      version: e.version,
      timestamp: e.timestamp.toISOString(),
      payload: e.payload,
      metadata: (e.payload as Record<string, unknown>)["metadata"] as DomainEvent["metadata"],
    })) as DomainEvent[];
  }

  private mapToStoredEvent(event: {
    id: string;
    aggregateId: string;
    eventType: string;
    payload: Prisma.JsonValue;
    version: number;
    timestamp: Date;
    idempotencyKey: string | null;
  }): StoredEvent {
    return {
      id: event.id,
      aggregateId: event.aggregateId,
      eventType: event.eventType,
      payload: event.payload as Record<string, unknown>,
      version: event.version,
      timestamp: event.timestamp,
      idempotencyKey: event.idempotencyKey,
    };
  }
}

export const eventStore = new EventStore();
