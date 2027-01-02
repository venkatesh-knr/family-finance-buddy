/**
 * The home page's drawings, as in docs/design/home-page-prototype.html: the growing leaf, the line icons and the six
 * security pictures. Colours are presentation attributes or classes, never inline styles (HP-I8).
 */

import { PRIVATE, rupees } from './sample.ts';

const LEAVES: readonly (readonly [string, string, string])[] = [
  ['l', '#4CC7A6', 'M207 538 L207 380 C207 228 336 128 505 121 L925 98 Q934 98 931 108 C902 222 806 296 700 300 L505 306 C352 311 255 406 207 538 Z'],
  ['l', '#2E9C86', 'M878.4 211.7 C833.6 265.2 768.9 297.4 700 300 L505 306 C352 311 255 406 207 538 L207 470 C268 344 384 266 522 262 L690 258 C760 256 818 244 878.4 211.7 Z'],
  ['l l2', '#3DB898', 'M815 362 Q823 362 820 371 C800 458 722 535 600 538 L522 539 C470 540 437 558 420 590 C400 700 340 860 222 924 Q212 928 210 915 C200 840 205 760 213 680 C233 494 355 368 522 365 Z'],
  ['l l2', '#2A8F7D', 'M413 558 C412 640 380 695 318 727 C255 760 222 790 210 830 C205 760 207 715 215 683 C250 616 320 573 413 558 Z'],
  ['l l2', '#1A6B5E', 'M413 558 C405 700 345 865 222 924 Q212 928 210 915 C205 880 207 850 210 830 C222 790 255 760 318 727 C380 695 412 640 413 558 Z'],
  ['b', '#E4AC45', 'M494 735 H566 Q572 735 572 741 V853 Q572 859 566 859 H494 Q488 859 488 853 V741 Q488 735 494 735 Z'],
  ['b b2', '#E4AC45', 'M609 652 H682 Q688 652 688 658 V853 Q688 859 682 859 H609 Q603 859 603 853 V658 Q603 652 609 652 Z'],
  ['b b3', '#E4AC45', 'M720 579 Q720 574 725 572 L800 541 Q806 539 806 545 V853 Q806 859 800 859 H726 Q720 859 720 853 Z'],
];

export function Leaf({ className }: { className: string }) {
  return (
    <svg className={className} aria-hidden="true" viewBox="150 70 820 880">
      {LEAVES.map(([kind, fill, path]) => (
        <path key={path} className={kind} fill={fill} d={path} />
      ))}
    </svg>
  );
}

const ICONS = {
  key: 'M12 15a4 4 0 1 1-8 0 4 4 0 0 1 8 0M11 12l9-9M16 7l3 3M4 3l17 18',
  sms: 'M4 5h16v11H9l-5 4zM3 2l18 20',
  ad: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M6 6l12 12',
  device: 'M9.5 2h5A2.5 2.5 0 0 1 17 4.5v15a2.5 2.5 0 0 1-2.5 2.5h-5A2.5 2.5 0 0 1 7 19.5v-15A2.5 2.5 0 0 1 9.5 2M10 12l1.6 1.7L14.5 10',
  home: 'm3 11 9-8 9 8v10H3zM10 21v-6h4v6',
  add: 'M12 5v14M5 12h14',
  see: 'M4 20V10M10 20V4M16 20v-7M21 20H9',
  tick: 'm4 12 5 5L20 6',
  fund: 'm4 16 5-6 4 4 7-8M15 6h5v5',
  share: 'M5 20V10M12 20V4M19 20v-7',
  deposit: 'M3 6h18v13H3zM3 11h18',
  retirement: 'M12 3 5 6v6c0 4 3 7 7 9 4-2 7-5 7-9V6z',
  cart: 'M3 4h3l2 11h10l2-8H7M10 20h.01M17 20h.01',
  policy: 'M4 12a8 8 0 0 1 16 0zM12 12v6a2 2 0 0 0 4 0',
  calendar: 'M4 5h16v15H4zM4 10h16M9 3v4M15 3v4',
  cup: 'M5 8h11v6a5 5 0 0 1-11 0zM16 9h3v4h-3',
  car: 'M4 16v-4l2-5h12l2 5v4zM4 12h16',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  book: 'M4 5h7a2 2 0 0 1 2 2v13a2 2 0 0 0-2-2H4zM20 5h-5a2 2 0 0 0-2 2',
  health: 'M12 5v14M5 12h14',
  bill: 'm13 3-8 11h6l-1 7 8-11h-6z',
  tax: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  eyeOff: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12M4 3l16 18',
  incoming: 'M18 6 6 18M6 9v9h9',
  outgoing: 'm6 18 12-12M9 6h9v9',
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 26 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

function Box({ x, y, w, h, label, fill = '#025F4C' }: { x: number; y: number; w: number; h: number; label: string; fill?: string }) {
  return (
    <>
      <rect x={x} y={y} width={w} height={h} rx="14" fill={fill} />
      <text x={x + w / 2} y={y + h + 24} textAnchor="middle" fill="#F6F2E4" fontSize="16">
        {label}
      </text>
    </>
  );
}

function Picture({ children }: { children: React.ReactNode }) {
  return (
    <svg viewBox="0 0 440 200" aria-hidden="true">
      {children}
    </svg>
  );
}

/** The six security promises, each with its drawing (home-page.md section 3, row 9). */
export const PROMISES: readonly { readonly title: string; readonly text: string; readonly picture: React.ReactNode }[] = [
  {
    title: 'Your statements stay with you',
    text: 'A bank, fund or broker file opens in your browser. Only the entries you approve are saved. The file, its name and its password are not.',
    picture: (
      <Picture>
        <Box x={20} y={20} w={150} h={130} label="Your device" />
        <Box x={290} y={20} w={130} h={130} label="famfinast" />
        <path d="M176 85h108" stroke="#C7DCD1" strokeWidth="2" strokeDasharray="5 6" />
        <rect x="48" y="38" width="62" height="80" rx="6" fill="#F6F2E4" />
        <path d="M58 54h42M58 68h42M58 82h28" stroke="#025F4C" strokeWidth="4" />
        <g className="hp-flow">
          <rect x="122" y="74" width="34" height="22" rx="6" fill="#C9E35A" />
          <path d="m132 85 5 5 9-10" stroke="#023F33" strokeWidth="3" fill="none" />
        </g>
      </Picture>
    ),
  },
  {
    title: 'Two steps to sign in, every time',
    text: 'A password, then a code from your authenticator app. The database itself refuses anyone who has not done both.',
    picture: (
      <Picture>
        <Box x={20} y={30} w={170} h={90} label="Password" />
        <text x="105" y="88" textAnchor="middle" fill="#F6F2E4" fontSize="34" letterSpacing="5">••••••</text>
        <Box x={250} y={30} w={170} h={90} label="Code from your phone" fill="#0B6F58" />
        <text className="hp-pulse" x="335" y="86" textAnchor="middle" fill="#C9E35A" fontSize="30" fontWeight="700" letterSpacing="3">482 913</text>
        <path d="m204 75h32m-9-9 9 9-9 9" stroke="#F6F2E4" strokeWidth="3" fill="none" />
      </Picture>
    ),
  },
  {
    title: 'Private means private',
    text: 'Mark an entry private and the rest of the family cannot open it, the owner included. The rule is kept by the database, not by hiding a button.',
    picture: (
      <Picture>
        <g fontSize="16" textAnchor="middle" fill="#F6F2E4">
          <circle cx="80" cy="80" r="42" fill="#0B6F58" />
          <text x="80" y="86">You</text>
          <circle cx="360" cy="80" r="42" fill="#3752CC" />
          <text x="360" y="86">Family</text>
        </g>
        <rect x="138" y="58" width="92" height="44" rx="12" fill="#F6F2E4" />
        <text x="184" y="86" textAnchor="middle" fill="#023F33" fontWeight="700" fontSize="17">{rupees(PRIVATE.gift)}</text>
        <path d="M268 20v120" stroke="#EDBA52" strokeWidth="5" strokeLinecap="round" />
        <g className="hp-pulse">
          <rect x="252" y="68" width="32" height="26" rx="6" fill="#EDBA52" />
          <path d="M259 68v-7a9 9 0 0 1 18 0v7" stroke="#EDBA52" strokeWidth="5" fill="none" />
        </g>
      </Picture>
    ),
  },
  {
    title: 'No bank passwords, ever',
    text: 'There is no place to enter one. We also keep only the last four digits of an account or policy number.',
    picture: (
      <Picture>
        <rect x="60" y="40" width="320" height="100" rx="18" fill="#025F4C" />
        <text x="220" y="102" textAnchor="middle" fill="#F6F2E4" fontSize="34" letterSpacing="4">
          •••• •••• <tspan fill="#C9E35A" fontWeight="700">4821</tspan>
        </text>
        <text x="220" y="172" textAnchor="middle" fill="#F6F2E4" fontSize="16">The only part we keep</text>
      </Picture>
    ),
  },
  {
    title: 'It cannot move your money',
    text: 'famfinast keeps records. It cannot pay, transfer or trade, and nothing in it opens your bank or broker account.',
    picture: (
      <Picture>
        <Box x={20} y={30} w={160} h={90} label="famfinast" />
        <Box x={260} y={30} w={160} h={90} label="Your bank" fill="#0B6F58" />
        <path d="M56 62h88M56 78h88M56 94h52" stroke="#C7DCD1" strokeWidth="5" strokeLinecap="round" />
        <path d="m312 66 28-16 28 16zM318 72v24m15-24v24m14-24v24m15-24v24M310 102h60" stroke="#F6F2E4" strokeWidth="4" fill="none" strokeLinejoin="round" />
        <path d="M186 75h22m24 0h22" stroke="#C7DCD1" strokeWidth="3" strokeDasharray="5 5" />
        <g className="hp-pulse">
          <circle cx="220" cy="75" r="15" fill="#EDBA52" />
          <path d="m214 69 12 12m0-12-12 12" stroke="#023F33" strokeWidth="3.5" strokeLinecap="round" />
        </g>
      </Picture>
    ),
  },
  {
    title: 'The live database is in India',
    text: 'It runs in Mumbai. The app loads nothing from advertising or tracking companies.',
    picture: (
      <Picture>
        <circle className="hp-pulse" cx="220" cy="82" r="58" fill="#0B6F58" />
        <path d="M220 128c-26-30-36-44-36-60a36 36 0 0 1 72 0c0 16-10 30-36 60z" fill="#C9E35A" />
        <circle cx="220" cy="68" r="13" fill="#023F33" />
        <text x="220" y="180" textAnchor="middle" fill="#F6F2E4" fontSize="18" fontWeight="600">Mumbai</text>
      </Picture>
    ),
  },
];
