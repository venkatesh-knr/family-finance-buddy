# Family Finance Buddy — design tokens

Extracted from the prototype. This is the source of truth for colour, type and spacing
across all three shells (web, Tauri desktop, Capacitor mobile). Everything renders from
these tokens — no component may hardcode a colour.

---

## 1. Colour

Three theme states: `light` (bare `:root`), `dark` via `prefers-color-scheme`, and an
explicit `[data-theme]` override so a manual toggle wins in both directions.

**The names do not change; the values do.** `--brass` is now a gold, `--teal` an
emerald, `--indigo` a periwinkle. Renaming them would mean touching every component
that spends them, for no gain — the point of a token is that its meaning is stable
while its colour is not. Only genuinely new ideas get new names, and there are six:
`--surface-lift`, `--lift-edge`, `--shadow-lift`, `--gutter`, `--inset` and `--radius-panel`.

```css
:root{                                    /* Linen: the light theme, chosen 17 November 2026 */
  /* surfaces */
  --bg:#F1ECE1;          /* page ground: linen */
  --surface:#FFFDF8;     /* soft panels, header, bar: warm off-white, never #FFFFFF */
  --surface-2:#F5F1E8;   /* table headers, insets, code */
  --surface-3:#E8E2D5;   /* segmented-control track, progress track */
  --inset:#F5F1E7;       /* the ground of an editable row: darker than its card, in both themes */

  /* text */
  --ink:#1D2823;         /* primary */
  --ink-2:#3A4741;       /* body, secondary */
  --muted:#5A655F;       /* captions, labels, axis text: NEUTRAL, see rules */

  /* lines */
  --line:#E2DBCB;        /* hairlines, borders */
  --line-strong:#7B857F; /* control outlines, chip edges: 3:1, see §2 */

  /* brand + semantic: in Linen the accent is forest, and gain is a blue-teal so it is never the accent's green */
  --brass:#025F4C;       --brass-soft:#DCEDE5;   /* accent, targets, "plan" */
  --teal:#00707A;        --teal-soft:#D3ECEC;    /* gain, positive, "ok" */
  --coral:#B03A2E;       --coral-soft:#FBE3DD;   /* loss, overspend, "due" */
  --indigo:#5A3EC2;      --indigo-soft:#ECE6FC;  /* attribution, ownership */

  /* categorical — charts only, in this order */
  --c1:#3752CC;  /* periwinkle */
  --c2:#066F5C;  /* emerald    */
  --c3:#835A00;  /* gold       */
  --c4:#7238B6;  /* plum       */
  --c5:#AD3728;  /* coral      */
  --c6:#0B6A85;  /* cyan       */
  --c7:#A04A07;  /* amber      */
  --c8:#AD3C70;  /* rose       */
  --c9:#4E7417;  /* lime       */

  /* depth, the bars and the buttons: the lifted surface is dark in Linen, so what sits on it, on a bar and on a button has its own tokens */
  --shadow:0 1px 2px rgba(19,26,39,.05), 0 8px 22px -16px rgba(19,26,39,.22);
  --shadow-lift:0 2px 4px rgba(1,58,47,.12), 0 16px 34px -22px rgba(1,63,51,.55);
  --surface-panel:linear-gradient(180deg, #FFFDF8 0%, #FFFDF8 35%, #F8F3E8 100%);  /* a soft panel's fill: warm off-white to a faint linen at its foot; flat in dark */
  --surface-lift:linear-gradient(180deg, #013F33 0%, #025F4C 45%, #0B6F58 100%);  /* the one lifted card: deep forest at the top to a fresher green at its foot */
  --lift-edge:linear-gradient(90deg, rgba(1,58,47,0), #013A2F 10%, #013A2F 90%, rgba(1,58,47,0));  /* the lift's 1px top edge */
  --lift-border:#013A2F;  /* the lift's outline */
  --lift-ink:#F6F2E4;  /* on the lift: primary text */
  --lift-ink-2:#E6EEE8;  /* on the lift: body text */
  --lift-muted:#D6E5DC;  /* on the lift: captions and labels */
  --lift-accent:#C9E35A;  /* on the lift: a focus underline, a link */
  --lift-line:rgba(246,242,228,.55);  /* on the lift: the edge of a quiet button */
  --lift-press:#C9E35A;  /* on the lift: the pressed oval */
  --lift-press-ink:#023F33;  /* on the lift: text on the pressed oval */
  --lift-press-edge:#C9E35A;  /* on the lift: the pressed oval's edge */
  --lift-track:rgba(0,0,0,.16);  /* on the lift: a segmented control's track */
  --lift-track-line:rgba(246,242,228,.28);  /* on the lift: the track's edge */
  --lift-teal:#9BF0D8;  /* on the lift: a gain */
  --lift-teal-soft:rgba(255,255,255,.14);  /* on the lift: a gain's fill */
  --lift-coral:#FFD3CB;  /* on the lift: a loss */
  --lift-coral-soft:rgba(255,255,255,.14);  /* on the lift: a loss's fill */
  --lift-indigo:#E2DBFF;  /* on the lift: attribution */
  --lift-indigo-soft:rgba(255,255,255,.14);  /* on the lift: attribution's fill */
  --lift-brass:#C9E35A;  /* on the lift: attention */
  --lift-brass-soft:rgba(255,255,255,.14);  /* on the lift: attention's fill */
  --lift-chip:rgba(255,255,255,.10);  /* on the lift: a chip */
  --lift-chip-on:#C9E35A;  /* on the lift: a pressed chip */
  --lift-chip-on-ink:#023F33;  /* on the lift: text on a pressed chip */
  --lift-cta:#C9E35A;  /* on the lift: the one primary action (Close October) */
  --lift-cta-ink:#023F33;  /* on the lift: text on the primary action */
  --lift-hair:rgba(246,242,228,.22);  /* on the lift: a hairline between its figures and its footer */
  --lift-btn:#C9E35A;  /* on the lift: a button */
  --lift-btn-ink:#023F33;  /* on the lift: text on a button */
  --lift-tray:#E4F1E8;  /* on the lift: the mint tray a chart and its legend sit on */
  --lift-tray-fade:linear-gradient(180deg,#0B6F58 0%,#4E9682 35%,#A9D0BE 70%,#E4F1E8 100%);  /* the lift's forest fading into the tray: nothing is drawn in it */
  --btn:#025F4C;  /* the primary button */
  --btn-ink:#FFFDF8;  /* text on the primary button */
  --bar:#025F4C;  /* the app header, the desktop top strip and the bottom menu: the flat value, for forced colours */
  --bar-ink:#F6F2E4;  /* on a bar: text */
  --bar-ink-2:#E6EEE8;  /* on a bar: a back link */
  --bar-avatar:#C9E35A;  /* on a bar: the account control's disc */
  --bar-avatar-ink:#023F33;  /* on a bar: the initial on the disc */
  --bar-muted:#D6E5DC;  /* on a bar: a label that is not the current place */
  --bar-current:#F6F2E4;  /* on a bar: the current place's label */
  --bar-line:rgba(246,242,228,.4);  /* on a bar: a control's edge */
  --bar-line-wide:rgba(246,242,228,.4);  /* on a bar: a control's edge on a wide screen, where dark draws none */
  --bar-control:rgba(246,242,228,.12);  /* on a bar: a control */
  --bar-top:linear-gradient(180deg, #013A2F 0%, #025F4C 60%, #0B6F58 100%);  /* the header: darkest at the top edge, lightens towards the content */
  --bar-bottom:linear-gradient(180deg, #0B6F58 0%, #025F4C 40%, #013A2F 100%);  /* the menu: lightens upwards from the bottom edge */
  --bar-rule:#C9E35A;  /* the rule on the edge facing the page */
  --bar-rule-width:3px;  /* the rule's width */
  --bar-pill:#C9E35A;  /* the current place in the bottom menu */
  --bar-pill-ink:#023F33;  /* the current place's icon */

  --radius:12px;
  --radius-panel:16px;   /* a section's soft panel, and the lifted card (docs/design/simple-layout.md section 1) */
  --radius-pill:100px;
  --gutter:12px;         /* page side gutter on a phone */
}

@media (min-width: 480px){ :root{ --gutter:18px } }

@media (prefers-color-scheme: dark){
  :root:not([data-theme="light"]){
    --bg:#080B12;  --surface:#121825;  --surface-2:#1A2234;  --surface-3:#222C41;
    --inset:#0E1522;
    --ink:#EEF3FB; --ink-2:#C3CEDF;    --muted:#9AA3B2;
    --line:#222C41; --line-strong:#6D7683;
    --brass:#F0B429; --brass-soft:#3A2C0C;
    --teal:#2ED3A8;  --teal-soft:#0C2F28;
    --coral:#FF6F61; --coral-soft:#33130F;
    --indigo:#7B9CFF; --indigo-soft:#182448;
    --c1:#7B9CFF; --c2:#2ED3A8; --c3:#F0B429; --c4:#B07CF0;
    --c5:#FF6F61; --c6:#46C5E8; --c7:#FF9D4D; --c8:#FF8FC7; --c9:#A3D65C;
    --surface-lift:radial-gradient(120% 140% at 8% 0%, #26324C 0%, #141C2B 48%, #121825 100%);
    --lift-edge:linear-gradient(90deg, rgba(240,180,41,0), rgba(240,180,41,.55), rgba(123,156,255,.35), rgba(240,180,41,0));
    --shadow:0 1px 2px rgba(0,0,0,.45), 0 12px 30px -20px rgba(0,0,0,.95);
    --shadow-lift:0 2px 6px rgba(0,0,0,.5), 0 18px 38px -24px rgba(0,0,0,.9);
    --surface-panel:#121825;
    --lift-border:#222C41;
    --lift-ink:#EEF3FB;
    --lift-ink-2:#C3CEDF;
    --lift-muted:#9AA3B2;
    --lift-accent:#F0B429;
    --lift-line:#6D7683;
    --lift-press:#121825;
    --lift-press-ink:#EEF3FB;
    --lift-press-edge:#6D7683;
    --lift-track:#222C41;
    --lift-track-line:transparent;
    --lift-teal:#2ED3A8;
    --lift-teal-soft:#0C2F28;
    --lift-coral:#FF6F61;
    --lift-coral-soft:#33130F;
    --lift-indigo:#7B9CFF;
    --lift-indigo-soft:#182448;
    --lift-brass:#F0B429;
    --lift-brass-soft:#3A2C0C;
    --lift-chip:#1A2234;
    --lift-chip-on:#EEF3FB;
    --lift-chip-on-ink:#080B12;
    --lift-cta:#EEF3FB;
    --lift-cta-ink:#121825;
    --lift-hair:#222C41;
    --lift-btn:#F0B429;
    --lift-btn-ink:#121825;
    --lift-tray:transparent;
    --lift-tray-fade:transparent;
    --btn:#F0B429;
    --btn-ink:#121825;
    --bar:#121825;
    --bar-ink:#EEF3FB;
    --bar-ink-2:#C3CEDF;
    --bar-avatar:linear-gradient(140deg, #F0B429, #FF9D4D);
    --bar-avatar-ink:#121825;
    --bar-muted:#9AA3B2;
    --bar-current:#F0B429;
    --bar-line:#222C41;
    --bar-line-wide:transparent;
    --bar-control:#222C41;
    --bar-top:#121825;
    --bar-bottom:#121825;
    --bar-rule:#222C41;
    --bar-rule-width:1px;
    --bar-pill:transparent;
    --bar-pill-ink:#F0B429;
  }
}

:root[data-theme="dark"]{ /* same block as above, repeated */ }
```

**Mist, the record of the 30 October 2026 decision.** Linen replaced Mist as the light theme on 17 November 2026. Mist stays here, and
on `prototype.html` and `icon-concepts.html`, whose light palette is still Mist: they are the canvas, and a canvas is not rebuilt for a
palette change. `scripts/check-design-tokens.mjs` compares the canvas against this block and the stylesheet against the Linen block above.

```css
/* MIST-RECORD: the canvas's light theme, 30 October 2026. Not used by the app. */
:root{
  --bg:#E3E8EF;  --surface:#F5F7FA;  --surface-2:#EDF1F6;  --surface-3:#DCE2EA;  --inset:#E8ECF2;
  --ink:#131A27;  --ink-2:#394250;  --muted:#5A6371;
  --line:#D6DCE5;  --line-strong:#747D8A;
  --brass:#835A00;  --brass-soft:#F6E9C8;
  --teal:#066F5C;  --teal-soft:#D2EEE6;
  --coral:#AD3728;  --coral-soft:#F9E0DB;
  --indigo:#3752CC;  --indigo-soft:#E0E6FD;
  --surface-lift:radial-gradient(120% 140% at 8% 0%, #DCE3FB 0%, #E9EDF9 48%, #F5F7FA 100%);
  --lift-edge:linear-gradient(90deg, rgba(154,107,0,0), rgba(154,107,0,.35), rgba(61,91,217,.22), rgba(154,107,0,0));
  --shadow-lift:0 2px 4px rgba(19,26,39,.05), 0 16px 34px -22px rgba(55,82,204,.35);
}
```

### Rules

- **Never define a colour only inside a media or `[data-theme]` block.** Declare every
  token on bare `:root` first, then redefine. A colour that exists only in one branch is
  the classic unreadable-in-the-other-theme bug.
- **`body` sets an explicit `background` from a token.** A transparent body borrows the
  host's ground.
- Dark is *not* an inversion. Both palettes were tuned separately; keep them that way.
  The dark accents are the saturated ones; their light counterparts are darkened to hold
  4.5:1 on the card and are not the same hex.
- **In the light theme a card is off-white, never `#FFFFFF`.** The light theme is **Linen**
  (chosen 17 November 2026, in place of **Mist**, chosen 30 October 2026, whose record is kept
  below): a warm linen ground (`--bg`), a panel one step lighter (`--surface`), a forest app
  header and bottom menu (`--bar-*`), and the one lifted card painted deep forest with cream
  text (`--lift-*`). The owner asked for the light version to follow the mood of
  loophealth.com, and chose option A of four; the decision, the contrast measured for every
  pair and what was not taken from the reference are in `docs/drafts/linen-light-theme.md`,
  and the pictures are the LinenTokens and LightOptionsHeader boards in
  `docs/design/stated-spend-boards.html`.
  The brightest thing on a light screen should be its content, not the background of every
  card; a screen of pure-white cards makes a figure no brighter than the box around it, and
  it is what a tidy-up would drift back to. `--surface` stays below white, and no component
  paints `#FFFFFF` as a fill.
- **A light accent is tuned against the ground it is drawn on, not only against the card.**
  Each passes 4.5:1 on the card, and that was never the problem: text is also set on the
  soft fills (a pill, an attention row), on `--bg`, and on `--surface-3` (an unselected
  tab), and those are where the first light values fell to 4.2–4.5. So an accent holds
  4.5:1 on its own `-soft`, and `--muted` on `--bg` and `--surface-3`. The fix for a
  failing pair is to darken the light accent, not to relax the threshold; the threshold
  is `tests/e2e/theme.spec.ts`.
- **`--muted` is a neutral grey, not a blue-grey.** It was `#68758A` and `#8D9BAC`, close
  enough to the link colour that on Settings and Tax nearly every description line read
  as pressable. Prose is grey; blue is for things you can press. Raising the accent's
  saturation makes this worse, not better, so the two moved together.

### Depth — three surfaces, spent by role

| Surface | What it is | Where |
|---|---|---|
| `--surface` | a soft panel: filled, no border and no shadow, `--radius-panel`; told from the page by its tone alone | most of the app |
| `--surface-lift` | corner-lit gradient, `--shadow-lift`, 1px `--lift-edge` on top | **one per screen** |
| `--surface-2` | a step off its parent, no shadow | table headers, code, a quiet surface |
| `--inset` | recessed: darker than its card in both themes, no shadow | an editable row, which is a record and the inputs that change it on one line |

The gradient is painted across the whole card, and a figure may sit on it. The rule is
measured and not drawn: **a figure on the lifted surface holds 4.5:1 against the gradient
in both themes** — against the stop it is hardest to read on, which is the brightest in
dark, where the figures are light, and the dimmest in light, where they are dark. The test
(`src/ui/liftContrast.test.ts`) reads the shipped values of `--surface-lift`, `--lift-ink`,
`--lift-ink-2` and `--lift-muted` and measures every stop, so a lighter glow or a dimmer ink fails the
build rather than a review. In Linen the lift is dark and its text is light, so the worst
stop is the lightest, `#0B6F58`, where `--lift-muted` holds 4.7:1; in dark the worst pair is `--lift-muted`
at 5.02:1 on the brightest stop, `#26324C`. (The Mist figures were 4.75:1 on the dimmest stop, `#DCE3FB`.)
Inside the lift, `--ink`, `--ink-2` and `--muted` are set to the `--lift-*` values, so everything a
component draws with them follows. An earlier version of this
section said the gradient "never crosses a figure"; the canvas it described did, and the rule
was the part that was wrong. One lifted surface per screen — a second one is two things
claiming to be the most important, which is §4's "not everything is a card" in another
form.

**Charts on the lift: a mint tray** (the owner, 20 November 2026). `--c1` to `--c9` are tuned for a light panel and measure 1.0 to 1.4:1 on the forest lift, so a chart or a legend in class
colours does not sit on it directly, and a class never changes colour for the lift. It sits on a **tray**: a band across the foot of the card, edge to edge, of `--lift-tray`
(`#E4F1E8`), which the forest fades into by `--lift-tray-fade` over 32px, with no hairline. **Nothing is drawn in the fade**, whose middle is a mid-green where neither
cream nor dark ink reaches 4.5:1; the text above it stays on forest, and the chart and its legend start below it on full mint. Inside the tray the page's inks return
(`--ink`, `--ink-2`, `--muted`, `--line`, `--line-strong`, `--surface-2`, `--surface-3`). Each of `--c1` to `--c9` is at least 3:1 on the tray (4.7 to 6.1), ink is 13.1:1 and muted 5.2:1
(`src/ui/liftContrast.test.ts`). In dark both tokens are transparent, so no dark screen changes; under forced colours the fade is not painted and the tray is the flat `--lift-tray`.

---

## 2. Semantic colour, and the accessibility rule

| Meaning | Token | Also carries |
|---|---|---|
| Gain / positive / on track | `--teal` | `+` sign, ▲ |
| Loss / overspend / due | `--coral` | `−` sign, ▼ |
| Target / plan / attention | `--brass` | text label |
| Ownership / attribution | `--indigo` | the member's name |
| Incomplete, unknown, caveated | `--muted` | the ⓘ mark |

**Nothing means anything by colour alone.** Every gain carries a sign or an arrow as well
as a hue — roughly one man in twelve has red-green colour deficiency, and a portfolio
screen that encodes profit and loss only in hue is unreadable to them. This is not
optional polish; it is a correctness requirement, and it matters *more* at this
saturation, not less: a brighter coral is more tempting to rely on alone.

**A caveat is never coral and never a triangle.** Coral and teal mean direction of money.
A figure that is incomplete rather than falling takes the muted ⓘ — the mistake this
palette inherited was a coral ▲ sitting in the same column as a teal ▲, which made an
incompletely-valued holding read as a losing one.

**A caveat mark is amber only while the person can do something about it.** The default is
the muted ⓘ above. A mark turns to the brass `!` when what it qualifies can be put right by an
action the person can take (import the full statement, record a value, record a renewal,
reload), and its text then says what the action is. The marks that only say what a figure
leaves out (another member's private holdings, what a share is of) stay muted whatever the
household holds. This is the owner's rule, made when the amber marks on Overview, Holdings and
FIRE were classified one by one; `src/ui/amberMarks.test.ts` lists every amber mark with the
action it names and fails a new one that names none.

Contrast meets WCAG AA in both themes: 4.5:1 for body text, 3:1 for large text.

**Borders split in two, and only one of them has a ratio.** A hairline that merely
separates — a card edge, a row rule, a table divider — is decorative: the grouping is
already carried by position and spacing, and holding it to 3:1 would mean drawing the
app in boxes nobody asked for. `--line` is free to be quiet.

A border that is the *only* thing telling you something is there must reach 3:1 against
what sits behind it: an input's outline, a chip's edge, a segmented control's active
pill, and the focus ring above all. `--line-strong` is the token those use, and it is
the one to check. It was `#C6CFDC`, 1.57:1 on white: fine for a divider and not for an
input a person has to find. It is now `#747D8A` in light and `#6D7683` in dark, each at least 3:1 on
`--surface`, `--surface-2`, `--surface-3`, `--bg` and `--inset` (3.19:1 in light, on `--surface-3`, the smallest margin of
the five, and 3.98:1 in dark): the grounds a field, a quiet button or a
segmented pill sits on. Dark needs the lighter value because its track (`--surface-3`) is
lighter than a card, so a pill edge borders the lighter side, and `#646D7A` was 2.67:1 there.

axe does not test this. It checks text, not boundaries, so this pair has to be measured
by hand or asserted directly.

**Why the rule says a border and not "a visible boundary".** A border survives
forced-colours mode and a shadow ring does not: that mode (Windows high contrast) keeps a
border and recolours it to a system colour, and drops box-shadows altogether. A control whose
edge is a shadow ring has no edge for the people who turned that mode on, and "make it
visible" is satisfied on the designer's screen and not on theirs. This is not a stylistic
preference, and a ring is not a substitute for a border.

**The pressed segment is a border, and every segment carries one.** Each segment has a 1px
transparent border and one pixel less padding than it would otherwise, so the pressed one only
changes the border's colour and the control does not change size. Remove the transparent
borders as tidying and the control resizes when pressed, moving its neighbours: the most
visible thing a toggle can get wrong. The pressed segment's border is `--line-strong`, which
is at least 3:1 against the track it sits in, in both themes.

---

## 3. Type

Three faces, three jobs. Self-hosted, not loaded from a font host (the `@fontsource` packages, Latin subset, imported in `src/main.tsx`: Newsreader 500, Public Sans 400, 500 and 600, IBM Plex Mono 400 and 500), with real fallback stacks. Opening the app makes no request to a third party.

```css
--font-display: "Newsreader", Georgia, "Times New Roman", serif;
--font-ui:      "Public Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
--font-mono:    "IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
```

- **Newsreader** — page and section titles only. Weight 500. Never for UI chrome.
- **Public Sans** — everything interactive and everything read as prose, every label, and
  figures that stand alone (the hero and a stat value), set with `tabular-nums`. 400/500/600.
- **IBM Plex Mono** — figures in a table and wherever figures stack in a column, plus the
  uppercase micro-label on a table column header, and nothing else. Mono is the ledger
  signal because it is reserved: a figure gets "this is money" from size, weight and
  alignment when it stands alone, and from the typeface when it sits in a column and has to
  line up.

### Scale

| Role | Size | Weight | Face | Notes |
|---|---|---|---|---|
| Hero figure (net worth) | `clamp(32px, 11.3vw, 48px)` | 600 | ui | `tabular-nums`, `letter-spacing:-.025em`. 44px at a 390px phone, which is what `vibrant-canvas.html` draws and what the owner chose, with the magnitude suffix at 0.6 of it. It was lowered to `clamp(23px, 5vw, 34px)` because a lakh figure with a symbol filled a 375px screen edge to edge; the floor and the vw term are why it does not now, and `text-size.spec.ts` holds the Overview to no sideways scroll at 200%. |
| Month figure (Expenses) | `clamp(28px, 9.7vw, 38px)` | 600 | ui | `tabular-nums`, `letter-spacing:-.025em`. 38px at a 390px phone, which is what `vibrant-canvas.html` draws for the month's spending, a step below the net worth. The canvas sets it at 700; the face is loaded for 400, 500 and 600, so it is 600, as the net worth is. |
| Page title | 22px | 500 | display | `-.01em` |
| Section title (doc) | 25–30px | 500 | display | `text-wrap:balance` |
| Card title | 14.5px | 600 | ui | |
| Body | 15px | 400 | ui | `line-height:1.55` |
| Stat value | 17px | 500 | ui | `tabular-nums` |
| Table cell | 13.4px | 400 | ui | figures in mono, so a column aligns |
| Caption / note | 11.8–12.5px | 400 | ui | `--muted` |
| Label (stat tile, figure caption, form field) | 12px | 400 | ui | `--muted`, sentence case, no letter-spacing |
| Table column header | 10.5px | 500 | mono | uppercase, `letter-spacing:.13em`. The only micro-label. |
| Pill / badge | 9.5px | 500 | mono | uppercase, `letter-spacing:.1em`. **Deliberately exempt** from the label and mono rules above: a short status badge is a stamped tag, not a label describing a figure, and the uppercase mono is right for it. A chip that carries a figure and a phrase (the `Delta`, "▲ 22.9% on cost") is not a badge and follows them. |

### Numerals — non-negotiable

```css
.num, td.n, .mono, .figure, .stat > .v { font-variant-numeric: tabular-nums; }
```

Every figure in a column must align. Proportional digits in a money table is a bug. A
figure that stands alone is set in Public Sans and is tabular too, so the alignment
guarantee holds in either face and only the texture differs: Plex Mono at display size is
wide and evenly spaced, and reads as output rather than as a fact.

### Units

A magnitude suffix — `L`, `Cr`, `K` — is a **unit**: a span at the figure's own size, weight and
colour (the owner's call, 8 November 2026: `₹64.92L`, the L as large as the digits; it was
`0.6em` and muted), welded to the figure with no space, so `₹5.3` then `L` rather than
`₹5.3 L`. The currency symbol is a part of the figure like the digits. One `Amount`
component in `ui/primitives.tsx` renders it, so every figure does it the same way; a
plain-string formatter remains for the places a span cannot go (an `aria-label`, a `title`,
SVG text).

### Text scaling

Respect the OS text size **up to 200%**. No fixed-height container may hold text. Test at
200% before calling any screen done — parents will use this app.

**The sizes above are stated in px because that is what they measure at the default 16px
root. They are declared in `rem`**, in `tailwind.config.js` and `src/styles/base.css`, and
that is not a detail: a px font-size ignores the browser and OS text setting completely.
This app shipped that way for weeks — doubling the root font size changed nothing on any
screen — and the rule above was satisfied on paper and not in fact. Anything sized in px
is not participating.

The same reasoning applies to a box that holds text. `.avatar` was a fixed 32px circle
around a letter; at 200% the letter outgrew it. It is sized in `em` now, so it follows
whatever the text does.

---

## 4. Spacing and shape

An 8px base, with 2px steps where density demands it.

```
4 · 6 · 8 · 10 · 12 · 14 · 18 · 22 · 26 · 34 · 44
```

| Thing | Value |
|---|---|
| Panel padding | 14px 16px (the lifted card keeps 18px) |
| Panel radius | 16px — `--radius-panel`, on the lifted card too; `--radius` (12px) stays for tiles, menus and controls |
| Gap between panels | 10px of page |
| Table cell padding | 9px 10px |
| Pill padding / radius | 3px 9px / 100px |
| Input padding / radius | 7px 10px / 7px |
| Segmented control | 2.5px track pad, 6px inner radius |
| App icon tile radius | 22.6% (iOS squircle approximation); an asset-class tile uses `--radius` |

**Layout uses flex/grid `gap`, never per-element margins.** Wide content — tables, charts,
code — scrolls inside its own `overflow-x:auto` container so the page body never scrolls
sideways.

**Not everything is a card.** Border, fill, radius and shadow each say "separate object".
Spend them by role. One radius and one shadow stamped on every block flattens the
hierarchy and makes nothing important.

---


### The page gutter is a token

`--gutter` is 12px below 480px and 18px above. A card then spans 366 of a 390px phone
and reads as the screen rather than as something sitting on it, while a tablet or a
laptop keeps the wider measure. It is a token and not a literal because 12px is
comfortable at 390–412px and tight at 360, which plenty of Android still is, and
because `CLAUDE.md`'s 200%-text-size rule bites hardest at the narrow end.

Inner panel padding stays 14px 16px at every width. The gutter shrinks; the breathing
room inside the panel does not.

## 5. Component tokens

| Component | Spec |
|---|---|
| **Card** (a soft panel) | `--surface`, **no border and no shadow**, `--radius-panel` (16px), padding 14px 16px, 10px of page between one panel and the next (`docs/design/simple-layout.md` section 1, SL-I7; amended 12 November 2026: the outlined box of 8 November is superseded). Header row: title 14.5/600 left, muted sub right, 14px margin-bottom. Rows inside are divided by `--line` hairlines. **No filled or outlined box sits inside a panel** (SL-I9): a note or a group in it is plain text or rows. The lifted card takes `--radius-panel` and is otherwise unchanged: it is the one thing on a screen with an outline, a gradient and a shadow. |
| **Asset tile** | 40×40, radius `--radius` (the token, never a pixel value), 1px border. The glyph is 20×20 on a 24-unit viewBox, stroke 1.9, round caps and joins, never filled, in the class colour. The fill is a 16% tint of that colour over `--surface`; the border is a 78% tint of it. Both themes follow without a hex per theme. **Held to 3:1**: the glyph against its fill, and the border against `--surface`, which in light takes the 76% (72% is the least that reaches 3.0). Measured for every kind in both themes by `src/ui/tileContrast.test.ts`, reading the shipped rule. The border is there for the forced-colours reason given in §2, and is held to the same 3:1 as any border that is the sole marker of a shape. Decorative beside its label, hidden from assistive technology. **Which glyph a kind gets, what `other` looks like and why, and which tiles are drawn and unwired: `docs/design/icons.md`.** Colour of `other` is neutral `--muted`, never a hue; coral is reserved to liabilities. |
| **Stat tile** | Label above (12px, sentence case), value below in Public Sans with `tabular-nums`, gap 3px. Positive `--teal`, negative `--coral`. |
| **Pill** | 9.5px mono uppercase. Variants: `own` (indigo-soft/indigo), `warn` (brass), `due` (coral), `ok` (teal), `neutral` (surface-3/muted). |
| **Table** | Header: `--surface-2`, 10.5px mono uppercase `--muted`, bottom hairline — the one place the micro-label survives. Rows: hairline separated, last row none. Total row: 1.5px `--line-strong` top border, weight 700. |
| **Editable row** | A record and the inputs that change it on one line, on the page's own ground with no fill and no border (the `--inset` ground and 1px border of the earlier design are superseded by `docs/design/simple-layout.md` section 3); its inputs take the **underline field** style. Inputs in the mono face, since figures a person types and compares down a column are the one place outside a table the rule keeps it. Its action is a **row action**: an icon, 34px face and a 44px button around it, the face bordered in `--line-strong`, named for what it acts on ("Archive Groceries"). Where there is not room for name, fields and action on one line (under 40rem) the fields wrap under the name and the action stays on the first line. A form that opens to change a record takes the same ground (`.inset-form`), until nothing uses `--inset`, which then goes. |
| **Switch** | A setting that is on or off and takes effect at once: 48×28, `role="switch"` with `aria-checked`, a knob that moves. Off is `--surface-3` with a muted knob; on is `--ink` with a `--bg` knob, as a pressed chip is, because teal and coral mean the direction of money (§2) and a setting is not that. A destructive row (the demo reset) names itself in `--coral`, which is the one place coral says "this cannot be undone" and not "loss". |
| **Quiet button / disclosure** | The two controls that replace a run of underlined links on a card. A **quiet button** is for something that acts: a hairline in `--line-strong`, no fill, 34px (44px on a coarse pointer). A **disclosure** is for something that only reveals: its words and a chevron that turns a quarter when open, `aria-expanded` driving it. An underlined word is for one-of-a-kind, a link that goes somewhere, not an action repeated on every row. |
| **Segmented control** | `--surface-3` track, active pill `--surface` + weight 600 + 1px shadow. `aria-pressed` drives state. |
| **Underline field** | The one input style of every form (`docs/design/simple-layout.md` section 3): a label above, always visible, 12px `--muted`, never a placeholder in its place; the value at 16px in `--ink` on the page's own ground, no fill and no border box; one underline, 1px `--line-strong` (at least 3:1 against the ground), 2px in the accent when focused, 2px amber with the message under it in words when in error. A choice is the same field with a chevron, opening a bottom sheet of options. A switch between two ways of entering one thing is a pair of text tabs under a small label. Worked-out help sits under the field in `--ink-2`. The tap target is at least 44px tall though only the line is drawn. |
| **Stepper** | A form of more than five fields is split into steps of five or fewer on a screen of its own, with no bottom bar (`docs/design/simple-layout.md` section 4): a top bar with back and the form's name, the step's name, *Step n of m* and a segmented progress line; one full-width button at the bottom, enabled when the step's required fields are filled. Back keeps every value, and nothing is written before the last step. One exception, the owner's, 15 November 2026: a form that is one short screen of one kind of thing (AddAccount, the salary rule) may keep more than five fields on one step, as a stepper with one step: no count and no progress line. |
| **Bar / progress** | 6–9px height, radius 3, `--surface-3` track. Over-target bars flip to `--coral`. |
| **Quick-add** | An amount and a payee side by side, **underline fields** (`docs/design/simple-layout.md` section 3: a label above, the value, one underline; the earlier boxed amount with its symbol inside a 132px box is superseded). The amount is in the mono face with the currency symbol before it, the underline 132px wide. Category chips under it, a disclosure line ("Today · you · shared") that opens the date, the member and the private tick, and the primary button `--brass` with light text. Focus is the field's 2px accent underline. |
| **Focus ring** | `2px solid var(--brass)`, `outline-offset:2px`. Visible on every interactive element. **One exception: an underline field** (above), whose focus is its underline going to 2px in the accent, as `docs/design/simple-layout.md` section 3 draws it; in forced-colours mode it takes this outline in the system colour, because a shadow does not survive that mode. |

---

## 6. Charts

- Colours come from `--c1…--c9`, never literals, and **a class has one colour, fixed, on every
  screen** — chosen by the class and not by its rank or position. Coloured by position,
  Bonds is one colour when it is third largest and another when it is second. The map is
  `kindColour` in `src/ui/labels.ts`, following the prototype's own (funds `c1`, equity
  `c2`, bonds `c3`, ETFs `c4`, deposits `c6`, property `c8`, retirement `c9`; `other` is the neutral `--muted` and takes no slot, because it is a stored value and not a sixth class); `c5` is the prototype's
  crypto slot, which is coral and is spent on liabilities and on what is wrong, and `c7` is amber and is for attention. `c8` is rose, added for property (the owner's call, 27 October 2026) because the ramp had no
  unreserved hue left and a second class in an existing hue is what this rule forbids; it is a pink, between coral and plum, and is told apart by its name, its share and its tile's glyph beside it, as every class is. A series that is not a class — the
  since-inception total — takes a neutral token (`--ink-2`), never a class's colour.
- Chart text uses `--muted` for axes and `--ink` for value callouts — always tokens, never
  literals, or the chart breaks in one theme.
- Every axis label names a value the chart actually reaches.
- In SVG, leave room in the `viewBox` for outermost labels and give every drawn shape an
  explicit `fill`.
- Donuts: 100px outer / 72px inner on a 208 grid, ~0.018rad gap between arcs. A thin ring beside its rows, which leaves the hole room for its total at 6 to 8rem; the prototype's 82 / 52 was the ring standing alone above them.
- Lines: 2.2–2.4px stroke, area fill at 14% opacity, endpoint marked with a 4px dot and a
  mono label.

---

- The ramp is **stepped in lightness as well as hue**, so neighbouring classes stay
  apart for someone who cannot separate red from green. `--c1`…`--c9` are ordered, and
  an asset class keeps its index across every screen — the donut, the allocation rows
  and the annual-expense bar must agree, or the same class is three colours.
- Saturated accents make an unlabelled chart more tempting, not less. Every series still
  carries its name, and §2's sign-or-arrow rule applies inside charts too.

## 7. Motion

Minimal and purposeful. Toast fades at 250ms. State changes are instant — a net worth
figure must never animate while being read.

```css
@media (prefers-reduced-motion: reduce){ *{ animation:none!important; transition:none!important } }
```

---

## 8. Privacy mode

When engaged, every **amount** renders as `₹•••••` while percentages, dates, labels and
chart *shapes* stay visible. Implement as a formatter switch, not a CSS blur — a blur is
recoverable from a screenshot and this needs to survive one.

---

## 9. Tailwind mapping

Map tokens rather than duplicating hex values, so there is exactly one place to change a
colour.

```js
// tailwind.config — theme.extend
colors: {
  bg:'var(--bg)', surface:'var(--surface)', 's2':'var(--surface-2)', 's3':'var(--surface-3)',
  ink:'var(--ink)', 'ink-2':'var(--ink-2)', muted:'var(--muted)',
  line:'var(--line)', 'line-strong':'var(--line-strong)',
  brass:'var(--brass)', 'brass-soft':'var(--brass-soft)',
  teal:'var(--teal)',  'teal-soft':'var(--teal-soft)',
  coral:'var(--coral)','coral-soft':'var(--coral-soft)',
  indigo:'var(--indigo)','indigo-soft':'var(--indigo-soft)',
},
fontFamily: {
  display:['Newsreader','Georgia','serif'],
  sans:['Public Sans','system-ui','sans-serif'],
  mono:['IBM Plex Mono','ui-monospace','monospace'],
},
borderRadius: { DEFAULT:'10px', pill:'100px' },
```
