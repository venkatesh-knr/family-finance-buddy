# Account recovery

<!-- invariant-prefix: RC -->

What happens when a person can no longer sign in, and what the app must offer so that a lost phone does
not become a lost household record. This is slice 4.6 of `docs/roadmap.md`. **It is a design only: no
code, no migration, no board, and nothing here is built until the owner approves it.** Boards come from
Cowork after the document is agreed. Open questions are collected at the end, with a recommendation each.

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
| **B. Forgotten password, authenticator still works** | The authenticator, possibly an email inbox | Not covered by this document: Supabase's own password reset by email, which the project does not use today. See open question 4. |
| **C. Both gone, no code kept** | Nothing | Another owner or partner issues a recovery invitation. |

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
  amount. (An email on use is the obvious defence against theft of the paper; it is noted in open question
  3.)

## Sign out of all other devices

A control in Profile › Sign-in: **Sign out of all other devices**, asking for a fresh authenticator code
first. It calls `signOut({ scope: 'others' })`, which revokes every other refresh token and leaves this
session alone. It is the answer to "I lost my phone, and I got back in" and to "I think someone else is
signed in", and it should also be offered, in words, straight after a recovery code is used.

It needs no table and no function of our own. A session list (which devices, when) is a later improvement
that the auth service does not expose to a browser; this does not wait for it.

## A partner able to re-issue an invite

This is the part of layer 10 that is harder than it reads, so it is written out.

`accept-invite` today **refuses an address that already has an account** ("Sign in instead, then enter the
code"). That is right for a new member and wrong for situation C, where the account exists and its owner
cannot reach it. So "re-issue an invite" cannot mean the invite flow as it stands.

### The proposal

An owner or a partner can start **"Help <name> sign in again"** on the Members list. It creates a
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

Whether the household accepts that cost is the owner's decision (open question 2). The alternative with no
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

**RC-I8 — A recovery invitation is single-use, bound to one account, and expires in 24 hours,** and is
never offered for an account that has signed in within the last 24 hours or for the household's last
owner.

**RC-I9 — Recovery never reads or alters household data.** Credentials move; no row of any household table
changes, and the audit says which credentials moved.

**RC-I10 — A recovery notice is not dismissible by the person it concerns alone.**

## What it needs, and in what order

1. **This document, approved.**
2. **Boards from Cowork:** the codes-shown-once screen at enrolment, Profile › Sign-in (codes left,
   regenerate, sign out of other devices), the "Use a recovery code" step at the sign-in prompt, the notice
   on Overview, and (if open question 2 is yes) "Help <name> sign in again" on Members.
3. **Slice A, recovery codes** (the bulk): the migration with `recovery_code`, the definer functions and the
   pgTAP file; `recover-sign-in`; the repository functions; the enrolment, Profile and sign-in screens.
   Tests first for the generation, the single use and the rate limit. The e2e suite's saved sign-in must
   not be disturbed: recovery is tested on a throwaway account, never the maintainer's.
4. **Slice B, sign out of other devices:** one repository call and one control; independent of A.
5. **Slice C, the recovery invitation,** only if the owner chooses it.

A and C each need **a migration applied by the maintainer** and **an edge function deployed by the
maintainer** (`supabase functions deploy`, with the secret already set for `accept-invite`). Neither is
applied by an assistant.

## Open questions, for the owner

1. **Is "ten codes, once, on paper" right?** Ten is the common choice; fewer is easier to keep and means
   regenerating sooner. *Recommendation: ten.*
2. **Should a partner or owner be able to issue a recovery invitation at all** (slice C), given that it is
   a takeover path that is detectable and not preventable? *Recommendation: yes, owner only (not partner),
   offered only for a member inactive for 24 hours, with the notice and a second owner encouraged.* The
   roadmap's default says "a partner able to re-issue an invite"; this narrows it to owner, because a
   partner is not otherwise able to administer other members. Say if you want it to stay partner.
3. **Should a recovery code, once used, also send an email** ("a recovery code was used for your
   account", no figures)? It is the best defence against stolen paper, and the project sends no mail
   today, so it would be the first. *Recommendation: not now; the in-app notice and the audit row, and
   revisit with the phone app's notifications.*
4. **Situation B (forgotten password, authenticator works).** Supabase offers a reset by email link.
   Using it means turning on the email flow and its templates, and treating the mailbox as a recovery
   factor, which blueprint layer 4 allows "only in recovery". *Recommendation: not in this release; a person
   in situation B can ask an owner for a recovery invitation, which also resets the password.*
5. **How long do the codes last?** They do not expire; paper does not. *Recommendation: no expiry, and a
   reminder in Profile after a year to regenerate.*
6. **Where is "I have kept these" enforced?** Only the tick on the screen; the app cannot know. A person who
   skips it has one fewer safeguard and is told so in Profile ("no codes left"). *Recommendation: as drawn.*

## Not in scope

- Passkeys, which are an alternative to the whole problem and a separate piece of work (build-plan, phase
  2, "before the shells ship").
- SMS codes, ever (blueprint §20 layer 4).
- Any way for the maintainer or any other person outside the household to recover an account. There is no
  superuser and no backdoor (CLAUDE.md), and this document adds none: every path above is held by a
  member of the household.
- Encrypting data on the device with a key a person could lose (`trust-and-security.md`, "Protecting the
  data"); that needs this work to exist first.
