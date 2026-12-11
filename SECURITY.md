# Security policy

famfinast keeps a household's money records, so a weakness in it matters more than in most
apps. If you think you have found one, thank you, and please tell us privately first.

## How to report a vulnerability

Use GitHub's **private vulnerability reporting**:

1. Open the repository's **Security** tab.
2. Choose **Report a vulnerability**
   (<https://github.com/venkatesh-knr/family-finance-buddy/security/advisories/new>).
3. Say what you found, how to reproduce it, and what it lets someone do. A short proof is plenty.

The report is visible only to the maintainer until it is published. **Please do not open a
public issue or pull request for a security problem**, and do not post details anywhere
public until a fix is out.

There is no email address for reports on purpose: a private report on GitHub keeps the
conversation, the fix and the credit in one place.

## What to expect

These are the times we aim for. This is a small project run by one person, so they are goals
and not a contract.

| What | Aim |
|---|---|
| We acknowledge your report | within 7 days |
| We tell you whether we think it is a real problem | within 14 days |
| A fix, or a dated plan for one | within 30 days of confirming it |

You will be told when it is fixed, and credited in the advisory if you would like to be.
If a report turns out not to be a vulnerability, we will say why.

## What is in scope

- The app: everything in `src/`, and the page as it is built and deployed.
- The database as this repository defines it: the migrations, the row-level security
  policies and the functions in `supabase/`. The policies are the security boundary, so a way to
  read or write another household's rows, or a private entry that is not yours, is the most
  serious kind of report.
- Sign-in: any way past the password and the authenticator-app code, or to an account without
  an invitation (there is no public sign-up).
- A secret in the repository, a build output, a log or the workflow files. The publishable key
  in the page is public by design; a `sb_secret_…` key anywhere is not.
- The build and deploy pipeline in `.github/`.

## What is not in scope

- The hosting platforms themselves: report a problem in Supabase or GitHub Pages to them.
- A problem that needs a device or an account the attacker already controls.
- Denial of service by volume, spam, and social engineering of the people who use it.
- Missing HTTP headers that GitHub Pages cannot send. The page carries its own
  Content-Security-Policy as a meta tag and guards against framing in script; a header-only
  setting is not a finding.
- Reports from automated scanners with no demonstration that the issue is real.

## Please

- **Do not try to sign in to a household that is not yours**, guess credentials, or read
  anyone's data. There is no public sign-up, so the live site cannot be tested with an account
  of your own. Reading the code and running the local stack (`supabase start`, then
  `supabase test db`) is the way to test the policies.
- Use only data you made yourself, and stop as soon as you have shown the problem.

## What the app never stores

This is the point of how it is built, so that a leak cannot expose what was never kept:

- **No bank or broker credentials**, ever, and no screen-scraping, and no reading of SMS.
- **No full account, card or policy numbers.** Account identifiers keep the last four digits
  (the last four characters, for a policy). Nominees are not stored.
- **Statements are read on your device and never uploaded.** A bank, card, eCAS or broker file
  is opened in the browser; what is kept is what it means (the purchases, the amounts), not the
  file, its name or its password.
- **No third-party analytics, tag managers or advertising.**
- **No privileged database key in the page or the repository.** The page carries only the
  publishable key, which grants nothing the access policies do not allow.

The design behind these is in `docs/blueprint.md` (section 15) and
`docs/design/trust-and-security.md`.
