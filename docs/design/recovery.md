# Account recovery

<!-- invariant-prefix: RC -->

What happens when a person can no longer sign in, and what the app must offer so that a lost phone does
not become a lost household record. This is slice 4.6 of `docs/roadmap.md`. **The owner answered its six
questions on 11 December 2026 (see Decisions, at the end). Slice A was started on their word on 22 December 2026 and slice B on 25 December 2026, and both are built;
slices C and D are design only, and nothing more is built until the owner says to start one.** Boards come from Cowork.

It builds on blueprint §20 layer 10 ("Plan for being locked out"): one-time recovery codes kept on
paper, a second person with owner rights, and a lost-device path in which someone else revokes a session
and re-issues an invite. Layer 10 says what; this says how, and finds the places where "how" is harder
than the paragraph makes it sound.

## Why now

Every account needs two things to be useful: a password and a six-digit code from an authenticator app
(sign-in is password, then code; `src/repo/auth.ts`; the policies' restrictive `aal2` rule means a
password alone reads nothing). That is the right strength, and it has one consequence the app has not yet
met: **lose the phone and there is no way back in.** Today there is no recovery path at all. Stage 7
(real data) means the household record is the only copy of years of figures, so a lockout would be the
worst thing the app could do to the family. The v0.4 gate requires "recovery codes work end to end".

## Three situations, three answers

| Situation | What the person has | What gets them back in |
|---|---|---|
| **A. Lost or replaced phone** | Password, a recovery code | A recovery code in place of the six-digit code, to enrol a new authenticator. |
| **B. Forgotten password, authenticator still works** | The authenticator, possibly an email inbox | Supabase's password reset by email (**slice D**, decided in principle). It resets the password and nothing else: the authenticator is still asked for. |
| **C. Both gone, no code kept** | Nothing | An owner issues a recovery invitation. |

A is the common case and recovery codes are the whole answer to it. C is the case the paper codes were
meant to prevent, and exists because paper gets lost. B is listed so it is not mistaken for either.

## Recovery codes

### What a person sees

At the moment they first enrol an authenticator, and again whenever they regenerate, a person is shown
**ten codes, once**, with a sentence saying to write them on paper and keep it somewhere other than the
phone, and a Done button that is not enabled until they tick "I have kept these". Regenerate lives in
Profile › Sign-in, asks for a fresh authenticator code first (as the statement import does), shows the
new ten, and retires every old one at once. Profile also says how many are left, never the codes.

A code is ten characters from the same alphabet as an invite code (Crockford-style base32, no I, L, O or
U), written in two groups of five. About 50 bits, which is the invite's strength and is far beyond
guessing for a code that is checked server-side with a limit on attempts.

### What a code does

A code stands in for the authenticator and **for nothing else**. To use one, the person signs in with
their password as usual, gets to the six-digit prompt, and chooses "Use a recovery code". The code is
checked; if it is good and unused, the person's authenticator factor is removed, the code is marked used,
and they are taken through enrolling a new authenticator, which ends as it does for anyone: a session at
the second level. They are then shown how many codes remain and offered to regenerate.

Three things follow, and each is a deliberate limit:

1. **It does not let anyone sign in without a password.** Recovery replaces one factor, not both.
2. **It does not by itself give a usable session.** After the factor is removed the session is at the
   first level and reads nothing until the new authenticator is verified, which is the app's present
   behaviour for a first sign-in (`needs-totp-enrolment`).
3. **One use spends one code.** Using a code does not regenerate the others. Using one is shown at once
   on the owner's Profile and in the activity list (see below).

### Why it needs a function holding the secret key

The browser, signed in at the first level, cannot remove its own authenticator: a factor can be removed
only by someone at the second level, which is the point of having one. So the removal runs in an **edge
function**, `recover-sign-in`, that holds the secret key, in the same arrangement as `accept-invite`: the
key lives only in the function's environment, the function holds no table grant, and its whole reach is
two calls it makes with that key (check-and-spend a code through one database function; remove the caller's
factors through the auth admin API). This is the second place the secret key is used, and the second place
it must be reviewed with `accept-invite`'s care. It is never in the repository, the bundle or a build log;
the existing CI check for `sb_secret` stands.

The function takes the caller's own session (the first-level token) and the code. **It never takes an
email address or an account id from the request body**: whose factor is removed is read from the token,
so a code cannot be used against anyone else.

### Storage

A new table, `recovery_code`, one row per code:

```
recovery_code   id, user_account_id → user_account, code_hash, created_at,
                used_at, retired_at
                code_hash  sha256 hex of the code, as invite.code_hash is; the code is never stored
```

- It belongs to an **account, not a household**: a person has one set whichever household they are in.
  `user_account` already holds no household of its own, and this follows it.
- **RLS enabled and forced, explicit grants, no delete grant.** A person may `select` their own rows'
  `id`, `created_at`, `used_at`, `retired_at` (never `code_hash`: column grant). Nobody inserts or updates
  through a client: generation, spending and retirement happen in definer functions with `search_path`
  set and not executable by anon, the shape `create_invite` and `redeem_invite` already have.
- The restrictive second-factor (`aal2`) policy applies, like every table. The spend function is the one
  exception that must run at the first level, since that is where the person is; it is therefore **not a
  policy but a function that is callable only by the edge function's role**, and it does the one thing.
- **The audit trigger is in the creating migration**, and every use, every generation and every retirement
  is recorded. See "Who sees a use".
- It goes in `reset_demo_household` (a demo account's codes are cleared and reissued), in the export
  entity list as **a count and dates only, never a code or a hash**, and it has a pgTAP file: another
  person's rows are not readable, `code_hash` is not selectable by anyone, a password-only session reads
  nothing, no client can insert, update or delete, a spent code cannot be spent again, a retired code
  cannot be spent, and spending as a different account fails.

### Attempts are limited, in the database

The function is reachable from the internet by anyone holding a first-level token, so a wrong code must
cost something. A small counter on the account (or a table of attempts) allows **five wrong codes in a
quarter of an hour**, then refuses all codes for that account for an hour, saying so plainly. The limit is
checked and written in the same database function that checks the code, so it cannot be skipped by
calling the admin API directly. A refusal and a lock are audited.

### Who sees a use

Using a recovery code is the quietest way into someone's account that exists, so it must not be quiet:

- It is **an audit row on the account**, readable by the account's holder and by every **owner** of every
  household the account belongs to. (The ordinary audit rule is that a row is visible to the household;
  this one is deliberately narrower in who may read it and wider in who must be told.)
- On the owner's next sign-in, and on the holder's, a **notice** at the top of Overview: "A recovery code
  was used for <name> on <date>." The notice cannot be dismissed by the person it is about alone; an owner
  dismisses it, or it lapses after seven days.
- No email, per the roadmap's rule that notifications stay in-app until the phone app, and never with an
  amount. (An email on use is the obvious defence against theft of the paper; it is Decision 3, which provides for it and builds nothing.)

## Sign out of all other devices

A control in Profile › Sign-in: **Sign out of all other devices**, asking for a fresh authenticator code
first. It calls `signOut({ scope: 'others' })`, which revokes every other refresh token and leaves this
session alone. It is the answer to "I lost my phone, and I got back in" and to "I think someone else is
signed in", and it should also be offered, in words, straight after a recovery code is used.

**What it cannot do.** It ends the other devices' ability to renew their sign-in. A device already open holds a token that stays good until
it runs out, at most an hour, and the screen says so. A sign-out asked for on a session that is itself dead is reported as a failure, not as done.

**After a recovery code.** There is no authenticator at that moment to confirm with, so "Code accepted" puts this in words and offers no
button. The auth library's notes also say that removing a verified authenticator signs the person out of every session, this device included,
and that verifying one signs out the others. **Neither has been checked against the live project.** The throwaway-account test is where to
check both, with the account signed in on two devices: if the first is so, the person is asked for their password again before enrolling.

It needs no table and no function of our own. A session list (which devices, when) is a later improvement
that the auth service does not expose to a browser; this does not wait for it.

## An owner able to re-issue an invite

This is the part of layer 10 that is harder than it reads, so it is written out.

`accept-invite` today **refuses an address that already has an account** ("Sign in instead, then enter the
code"). That is right for a new member and wrong for situation C, where the account exists and its owner
cannot reach it. So "re-issue an invite" cannot mean the invite flow as it stands.

### The proposal

An **owner** can start **"Help <name> sign in again"** on the Members list. It creates a
**recovery invitation** for that member: a single-use, expiring (**24 hours**, not the invite's seven
days) code, bound to that member's account, shown once to the person who created it, who hands it to the
member by whatever means they trust (in person, by phone). Redeeming it, through a new edge function
`recover-with-invite` of the same kind as `recover-sign-in`:

1. checks the code and that it is for that account;
2. sets a **new password** the member chooses at that moment;
3. removes every authenticator factor on the account;
4. retires all of the account's recovery codes;
5. and signs nobody in: the member signs in with the new password and enrols afresh, as in situation A.

### The risk, stated plainly

A recovery invitation is, in effect, **a way to take over a member's account**. Whoever redeems it chooses
the password and enrols the authenticator, and so becomes that member, **including everything private to
that member** (their private entries, their private holdings). The person who creates the invitation
could redeem it themselves instead of handing it over. That is why the row-level model keeps private data
private even from owners, and a recovery path that quietly reopens it would defeat the model.

What the design does about it, and what it cannot:

- **It is audited and loud.** Creating and redeeming one is an audit row visible to the member and to all
  owners, and a notice appears like the one for a recovery code. The member, when they next sign in with
  their own new credentials, sees it. A takeover is therefore **detectable, not prevented**.
- **It is limited to an account that has been inactive.** The option is offered only for a member who has
  not signed in for 24 hours or more, so the helper cannot use it to hijack someone mid-session. This is a
  speed bump and is stated as one.
- **It cannot be used on the last owner.** If the household's only owner is locked out there is no one to
  issue it; that is what a **second owner** is for, and the Members screen says so, with a prompt to
  appoint one, when there is a single owner. (Layer 10 already asks for this.)
- **The member's data is not changed by it.** Their rows, private or not, stay theirs; only the credentials
  move. Whoever redeems the invitation does read them, which is the cost of the path.

The owner accepted that cost on 11 December 2026, on condition that it is owner only. The alternative with no
such risk is to have **no re-issue path**, so that situation C is "the member loses access and a new
account is invited"; the old account's rows stay attributed to the old member, which is correct
bookkeeping and an unwelcome outcome for the person.

## Invariants

**RC-I1 — A recovery code replaces the authenticator and never the password.** A request with a good code
and no first-level session is refused, and so is one with a first-level session of another account.

**RC-I2 — Whose factor is removed is read from the token, never from the request.** No parameter, header or
body field names an account.

**RC-I3 — A code is single-use.** A spent code cannot be spent again, a retired code cannot be spent at
all, and regenerating retires every earlier code in the same transaction as it creates the new ones.

**RC-I4 — A code and its hash are never readable by a client.** `code_hash` has no column grant to any
role a client holds, and the codes are returned once, at generation, and not stored.

**RC-I5 — Every generation, spend, refusal and lock is audited,** and a spend is visible to every owner of
the account's households.

**RC-I6 — Attempts are limited in the database,** in the function that checks the code, not in the edge
function in front of it.

**RC-I7 — The secret key lives only in the two edge functions' environment,** and neither takes an account
identifier from the caller.

**RC-I8 — A recovery invitation is single-use, bound to one account, issued only by an owner, and expires in 24 hours,** and is
never offered for an account that has signed in within the last 24 hours or for the household's last
owner.

**RC-I9 — Recovery never reads or alters household data.** Credentials move; no row of any household table
changes, and the audit says which credentials moved.

**RC-I10 — A recovery notice is not dismissible by the person it concerns alone.**

**RC-I11 — A reset by email replaces the password and nothing else.** The session it makes is at the first level and reads
nothing until the authenticator is verified; it never removes a factor, and it never confirms whether an address has an
account.

**RC-I12 — Every recovery event is an audit row with a stable name and no figure,** and the in-app notice is made from that
row. An email, when one is added, reads the same row and nothing else.

## What it needs, and in what order

1. **This document, approved.**
2. **Boards from Cowork:** the codes-shown-once screen at enrolment, Profile › Sign-in (codes left,
   regenerate, sign out of other devices), the "Use a recovery code" step at the sign-in prompt, the notice
   on Overview, and "Help <name> sign in again" on Members.
3. **Slice A, recovery codes** (the bulk): the migration with `recovery_code`, the definer functions and the
   pgTAP file; `recover-sign-in`; the repository functions; the enrolment, Profile and sign-in screens.
   Tests first for the generation, the single use and the rate limit. The e2e suite's saved sign-in must
   not be disturbed: recovery is tested on a throwaway account, never the maintainer's.
4. **Slice B, sign out of other devices:** one repository call and one control; independent of A.
5. **Slice C, the recovery invitation** (owner only; decided yes).
6. **Slice D, password reset by email,** after A: the "Forgot your password?" link, the reset screen, and the project's
   email settings (see Decisions, 4). The only slice that needs a third party, and the last.

A, C and D each need **a migration applied by the maintainer** and **an edge function deployed by the
maintainer** (`supabase functions deploy`, with the secret already set for `accept-invite`). Neither is
applied by an assistant.

## Decisions (the owner, 11 December 2026)

1. **Ten codes, once, on paper.** As drawn.
2. **Yes to the recovery invitation, owner only,** not partner, and only for a member inactive for 24 hours. As recommended.
3. **Email on use of a code: later, with provision made now.** Nothing is sent in v0.4. The provision is RC-I12: every use
   of a code and every recovery invitation writes an audit row with a stable event name and no figure, and the in-app
   notice is built from that row. A sender added later reads the same row, so it needs no new table and no change to
   these slices. The first email the project sends is a decision of its own (a provider, and what it may say: never an
   amount).
4. **Reset by email: yes in principle, as slice D, turned on only after the check below.** The owner asked for it to be
   turned on if there is no risk. The assessment, so the decision can be revisited:
   - *It cannot replace the second factor.* A reset session is at the first level, and every policy requires the second, so
     whoever controls the mailbox can choose a new password and still reads nothing without the authenticator or a
     recovery code. This is the reason it is acceptable at all, and it is what the check must prove (RC-I11).
   - *It makes the mailbox a recovery factor for the password.* Blueprint layer 4 allows exactly that, "only in recovery".
     The risk that remains is a mailbox taken over together with a lost authenticator and a lost recovery code, which is
     the case the recovery invitation covers with an audit trail.
   - *It needs a sender.* Supabase's built-in mail is rate-limited and delivers only to the project team's own addresses,
     so a household would need a custom SMTP provider: a third party that learns each member's address and the time they
     asked for a reset. That is the real cost, and it is the first such dependency. It is why this is the last slice.
   - *It needs code,* not only a switch: a "Forgot your password?" link, a reset screen, the redirect address allowed in
     the project's auth settings, and the same wording whether or not the address has an account.
   - **Nothing is turned on by this document.** Before it is, the check is a throwaway account: ask for a reset, follow the
     link, and confirm that the session reads nothing until the authenticator is entered. If it reads anything, the answer
     is no.
5. **No expiry, and a reminder.** Codes do not expire; Profile asks, after a year, whether to regenerate them.
6. **"I have kept these" is a tick on the screen.** As drawn.
7. **A Download button beside Print (the owner, 22 December 2026).** The owner asked for what GitHub offers: the ten codes as a text file,
   `famfinast-recovery-codes.txt`, made in the browser from the codes already on the screen and sent nowhere. It does not need the tick, and
   it does not change that the codes are shown once. The file holds the ten codes, the day they were made, and two lines saying each works once and
   to keep the file off the phone. It holds no email address and no name. There is still no Copy button. The cost, which is the reason the design
   said paper: a downloaded file sits in a Downloads folder that may be backed up to a cloud account, which is the same exposure as a clipboard
   history, only longer. The screen says so in one line under the button ("Move it off this phone, or delete it once printed").

## Added by the boards (11 December 2026), proposed

The three recovery boards (`RecoveryCodes`, `RecoveryUseCode`, `RecoveryOwner`, in `SampleDoc/Boards_proposed_2026-12-11/`)
were drawn from this document and made two choices it had not made. Both are `proposed`, in the way a Departure is: a
build follows them only once the owner has said so, and the owner may reverse either.

1. **Leaving the codes screen without ticking "I have kept these" retires those ten,** and a new set is shown at the next
   sign-in. Done stays off until the tick is made (Decision 6). Without this, a person could close the screen having
   saved nothing and be left holding codes that were never shown a second time and that they do not have.
2. **The recovery invitation asks for no email.** The member redeems it from the sign-in screen (a link beside "Use an invite
   code") with the code and a new password, and no address is typed: the code is bound to one account, so nothing in the
   request names an account. This is RC-I2 applied to the invitation as it is to a recovery code, and it is why
   `recover-with-invite` takes a code and a password and nothing else.

Two more things on the boards follow from rules already here and add none: the screen showing the ten codes offers Print and no
Copy, which is what Decision 1's "on paper" means (a copied code lands in a clipboard history), and, by Decision 7, a Download beside Print; and the owner is asked for a
fresh authenticator code before a recovery invitation is made, as for making new codes. The yearly reminder (Decision 5) can be
dismissed by the person it is for.

## Slice A, what is built and where it differs (22 December 2026), proposed

The owner said to start slice A on 22 December 2026. The database part is `supabase/migrations/20261222120000_recovery_codes.sql` with
`supabase/tests/recovery_code.test.sql` and `src/domain/recoveryCode.ts`; the edge function, the repository functions and the screens follow.
Four places differ from the text above. Each is `proposed`: the owner may send it back.

1. **The hash is bcrypt, not sha256.** A code is about fifty bits. Against an unsalted fast hash that is a few GPU-days for anybody holding a
   copy of the table, and this project now makes a nightly dump of every table. Against bcrypt at cost 10 it is not. The cost is about a tenth of
   a second per code checked, at most ten checks an attempt, behind the limit of five attempts.
2. **`reset_demo_household` is not changed.** It deletes household rows and keeps the account, and the codes belong to the account, so a reset
   does not touch them. Re-creating that function for a table it has no reason to clear would put a hundred lines at risk for nothing.
3. **The export names neither table, not even as a count,** and lists them in `NOT_EXPORTED` with the reason: they are an account's
   credentials and not the household's records.
4. **A wrong code during a lock is refused and not written to the audit log.** The lock is, and so is every wrong code before it. One row per
   attempt during the lock would let anybody holding a first-level token fill the log.

Also decided in building it, and not a departure: a wrong code is returned as a word (`invalid`, `locked`) and never raised, because a raise rolls
the transaction back and the count with it; and `retire_recovery_codes()` was made for the proposed choice above (leaving the codes screen without the
tick retires the set). The screens do not call it: nothing can be relied on to run as a tab closes, so the set is retired when its replacement is
made, the next time the app opens on that device (see the Departures table).

The screens are built (25 December 2026). Where they differ from the boards is in the Departures table of `conformance.md`, each `proposed`.
Two things about them are worth saying here. Nothing is read or shown when a person's codes cannot be read, so a missing table or a dead
network never stands between signing in and the app. And a set is offered only to somebody who has just given their authenticator code and
has none left, or who was shown a set on this device and never ticked it as kept: a session already open is left alone.

## Not in scope

- Passkeys, which are an alternative to the whole problem and a separate piece of work (build-plan, phase
  2, "before the shells ship").
- SMS codes, ever (blueprint §20 layer 4).
- Any way for the maintainer or any other person outside the household to recover an account. There is no
  superuser and no backdoor (CLAUDE.md), and this document adds none: every path above is held by a
  member of the household.
- Encrypting data on the device with a key a person could lose (`trust-and-security.md`, "Protecting the
  data"); that needs this work to exist first.
