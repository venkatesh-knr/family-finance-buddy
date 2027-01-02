# States and accessibility checklist

<!-- Slice 4.9 of docs/roadmap.md. A working list, not a specification: it carries no invariant IDs. -->

For every screen: what a person sees while it is **loading**, when there is **nothing yet** (empty), when it
**fails** (error), when it **works** (success), and when they **may not** (permission denied); and for every chart,
its **text alternative**. The gaps found are the work list; each is fixed as its own small PR, and a fixed gap is
struck through with the PR.

**How this was made, so it is not believed beyond what it is.** Each cell was read from the code (the file and line
are cited), on 11 December 2026, at `v0.3.0` plus the v0.4 slices. **Nothing was driven by hand and nothing was
tried with a screen reader.** A cell that says *not found* means the code was searched and no handling was found,
which may mean the state cannot occur on that screen; the note says which. The owner's tests on a real Android and a
real iOS phone are slice 4.9's other half and are not recorded here.

## The shared pieces

| Piece | What it does | Gap |
|---|---|---|
| Loading | `<p className="note">Loading…</p>`, repeated in ten screens | It is a plain paragraph with no `role="status"`, so a screen reader is not told the page is waiting and then not told it arrived. **Gap L1, done in #282.** |
| Error | `Problem` in `src/ui/primitives.tsx:944`: `role="alert"`, the `!` mark as well as the colour | None. It names the cause on each screen. |
| Caveat, absence | `Notice`, `Caveat`, `Absent`: a sentence always visible, the reasons folded | None found. |
| Permission | There is no shared piece. Each screen says in a note what the role cannot do ("Your role in this household is …, which can read but not record") | Worded differently on each; not a gap in itself, see P1. |

## Screens

`·` = handled, with where. *not found* = searched for and absent.

| Screen | Loading | Empty | Error | Permission denied | Gap |
|---|---|---|---|---|---|
| Overview | `OverviewScreen.tsx:390` | no holdings, `:709`; no net worth, the `Absent` at `:522` | `Problem`, `:395`, `:474` | closing a month is owner and partner only, `:314`; others reach Summary | L1 |
| Money | `ledger.moneyStatus` and the `reading` state, `MoneyScreen.tsx:95` to `:103` | *not found* | `failed`, `:103` | `canRecord` and `mayState`, `:113`, `:131`; the accounts nudge | E1 |
| Expenses | `ExpensesScreen.tsx:93` | *not found* | `Problem`, `:104` | the role note, `:119`; a contributor's comparison, `:128` | L1, E1 |
| Holdings | `HoldingsScreen.tsx:283` | "You hold nothing of your own here", `:453`; "nothing valued yet", `HoldingsList.tsx:148` | `Problem`, `:287` | `canWrite`, `:293`; typing a rate is owner and partner, `:329` | L1 |
| Holding detail | not checked | not checked | not checked | not checked | C1 |
| Property | `PropertyScreen.tsx:28` | `:116` | `Problem`, `:31` | `canRecord` and per-member editing, `:34`, `:35` | L1 |
| Plan (FIRE) | `PlanScreen.tsx:113` | "Not set up yet", `:303`; "None yet", `:508` | `Problem`, `:115` | the role note, `:147`; `canPlan` | L1 |
| Tax | `TaxScreen.tsx:137` | not checked | `Problem`, `:142`; rules that did not load say so, `:214` | a contributor reads only their own, `:148` | L1, E2 |
| Insurance | `InsuranceScreen.tsx:59` | "No policies recorded yet", `PolicyList.tsx:109` | `Problem`, `:64`, `:88` | `canPlan`, `:29` | L1 |
| Calendar | `CalendarScreen.tsx:65` | "Nothing due", `:118`, `:134` | `Problem` for dates that could not be read, `:86` | private events: board `CalendarPrivacy`; not checked in code | L1, P2 |
| Reports | *not found*; the screen is forms, so possibly none is needed | n/a | `Problem`, `:145` | not checked: who may export, who may upload | R1 |
| Profile | `ProfileScreen.tsx:217` (the authenticator row) | "Nothing recorded yet", `:296` | `Problem`, `:155`; "Could not be read", `:196` | n/a | none |
| Settings | *not found*; the rate list says a failed load differs from an empty one, `SettingsScreen.tsx:87` | n/a | `Problem`, `:433` | not checked: rate typing is owner and partner | S1 |
| Summary | `SummaryScreen.tsx:91`, `:119`, `:167` | "Nothing shared was spent", `:121`; "Nothing shared has been valued yet", `:169` | `Problem`, `:117`, `:165` | this screen is the contributor's and the viewer's answer, `:110` | L1 |
| More | not checked | n/a | not checked | the glance withholds figures it cannot honestly show, `MoreScreen.tsx:140` | C2 |
| Home page (signed out) | n/a: reads nothing | n/a: its content is fixed | n/a: reads nothing | n/a | `home-page.md`, roadmap 4.19. “Starting…” shows while its chunk arrives. |
| Sign-in | the button's busy state; not checked for a screen reader | n/a | `Problem`, `:100`, `:203`, `:247`, `:384` | n/a | S2 |

## Charts

Every chart read has a text alternative: a sentence in `aria-label` on an `role="img"` element, naming the figures.
That is the minimum, and it is the whole of it.

| Chart | Alternative | Gap |
|---|---|---|
| Allocation donut | `role="img"`, "Allocation of what is valued, in {currency}: {words}", `AllocationDonut.tsx:55` | none |
| Assets over time | `role="img"` with a label, `AssetsOverTime.tsx:122` | A1: the label is one sentence for twelve months; the months with a gap are the interesting part, and need checking that they are named |
| Independence progress | `role="img"`, "{n} per cent of today's target", `FireReadout.tsx:426` | none |
| Independence projection | `role="img"`, `FireReadout.tsx:518` | A1 (the same question) |
| Budget bar | "{n} percent of the plan spent, {m} percent of the month gone", `budgetView.tsx:419` | none |
| Home page calculator | `role="img"`, the starting age and where savings meet the amount needed, `Calculator.tsx` | none |
| Home page sample charts | Hidden from a screen reader: the figures are written beside each, `SampleApp.tsx` | none |

## The gaps, in the order worth fixing

| Id | Gap | Size of the fix |
|---|---|---|
| ~~**L1**~~ | ~~Loading is announced to no one. Make it one shared piece with `role="status"`, and use it in the ten screens.~~ **Done in #282:** one `Loading` with `role="status"` in 16 files. | Small in lines, but it touches `src/ui/primitives.tsx` and ten screens, so by the project's own rule it is considerable and needs the full e2e run. |
| ~~**E1**~~ | ~~Money and Expenses have no empty state found.~~ **Not a gap** (read again 31 December 2026): the Recent list says "Nothing recorded yet" and what to do (`RecentList.tsx`). | None. |
| ~~**E2**~~ | ~~Tax has no empty state found for a member with no sales.~~ **Not a gap:** "Nothing was sold by … in this tax year" (`SalesCard.tsx`). | None. |
| ~~**P2**~~ | ~~Calendar, Reports and Settings: the permission-denied wording is unchecked.~~ **Not a gap:** a contributor and a viewer have no Reports screen (XR-I11); Settings leaves out the backup row (XR-I11); Calendar lists what the policies return. | None. |
| ~~**R1, S1**~~ | ~~Reports and Settings show no loading state.~~ Reports reads nothing before it shows, so needs none. **Settings fixed:** it said no rate was recorded before the rates had been read, and now says it is reading them. Tried with the rates held back in a browser test. | Done. |
| ~~**C1, C2**~~ | ~~Holding detail and More were not read.~~ **Read, no gap:** a failed PPF or gold read says so, a holding not in the list says "Not here", and More shows a row's purpose until it has a figure. | None. |
| **S2** | Sign-in: confirm the busy state is announced and that focus moves to the error. The error is `role="alert"`; the busy state is only the button's label. | Check with a screen reader, with the owner's phone tests. |
| **A1** | The two time-series charts have one-sentence alternatives. A table behind a disclosure ("show the figures") would serve a screen-reader user and a sighted one equally. | Medium; needs a board, since it adds something to the screen. |
| **P1** | Permission-denied wording differs per screen. | A decision for the owner: leave it, or one sentence everywhere. |

## Owner's tests, on a real phone (not done)

For each of Android and iOS, in a browser and as the installed web app: sign in; turn text size to its largest
and open every screen in the table; rotate; go offline and open one; turn on the system's reduced motion; use
the screen reader on Overview and Money. Note here what broke, with the device and the version.
