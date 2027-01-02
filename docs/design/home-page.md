# The public home page (invite only)

<!-- invariant-prefix: HP -->

Roadmap slice 4.19, decided by the owner on 2 January 2027 and built before the security slices. The approved
design for look, words, order, movement and sample figures is `docs/design/home-page-prototype.html`. It is a
reference, not code to paste: the content-security policy refuses its inline script, inline styles and hosted
fonts, so the page is built in React with the app's classes and tokens.

## 1. Purpose

The first page a signed-out visitor sees. It says what famfinast is and leads to **Sign in** or **I have an
invite**. There is no public sign-up. The page reads and writes nothing in the database.

## 2. Routes and where people land

| Who, at what address | Sees |
|---|---|
| Signed out, empty address or `#/home` | The home page |
| Signed out, `#/home?section=pricing` and the like | The home page at that section |
| Signed out, any app address such as `#/money` | Sign in, then that screen |
| `#/sign-in` | Sign in |
| `#/join` | The existing invite form |
| Signed out, `#/security` or `#/about` (also in the installed app) | That page |
| Signed in | The app as before; `#/home`, `#/security` and `#/about` go to their first screen |
| Installed app (`display-mode: standalone`) | Sign in |
| After signing out | Sign in |
| A half-finished sign-in (authenticator or recovery step) | That step, never the home page |

Back works between these. `src/app/route.ts` keeps refusing names it does not know. Sign in gains one link back
to the home page.

## 3. Sections, in order

| # | Section | In the prototype | Built in |
|---|---|---|---|
| 1 | Top bar, with a menu on a phone: Features, How it works, Security, Pricing, FAQ, Sign in, I have an invite | `header` | PR 2 |
| 2 | Opening: the headline, the growing leaf and the phone | `.hero` | PR 2 |
| 3 | Four promises | `.strip` | PR 2 |
| 4 | The sample app, with six questions beside it | `#try` | PR 3 |
| 5 | Features | `#features` | PR 2 |
| 6 | Family view: pick a person, see what the app shows them | `#family` | PR 2 |
| 7 | How it works, three steps | `#how` | PR 2 |
| 8 | The calculator, "When could work become a choice?" | `#calc` | PR 3 |
| 9 | Security: six promises, each with a drawing | `#safe` | PR 2 |
| 10 | Pricing: Free, and Family at "Price to be announced" | `#pricing` | PR 2 |
| 11 | Questions | `#faq` | PR 2 |
| 12 | Closing | `.end` | PR 2 |
| 13 | Footer | `footer` | PR 2 |

**Pages:** Security and About go live in PR 3. Terms, Privacy, Cancellation and refunds, Contact and grievance,
and Report a security problem are written in PR 3 and kept off the live site and out of the footer, because they
have blanks the owner has not decided and need a lawyer.

### Held back until it exists

- Until PR 3: **Try the sample**, **Read the full security page**, and every footer link to a page.
- **Contact us** (under Questions, and in the privacy notice) until Contact is live.
- On Security, "we would tell you what was taken and what to do" until the incident guide (slice 4.14) is merged.
- Never built: the prototype's "Prototype view" switch, **Create account** and every sign-up step.

## 4. Look

Values come from the prototype for this page only; the app's own theme (`docs/tokens.md`) does not change.

| Name | Light | Dark |
|---|---|---|
| Ground | `#F1ECE1` | `#0A1713` |
| Panel | `#FFFDF8` | `#12231D` |
| Inset | `#F5F0E4` | `#0E1C17` |
| Ink | `#1D2823` | `#EEF4EE` |
| Second ink | `#3A4741` | `#C9D6CE` |
| Muted | `#56615B` | `#9FB0A7` |
| Line | `#DDD5C3` | `#284037` |
| Action and link | `#025F4C` | `#C9E35A` |
| On action | `#FFFDF8` | `#023F33` |
| Soft | `#DCEDE5` | `#173B30` |

The deep bands use `#012F26`, `#013F33`, `#025F4C` and `#0B6F58`, with lime `#C9E35A`, cream `#F6F2E4`,
`#C7DCD1` for secondary text on them and gold `#EDBA52`, in both themes. The dark theme is deep green, not the
app's navy. Headings are **Outfit**, to match the wordmark, self-hosted from `@fontsource/outfit`, Latin, only
the weights used, and loaded with this page only. Body text stays Public Sans.

## 5. Sample data

The family in the prototype (Meera, Arjun and Asha) is invented. Every figure the page shows comes from one
file, and a test adds them up so the screens agree with each other. No real figure or name is ever used.

## 6. The calculator (PR 3)

It uses `fireLadder` and `fireProjection` in `src/domain/fire.ts`, which fit as they are: age is today's age plus
the years until `reachedYear`. That projection grows the savings **once a year** and adds twelve contributions at
the year's end, where the prototype's script compounds monthly, so the built page's answers can be a year or so
later than the prototype's sample. "Not a forecast or advice" stays beside the result.

## 7. The sample app (PR 3)

The tabs Overview, Money, Holdings, FIRE and More, a holding's own page, Calendar, Tax, Insurance and Property,
Household and Mine, hide amounts, the category filter, and the plus and minus on FIRE. It reuses presentational
components where they take plain props and never mounts a screen that fetches.

## 8. Rules

**HP-I1 — A signed-out visitor at an empty address or `#/home` sees the home page.**

**HP-I2 — A signed-out visitor at an app address sees Sign in, and after signing in sees that screen.**

**HP-I3 — A signed-in person never sees the home page; `#/home` takes them to their first screen.**

**HP-I4 — The installed app opens on Sign in, and signing out returns to Sign in.**

**HP-I5 — A half-finished sign-in never shows the home page.**

**HP-I6 — The page reads nothing from the database, writes nothing to it, and asks no host but its own.**

**HP-I7 — It stores nothing but the theme: no cookie and no analytics.**

**HP-I8 — The content-security policy is not loosened: no violation, no inline script, no inline style, no outside font.**

**HP-I9 — The only ways on are Sign in and I have an invite. Nothing offers to create an account.**

**HP-I10 — No link on the live site goes nowhere.**

**HP-I11 — The page says only what is true: no reviews, user counts, badges or backup claims, never that a hack would have no impact, and no link to the code.**

**HP-I12 — The sample family is invented, its figures come from one file and they agree across screens.**

**HP-I13 — It works from 360px to wide, by keyboard, at 200% text, in light and dark.**

**HP-I14 — Under reduced motion everything is still and in its final state, and nothing waits for a scroll to become visible.**

**HP-I15 — The page is its own lazy chunk, which a signed-in person does not download.**

**HP-I16 — A page that is live has no blank and does not say Draft, and one list says which pages are live.**

**HP-I17 — The calculator uses the projection in `src/domain/fire.ts` and shows "not a forecast or advice" beside its result.**

## 9. Claims for the owner to settle before PR 2

The prototype's words are approved, and these say something the app does not do or enforce today:

1. **Free is "one household, up to two members"**, and Family is "paid each month". It matches
   `commercial-launch.md`, but the app has no plans, no member limit and no billing.
2. **"What happens if I stop paying?"** answers with the plan for launch. The answer says so.
3. **"A fresh code before files are imported or exported"** and **"Automatic tests try to break this rule before
   each release"** are true today; PR 2 checks the rest of each sentence on the page against the app before it
   ships, and reports any it had to change.
