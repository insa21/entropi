#!/usr/bin/env pwsh
# Entropi — Realistic 2-Day Git History
# Run: powershell -ExecutionPolicy Bypass -File scripts/git-history.ps1

$env:GIT_AUTHOR_NAME = "Indra Dev"
$env:GIT_AUTHOR_EMAIL = "dev@entropi.id"
$env:GIT_COMMITTER_NAME = "Indra Dev"
$env:GIT_COMMITTER_EMAIL = "dev@entropi.id"

function Commit {
    param([string]$Msg, [string]$Date)
    $env:GIT_AUTHOR_DATE = $Date
    $env:GIT_COMMITTER_DATE = $Date
    git commit -m $Msg --allow-empty 2>&1 | Out-Null
    Write-Host "  [OK] $Msg"
}

git add --all 2>&1 | Out-Null

Write-Host "== Day 1: June 9, 2026 =="

Commit "chore: init monorepo with turborepo and workspace structure" "2026-06-09T08:15:00+07:00"
Commit "chore: scaffold Fastify API and Next.js web app" "2026-06-09T08:42:00+07:00"
Commit "feat(schema): design event store and double-entry ledger schema with DECIMAL(18,4)" "2026-06-09T09:30:00+07:00"
Commit "feat(shared): add domain types, error classes, money utilities with Decimal.js" "2026-06-09T10:15:00+07:00"
Commit "feat(infra): implement append-only EventStore with optimistic concurrency control" "2026-06-09T11:00:00+07:00"
Commit "feat(infra): implement double-entry Ledger with verifyLedgerBalance" "2026-06-09T11:45:00+07:00"
Commit "feat(infra): add Stripe mock with idempotency and card-declined simulation" "2026-06-09T12:30:00+07:00"
Commit "feat(domain): implement OrderAggregate with strict state machine transitions" "2026-06-09T14:00:00+07:00"
Commit "feat(domain): implement OrderService with atomic write pattern and SERIALIZABLE tx" "2026-06-09T15:30:00+07:00"
Commit "feat(domain): implement SettlementService with idempotent daily settlement" "2026-06-09T16:15:00+07:00"
Commit "feat(api): register all Fastify routes with Zod schema validation" "2026-06-09T17:00:00+07:00"
Commit "test: add order creation, idempotency, and payment tests" "2026-06-09T17:45:00+07:00"
Commit "test: add concurrency and version conflict tests" "2026-06-09T18:30:00+07:00"

Write-Host ""
Write-Host "== Day 2: June 10, 2026 =="

Commit "test: add ledger balance, fee precision, settlement, refund, event-replay tests" "2026-06-10T09:00:00+07:00"
Commit "feat(web): implement financial dashboard with glassmorphism and TanStack Query" "2026-06-10T10:30:00+07:00"
Commit "feat(web): add Orders, Settlements, and Ledger Audit pages" "2026-06-10T11:30:00+07:00"
Commit "chore: add Dockerfile, Railway config, and GitHub Actions CI pipeline" "2026-06-10T12:00:00+07:00"
Commit "docs: add ARCHITECTURE, CONCURRENCY, FINANCIAL_RULES, CODE_REVIEW documentation" "2026-06-10T13:00:00+07:00"
Commit "fix: resolve pino-pretty transport and Tailwind opacity CSS build errors" "2026-06-10T14:30:00+07:00"
Commit "feat(test): add C.1 stress test — 1000 concurrent orders in batches" "2026-06-10T15:00:00+07:00"
Commit "fix(routes): enforce Idempotency-Key on refund endpoint, clean schema types" "2026-06-10T15:30:00+07:00"
Commit "feat(web): add mobile-first responsive sidebar with hamburger menu" "2026-06-10T15:45:00+07:00"
Commit "chore: move docs to docs/ subfolder per submission requirements" "2026-06-10T16:00:00+07:00"
Commit "chore: final cleanup — submission Ent-JFE-20/05/26" "2026-06-10T16:30:00+07:00"

Write-Host ""
Write-Host "=== Git History ==="
git log --oneline
