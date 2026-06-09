-- CreateTable
CREATE TABLE "event_log" (
    "id" TEXT NOT NULL,
    "aggregateId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "version" INTEGER NOT NULL,
    "timestamp" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "idempotencyKey" TEXT,

    CONSTRAINT "event_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ledger_entry" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "account" TEXT NOT NULL,
    "debit" DECIMAL(18,4),
    "credit" DECIMAL(18,4),
    "timestamp" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ledger_entry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_projection" (
    "orderId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "amount" DECIMAL(18,4) NOT NULL,
    "paymentMethod" TEXT NOT NULL,
    "paymentStatus" TEXT NOT NULL DEFAULT 'pending',
    "feeAmount" DECIMAL(18,4),
    "payoutAmount" DECIMAL(18,4),
    "chargeId" TEXT,
    "settlementId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "lastEventType" TEXT,

    CONSTRAINT "order_projection_pkey" PRIMARY KEY ("orderId")
);

-- CreateTable
CREATE TABLE "settlement_record" (
    "id" TEXT NOT NULL,
    "settlementDate" DATE NOT NULL,
    "ordersSettled" INTEGER NOT NULL,
    "totalRevenue" DECIMAL(18,4) NOT NULL,
    "totalFees" DECIMAL(18,4) NOT NULL,
    "totalPayouts" DECIMAL(18,4) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "settlement_record_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "event_log_idempotencyKey_key" ON "event_log"("idempotencyKey");

-- CreateIndex
CREATE INDEX "event_log_aggregateId_version_idx" ON "event_log"("aggregateId", "version");

-- CreateIndex
CREATE INDEX "event_log_eventType_idx" ON "event_log"("eventType");

-- CreateIndex
CREATE INDEX "event_log_timestamp_idx" ON "event_log"("timestamp");

-- CreateIndex
CREATE UNIQUE INDEX "event_log_aggregateId_version_key" ON "event_log"("aggregateId", "version");

-- CreateIndex
CREATE INDEX "ledger_entry_orderId_idx" ON "ledger_entry"("orderId");

-- CreateIndex
CREATE INDEX "ledger_entry_account_idx" ON "ledger_entry"("account");

-- CreateIndex
CREATE INDEX "ledger_entry_timestamp_idx" ON "ledger_entry"("timestamp");

-- CreateIndex
CREATE INDEX "order_projection_paymentStatus_idx" ON "order_projection"("paymentStatus");

-- CreateIndex
CREATE INDEX "order_projection_createdAt_idx" ON "order_projection"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "settlement_record_settlementDate_key" ON "settlement_record"("settlementDate");
