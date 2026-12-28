# TiltCheck testing: what actually runs

Audit Dec 28, 2026, against main `677b880` (PR #28 merge). Purpose: as
features land, know which tests execute on every PR and which only
typecheck, so a green check is never read as more proof than it is.

## Executed in CI on every PR and push to main

`.github/workflows/ci.yml`, job `verify`:

1. `pnpm run typecheck` (all workspace packages, see below)
2. `node --check ./scripts/src/deployment-smoke.mjs` (syntax only)
3. `pnpm --filter @workspace/edgeboard run test` (vitest, executed)
4. `pnpm run build`

Edgeboard suite at audit time: 35 test files under
`artifacts/edgeboard/src/**/__tests__/`, including pass counts, correction
composer, demo cast, demo profit de-emphasis, no-Richest surface guard,
landing Draft A, share preview, derivation math, delete warning, recap
tape and highlights, workspace demo. This is the suite that proves UI
trust rules on every change. New trust rules should land here first when
they can be expressed at UI or pure-function level.

## Typechecked in CI, not executed

- `artifacts/api-server`: 46 integration test files under
  `src/__tests__/` (privacy allowlist wave 2, privacy scoping, integrity
  and ever-settled lock, passes, benchmarking, settlement, crews,
  leaderboard, narrative, billing, deletion, and more). The package
  tsconfig includes all of `src`, so every test file typechecks in CI.
  They do not execute in CI: the suite hits a real Postgres, two files
  wipe whole tables for a deterministic world, and
  `src/__tests__/global-setup.ts` serializes whole-suite runs with a
  Postgres advisory lock. Running it against anything but a dedicated
  disposable database would destroy data. CI says this plainly in a
  comment at the bottom of `ci.yml`.
- `lib/odds` and `lib/weeks`: 3 test files with `vitest run` scripts.
  Typechecked via `tsc --build` references. Not executed in CI because
  no CI step runs them.
- Edgeboard `.test.ts` files are excluded from the edgeboard tsconfig
  (`**/*.test.ts`), so they are executed but not typechecked.
  `.test.tsx` files are both typechecked and executed. Prefer `.tsx`
  for new edgeboard tests that carry fixtures, so fixture drift fails
  typecheck too.

## The workflows-permission blocker

Adding a CI job that executes the API suite needs an edit to
`.github/workflows/ci.yml`. The Muse GitHub App installation does not
hold the `workflows` permission, so pushes touching that file are
rejected with 403 (confirmed twice, Dec 27, 2026). Until that changes,
no agent push can add the job. Options, in order:

1. Daniel grants the workflows permission to the GitHub App
   installation, then the staged job below lands by normal PR.
2. Daniel pastes the job into `ci.yml` himself in the GitHub web UI
   (one paste, no local checkout needed), then agents maintain tests
   inside it.
3. Until either happens, API-suite execution stays a manual,
   dedicated-database activity, and every PR report must keep saying
   "API tests typechecked, not executed" instead of implying coverage.

## Staged CI job for executed API tests (paste-ready)

Add as a second job in `.github/workflows/ci.yml`. It uses an ephemeral
Postgres service container, so table wipes are safe and no production
or dev database is ever touched. Schema comes from the same
non-interactive ensure-schema path production startup uses, plus the
drizzle schema push against the empty service database.

```yaml
  api-tests:
    name: API integration tests (dedicated Postgres)
    runs-on: ubuntu-latest
    timeout-minutes: 20
    services:
      postgres:
        image: postgres:17
        env:
          POSTGRES_USER: tiltcheck_test
          POSTGRES_PASSWORD: tiltcheck_test
          POSTGRES_DB: tiltcheck_test
        ports:
          - 5432:5432
        options: >-
          --health-cmd "pg_isready -U tiltcheck_test"
          --health-interval 5s
          --health-timeout 5s
          --health-retries 10
    env:
      DATABASE_URL: postgres://tiltcheck_test:tiltcheck_test@localhost:5432/tiltcheck_test
    steps:
      - name: Checkout
        uses: actions/checkout@v4
      - name: Enable pnpm
        uses: pnpm/action-setup@v4
        with:
          run_install: false
      - name: Set up Node
        uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: pnpm
      - name: Install dependencies
        run: pnpm install --frozen-lockfile
      - name: Apply schema to the disposable database
        run: pnpm --filter @workspace/db run push-force
      - name: Run API integration tests
        run: pnpm --filter @workspace/api-server run test
      - name: Run lib unit tests
        run: pnpm --filter @workspace/odds --filter @workspace/weeks run test
```

Before first enable, verify against the repo at that time: the
`@workspace/db` push script name and whether it is non-interactive
against an empty database, any env vars the API tests require beyond
`DATABASE_URL` (Clerk test keys are faked in-suite at audit time, but
recheck), and that no test reaches an external network service. First
run is expected to surface real failures from months of typecheck-only
drift; that is the point. Fix forward in the open, do not delete tests
to get green.

## Rules for new features

- Every trust rule (privacy, lock, pass, derivation, demo honesty,
  amounts hidden, process brag) lands with at least one executed test.
  UI or pure-function level in edgeboard counts today; API level counts
  only once the job above is live, and until then the PR says so.
- Fixtures use the live-flag figures where a bug was found live, so
  absence assertions are not vacuous.
- A test that only typechecks is a compile check, not coverage. Reports
  name executed, typechecked-only, and untested separately.
