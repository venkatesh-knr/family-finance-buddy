# Investments track: a holdings file, US ETFs, ICICI Direct

<!-- invariant-prefix: IV -->

**Approved by the owner, 26 December 2026. Parts A and C are built; B is not.** It is a track beside `docs/roadmap.md`: it
adds to the roadmap and removes nothing from v0.4 to v0.7. The boards are `HoldingsExport` and
`BrokerImportShareOrEtf` in `vibrant-canvas.html`. The decisions are in `docs/decisions.md`.

| Part | What | State |
| --- | --- | --- |
| A | A member downloads their own holdings as one file | built |
| C | US ETFs from INDmoney, one lot per purchase | built |
| B | ICICI Direct shares | on hold until the owner gives the file |

For all three: calculations in `src/domain`, Supabase calls in `src/repo`, tests first for every calculation, one
pull request each, and any migration applied by the owner. Nothing is estimated and nothing is matched by
guesswork. No US gains tax, no advice, and no link to any other app.

## What exists today

| Question | Finding | Where |
| --- | --- | --- |
| First-in-first-out lots still held | Built, with units and cost left in each lot | `src/domain/lots.ts` |
| Do purchases add up to what is held? | Built where a statement gives a count (`complete`, `short`, `over`); otherwise `unstated` | `src/domain/position.ts` |
| Household-owned holdings | Do not exist. Every holding belongs to one member; `visibility` says who sees it | `20260905120000_instrument_holding.sql` |
| Export recorded in the audit log | Built for the holdings file only; not for the backup or the report | `src/features/reports/runExport.ts` |
| AMFI code, exchange | Not stored. Funds are priced by ISIN | `supabase/functions/_shared/amfi.ts` |
| Gold ETFs and gold funds | Kind `gold` with a form, so they are told apart from physical gold | `gold.md` GD-I1 |
| INDmoney import | Neither of its files has a type column, so the member says which new tickers are ETFs | `src/features/holdings/brokerKinds.ts` |
| Same day, same price | One lot each for INDmoney; still merged for Zerodha | `planPosition`, `src/domain/broker/plan.ts` |
| Ticker lookup | By ISIN, else symbol or name within the currency | `findInstrument`, `src/repo/brokerImport.ts` |
| eCAS and shares | The import reads mutual fund folios only, not demat shares | `src/domain/ecas.ts` |

## Part A: the holdings file

A pure builder (`src/domain/export/holdingsFile.ts`), a read of the signed-in member's rows
(`src/repo/holdingsExport.ts`), a preview, a fresh authenticator code, one audit row, then the file saved by the
browser. The way in is **Export** beside Import on Holdings. The builder uses `matchFifo`, `openPosition` and
`historyOf`; there is no second FIFO.

### Version 1

One JSON file, `famfinast-holdings-YYYY-MM-DD.json`. Invented data:

```json
{
  "format": "famfinast-holdings",
  "version": 1,
  "exported_at": "2026-12-26T10:15:00+05:30",
  "holdings": [
    {
      "ref": "3f0c6c1e-0000-4000-8000-000000000001",
      "kind": "etf",
      "market": "US",
      "isin": null,
      "amfi_code": null,
      "ticker": "VOO",
      "exchange": null,
      "name": "Vanguard S&P 500 ETF",
      "currency": "USD",
      "quantity": "0.14412467",
      "latest_value": { "amount_minor": 8000, "date": "2026-12-24" },
      "purchases_complete": true,
      "incomplete_reason": null,
      "lots": [
        { "date": "2026-11-03", "quantity": "0.07214355", "cost_minor": 4000 },
        { "date": "2026-11-10", "quantity": "0.07198112", "cost_minor": 4000 }
      ]
    }
  ],
  "left_out": [{ "kind": "deposit", "reason": "Not a market investment" }]
}
```

`ref` is the holding's own id, so a holding has the same `ref` in every file. `kind` is `stock`, `mutual_fund` or
`etf`; `market` is `IN` or `US`. `latest_value` is the latest recorded value of the whole holding with its own date,
never recalculated, and null when there is none. AMFI code and exchange are null in version 1.

### Rules

**IV-I1 — The file holds the signed-in member's own holdings and no one else's.** Their private holdings are in it, and the preview says how many. The read filters by their own `member_id` and the builder checks again: a row belonging to anybody else refuses the whole file.

**IV-I2 — The file names nobody and no account.** No member or household name, account, folio or PAN number, broker name, spending, note, score or advice.

**IV-I3 — `lots` are the units still held, first in first out, and figures are exact.** A part-sold lot carries the units and cost left in it. Quantities are decimal text, never a JSON number; money is integer minor units in the holding's own currency. A lot with no recorded cost has `cost_minor: null`, never 0.

**IV-I4 — `purchases_complete` is false, with its reason, when the purchases do not account for the holding.** That is: a statement's count and the purchases disagree, a sale has no purchase, there are no purchases, or a gift, transfer or ESOP lot has no cost recorded. A bonus lot at nil cost is complete. A holding with purchases and no statement is complete, and the preview says "not checked against a statement". `quantity` is the count the app shows as held, even where the lots disagree.

**IV-I5 — Only active holdings with units held are listed, by kind.** `equity` is `stock`; `etf`, and gold in form `etf`, is `etf`; `mutual_fund`, and gold in form `fund`, is `mutual_fund`. Everything else has one `left_out` entry per holding, with its reason and no name. A holding sold down to nothing is in neither.

**IV-I6 — A fresh code, then the audit row, then the file.** If the row cannot be written there is no file. Nothing is uploaded.

**IV-I7 — The export is recorded by one security-definer function, `public.record_holdings_export`.** It records only the caller, in their own household, only with a second factor, and takes counts of rows: no figure and no name. The row is `entity` `holdings_export`, `action` `read`, the caller's `member_id`, `visibility` `personal`, so only that member can read it. Their activity reads "Exported your investments".

**IV-I8 — A contributor may download their own holdings file and is offered no other file** (`export-redesign.md` XR-I11).

## Part C: US ETFs from INDmoney

No migration is expected. A step between choosing the file and the preview asks which new tickers are ETFs
(`BrokerImportShareOrEtf`). A US ETF already recorded as a share is put right in Edit holding.

**IV-I9 — Each INDmoney purchase is its own lot, two alike on one day included.** The same file again, or an overlapping one, adds nothing. Zerodha's merging stays as it is.

**IV-I10 — The member says which new tickers are ETFs.** One is ticked beforehand only where INDmoney's own name for it has the word ETF. No list of ETFs is kept and nothing is looked up. A Zerodha holdings file says `ETF` in its Sector column, so that is recorded as an ETF without asking; a new ticker from a Zerodha tradewise file, which has no such column, is asked about when its ISIN begins `INF`.

**IV-I11 — An import never changes an instrument already recorded.** The preview says what differs and where to change it.

**IV-I12 — A stated count with a ninth decimal is rounded to 8 places, and the preview says so.** A purchase with more than 8 places is refused, with its row.

**IV-I13 — A ticker is matched within its currency,** so a US symbol and an Indian one never meet.

**Open, the owner's to decide:** `position.ts` still accepts a difference under 0.001 units. For a US holding that can
be a real purchase. Proposed: under 0.000001 units for a holding in dollars, and 0.001 as now in rupees. Not changed.

**The owner's to give:** INDmoney's trades file from the first purchase to today. Counts from the files already
checked: 31 trades became 31 lots; 4 of 34 stated quantities have 9 decimal places; the trades account for the
full quantity of 11 of the 34 holdings.

## Part B: ICICI Direct shares (on hold)

Not to be started, and its columns not guessed, until the owner gives the file with personal details removed: the
"All Transaction" report from the first purchase to today, and whether the demat account is with NSDL or CDSL. The
eCAS import reads no shares and a depository statement has no purchase price, so a broker import is needed.

Expected shape: a reader written from the real columns (`src/domain/broker/icici.ts`), a third source in the same
detect, read, plan, preview and confirm flow, a step where the member gives the ISIN for each ICICI code that has
none, and probably one migration to remember each confirmed code. To check in the file: brokerage and charges,
whether it starts at the first purchase, intraday trades, and splits, bonuses and mergers. Its matching board is
drawn when the file arrives.

## Real files

Real files go into the live app only after the v0.4 gate and after Part C, or US ETFs would be recorded as shares.
