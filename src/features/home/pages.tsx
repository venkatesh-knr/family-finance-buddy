/** The pages that are live (pageList.ts). Every sentence is something the app does today: HP-I11 covers them too. */

import type { LivePageId } from './pageList.ts';

const List = ({ items }: { items: readonly string[] }) => (
  <ul>
    {items.map((item) => (
      <li key={item}>{item}</li>
    ))}
  </ul>
);

function Security() {
  return (
    <>
      <h1>Security</h1>
      <p className="hp-lead">What protects your family’s records, and what we cannot promise.</p>
      <h2>Signing in</h2>
      <List items={['A password and an authenticator code, every time', 'Ten recovery codes, each used once', 'Sign out of all your other devices from Profile', 'A fresh code before files are imported or exported']} />
      <h2>Keeping households apart</h2>
      <p>The database checks every read and write against who you are and which household you belong to. Automatic tests try to break this rule before each release.</p>
      <h2>Inside the page</h2>
      <p>The app may contact only its own site and its own database. It loads no advertising, analytics or outside fonts.</p>
      <h2>What we do not keep</h2>
      <p>No bank or broker passwords, no full account numbers, no statement files.</p>
      <h2>If our records were ever stolen</h2>
      <p>
        They would not let anyone into your bank or broker account, because we hold no passwords for them and no full account numbers. But it would still matter. Someone could read names, what a family owns and owes, its spending and
        the notes people wrote, and could use them to make a scam call sound real. That is why we ask for so little. Please do not type account numbers, PAN or passwords into notes.
      </p>
      <h2>What we cannot promise</h2>
      <List items={['The company that runs the database could technically read it', 'Anyone using your unlocked phone or computer can see what you can', 'A file you download is protected only by you', 'No independent security review has been done yet. We will say so here when one is']} />
    </>
  );
}

function About() {
  return (
    <>
      <h1>About famfinast</h1>
      <p className="hp-lead">Family finance, assisted.</p>
      <h2>Why it exists</h2>
      <p>A family’s money is spread over bank apps, broker sites, policy papers and one person’s spreadsheet. famfinast puts it in one place that the whole family can use.</p>
      <h2>What we believe</h2>
      <List items={['Ask for less, so there is less to lose', 'Show the working behind every figure', 'Describe, never advise', 'Let each person keep something private']} />
      <h2>How we earn</h2>
      <p>We will earn from subscriptions only. No ads and no commissions.</p>
    </>
  );
}

export const LIVE_PAGES: Record<LivePageId, () => React.ReactNode> = { security: Security, about: About };
