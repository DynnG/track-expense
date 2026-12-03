# Monthly balance carryover and tracking dates

Implemented and validated locally on 2026-12-03. Production records were not read or changed. No deployment or signed APK build was performed for this change.

## Root causes

The monthly API calculated `balance` from income minus expenses within the selected month. Its six-month trend query could not establish a lifetime opening balance. Both dashboards displayed that period-only net amount as the money remaining.

Daily reports generated seven calendar dates unconditionally. Date controls used a global year limit rather than the user's earliest financial record. Reports, dated transaction pagination and CSV exports did not share a tracking-date boundary.

## Financial source of truth

The server derives an opening balance with a user-scoped SQL sum of all earlier income minus all earlier expenses, including transactions older than the chart window. It then calculates:

```
opening_balance = all income before the period - all expenses before the period
available_balance = opening_balance + period income
closing_balance = available_balance - period expenses
net_change = period income - period expenses
```

The monthly `balance` field now means closing/remaining balance. `net_change` preserves the period-only calculation explicitly. Daily `balance` remains the day's net change for compatibility, with separate opening, available and closing fields. Income/expense charts and budget spending stay scoped to the selected month. Carryover does not enter transaction lists or CSVs as new income.

No generated carryover transaction, monthly snapshot, client-side write or scheduled rollover is used. Repeated reads, login, application restart and month switching cannot duplicate carryover. Empty months retain the cumulative balance, negative balances are carried unchanged, and historical edits/deletions recalculate later periods. Server monetary arithmetic remains decimal.

## Tracking range

The schema has no explicit tracking-start setting. The first valid, positive financial record belonging to the current user establishes tracking start; malformed legacy dates are skipped for this purpose. A future-only ledger has no completed reporting range yet. Today is computed in `Asia/Manila`, including at UTC/Manila date boundaries.

`GET /api/v1/reports/range` returns tracking start, today and usable start/end dates; an optional month intersects those bounds with the selected month. Monthly `days` includes every eligible calendar day, including days without transactions. Daily trends include at most seven days, clamped to tracking start and today. A selection before tracking, in the future, or without records returns an explicit empty state with no invented daily rows or previous-day comparison. Dated transaction pagination and daily/monthly CSV exports apply the same boundaries. Ordinary monthly transaction history remains available for correcting stored records, including future-dated records.

Web and Expo date controls disable navigation before tracking start or beyond today. Empty and first-day reports handle absent comparisons safely. After transaction mutations, existing report/list query invalidation recomputes range metadata as well as totals; an earlier date can therefore become valid when a historical transaction is added, or cease to be valid when the earliest record is removed.

## Existing manual carryovers require review

Actual historical intent cannot be inferred from amounts or labels. Income descriptions mentioning carryover, opening/remaining balance, leftovers or a previous month are flagged for the owner to inspect. Reports return a count, total and at most 20 matching records, scoped to that user and period. The UI warns that these entries remain included as recorded and may duplicate money already carried forward. A general note also covers manual entries whose descriptions contain no recognizable clue.

No entry is automatically deleted, excluded or reclassified. If an old entry was only money brought forward, the owner must confirm that fact and correct it using the existing transaction editor. Legitimate new allowances must remain income. Until ambiguous entries are reviewed, the derived balance faithfully includes those recorded amounts and may remain overstated. This task did not inspect the production ledger and makes no claim about how many real entries need correction.

## Schema and compatibility

No tables, columns, constraints or database migrations were changed. Existing transaction IDs, amounts, dates, ownership and authentication rules are retained. The API adds range/balance/review fields. Clients must be released together with this backend: the updated daily API can return `previous: null`, and older installed APKs assumed an object there. The updated website and Android sources handle it. No new APK or live deployment is claimed here.

## Files changed for this task

| Area | Files |
| --- | --- |
| Server calculations, range, pagination and exports | `backend/app.py` |
| Server regressions | `backend/test_balance_carryover.py`, `backend/test_api.py`, `backend/test_daily_reports.py` |
| Shared date guard and its regressions | `shared/reportDate.ts`, `src/reportDate.test.ts` |
| API contracts | `src/types.ts` |
| Web balance summaries and date/report UI | `src/BalanceSummary.tsx`, `src/App.tsx`, `src/DailyReports.tsx`, `src/styles.css` |
| Native shared balance summary and bounded date controls | `mobile/src/BalanceSummary.tsx`, `mobile/src/DailyReportControls.tsx` |
| Native dashboard, monthly history and daily report screens | `mobile/src/app/(tabs)/dashboard.tsx`, `mobile/src/app/(tabs)/transactions.tsx`, `mobile/src/app/(tabs)/reports.tsx` |
| Implementation report | `docs/BALANCE-CARRYOVER.md` |

Pre-existing working-tree edits to authentication, sessions, UI and CI were preserved and are not claimed as part of this change.

## Validation

- Backend: **27 tests passed**. Includes positive/zero/negative balances, allowance received later, consecutive empty months, December–January, historical expense edit/delete, historical income amount/date change, repeated reads/login/month switching, history beyond six months, exact centavos, per-user isolation and warning-only manual carryovers.
- Range regressions: first-day and empty account behavior, November 15 tracking start, October empty month, zero-spending days, December full month, January capped at today, future-only records, future exports/pagination, malformed legacy start dates and Manila midnight/month transition.
- Web/shared/mobile unit tests: **19 passed**, excluding temporary release copies.
- Web production build, native TypeScript and native lint passed. Android Metro export compiled successfully.
- Isolated web preview verified the exact November/December example, daily retained balance, and navigation stopping at the first tracking day. Screenshots use disposable local test data, not production financial records.
- The actual Expo screens were checked through their browser renderer against the isolated API: Dashboard and History both showed the same opening/available/remaining balances, the first report included only the first valid date, and an earlier date selection was rejected. This does not substitute for native Android calendar/device verification.

Physical Android installation remains unverified. Release requires a coordinated backend/web deployment and an updated signed Android APK; the previous APK download remains the previous version.
