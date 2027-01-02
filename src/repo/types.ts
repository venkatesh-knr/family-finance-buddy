/**
 * Domain types — what the rest of the app is allowed to see.
 *
 * Nothing in this file mentions Supabase, PostgREST or a row shape. These are
 * our objects; the repository maps into them and no provider type crosses the
 * boundary. That is what makes adding a server later a weekend of additive
 * work: a component that never knew where its data came from does not change
 * when the answer does.
 */

import type { IsoDate } from '../lib/dates.ts';
import type { AssetClass } from '../domain/tax-rules.ts';
import type { Earmark, Scheme } from '../domain/earmark.ts';
import type { CreditCategory } from '../domain/credit.ts';
import type { TaxHead, TaxSource } from '../domain/income.ts';
import type { Money } from '../lib/money.ts';

export type Uuid = string;

export type HouseholdRole = 'owner' | 'partner' | 'contributor' | 'viewer';

export type MemberColour = 'c1' | 'c2' | 'c3' | 'c4' | 'c5' | 'c6' | 'c7';

export type PaymentMethod = 'cash' | 'card' | 'upi' | 'netbanking' | 'auto_debit' | 'other';

/**
 * Who may see one entry (§20).
 *
 * `household` is the default and the premise of the app; `personal` means the
 * member who owns it sees the row and everyone else sees only its contribution
 * to a total. Two values, not a scale: anything finer would be a promise the
 * policies cannot keep.
 */
export type Visibility = 'household' | 'personal';

export const VISIBILITIES: readonly Visibility[] = ['household', 'personal'];

export const HOUSEHOLD_ROLES: readonly HouseholdRole[] = [
  'owner',
  'partner',
  'contributor',
  'viewer',
];

export const MEMBER_COLOURS: readonly MemberColour[] = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7'];

export const PAYMENT_METHODS: readonly PaymentMethod[] = [
  'cash',
  'card',
  'upi',
  'netbanking',
  'auto_debit',
  'other',
];

export type HouseholdKind = 'real' | 'demo';

export const HOUSEHOLD_KINDS: readonly HouseholdKind[] = ['real', 'demo'];

export interface Household {
  readonly id: Uuid;
  readonly name: string;
  /**
   * Whether this household is play money.
   *
   * Carried into the domain because it drives a permanent badge, not a
   * first-run notice: "Demo households are marked kind = demo and carry a
   * persistent badge, so there is never a moment of wondering which numbers
   * you are looking at" (§423).
   */
  readonly kind: HouseholdKind;
  /** The currency every figure is normalised to on read. */
  readonly baseCurrency: string;
  readonly displayCurrency: string;
  /** 4 for the Indian tax year. */
  readonly fyStartMonth: number;
  /**
   * The calendar day, in IST, the household was created; null when the row did not say.
   * Only for telling two households of the same name apart.
   */
  readonly createdOn: IsoDate | null;
  /**
   * The FIRE assumptions, which belong to the household and not to a phone.
   *
   * They were React state until now, so two members of one household saw two
   * different targets and neither survived a refresh. A couple planning to
   * retire together need one number.
   */
  readonly fire: {
    /** How many years of spending the target is. A decimal string: it is a ratio. */
    readonly multiplier: string;
    readonly inflationPct: string;
    readonly yearsAhead: number;
    /**
     * What the corpus projection assumes (blueprint §06), the household's to set and never a constant.
     * Per cent a year the corpus grows, per cent a year the contribution is raised, and what is put in
     * each month, in the household's own currency, in minor units.
     */
    readonly returnPct: string;
    readonly stepUpPct: string;
    readonly monthlyContributionMinor: bigint;
  };
  /**
   * How many years of the household's annual expenses a dependant would need covered, for the cover gap
   * (protection-and-flow.md §5). A judgement, so a household setting with its default on the face of the
   * screen. Defaults to 10 for a database that has not had the migration that added it.
   */
  readonly coverDependencyYears: number;
}

export interface Member {
  readonly id: Uuid;
  readonly displayName: string;
  /**
   * What this member may do, when it is known.
   *
   * Null for a member with no login attached — the design allows one ("a
   * member with no login" appears in §425's demo fixture), and a household can
   * track spending for a child who will never sign in.
   */
  readonly role?: HouseholdRole | null;
  /** A categorical token name from docs/tokens.md, resolved per theme at render. */
  readonly colour: MemberColour;
  readonly isArchived: boolean;
}

/** Who is looking, and what they may do in this household. */
export interface Viewer {
  readonly accountId: Uuid;
  readonly memberId: Uuid;
  readonly role: HouseholdRole;
  /** May record anything at all. A viewer may not. */
  readonly canRecord: boolean;
  /**
   * May record under another member's name.
   *
   * A contributor may not: "A contributor writes only under their own name.
   * Attribution cannot be forged." The insert policies enforce it, and the
   * forms have to agree — offering a choice the database will refuse is a
   * worse experience than not offering it, and teaches people the app is
   * unreliable rather than that they lack the permission.
   */
  readonly canFileForOthers: boolean;
}

export interface Expense {
  readonly id: Uuid;
  readonly householdId: Uuid;
  readonly member: Member;
  /** Null means uncategorised — a state to show, not a gap to fill in. */
  readonly categoryId: Uuid | null;
  /** A calendar date in IST. Not an instant. */
  readonly date: IsoDate;
  /** Stored native. Never overwritten with a converted figure. */
  readonly amount: Money;
  readonly payee: string | null;
  /** The account or card it was paid from, where known: a statement import says, typing does not. */
  readonly accountId: Uuid | null;
  readonly method: PaymentMethod | null;
  readonly note: string | null;
  readonly isVoided: boolean;
  /**
   * Always `household` on a row that came from somebody else — a personal one
   * of theirs never arrives here at all. On your own rows it is what you set.
   */
  readonly visibility: Visibility;
  /** How it arrived. A rule's entry says so, because nobody typed it. */
  readonly capturedVia: CapturedVia;
}

/**
 * Everything one screen load needs: the household, who is looking, the members
 * they can file a spend against, and the spends themselves.
 */
export interface ExpenseListing {
  readonly household: Household;
  readonly viewer: Viewer;
  readonly members: readonly Member[];
  readonly expenses: readonly Expense[];
  /** Active categories, for filing a spend and for comparing against a plan. */
  readonly categories: readonly ExpenseCategory[];
}

/**
 * What another member spent privately in a period — the sum, and nothing else.
 *
 * There is no category, no date and no payee on this, and none can be asked
 * for: the database function that produces it takes no argument that would
 * return a breakdown. "If a total is visible and only one entry is private,
 * the private amount can be recovered by subtraction. So private amounts roll
 * into a single Personal line per member." (§20)
 *
 * One entry per member per currency, because a sum of two currencies is not a
 * number. Collapsing them here would invent an exchange rate at the seam,
 * which is the one place this app never does arithmetic.
 */
export interface PersonalSpend {
  readonly memberId: Uuid;
  readonly total: Money;
}

/**
 * The private sums for both periods the comparison offers.
 *
 * Fetched as a pair rather than derived from one another, because they cannot
 * be: a month is not a twelfth of a year, and narrowing a year's total to a
 * month would need the dates the function deliberately does not return.
 */
export interface PersonalSpendPeriods {
  readonly month: readonly PersonalSpend[];
  readonly year: readonly PersonalSpend[];
}

export interface NewExpense {
  readonly householdId: Uuid;
  readonly memberId: Uuid;
  readonly categoryId?: Uuid | null;
  readonly date: IsoDate;
  readonly amount: Money;
  readonly payee?: string | null;
  readonly method?: PaymentMethod | null;
  readonly note?: string | null;
  /** Omitted means `household`, matching the column default rather than guessing. */
  readonly visibility?: Visibility;
}

export type InstrumentKind = 'equity' | 'etf' | 'mutual_fund' | 'bond' | 'deposit' | 'retirement' | 'gold' | 'other';

/** Which gold a gold holding is: physical gold, a gold ETF or a gold fund (docs/design/gold.md section 1). Present on gold and on nothing else. */
export type GoldForm = 'physical' | 'etf' | 'fund';
export const GOLD_FORMS: readonly GoldForm[] = ['physical', 'etf', 'fund'];

export type GoldPurity = '24k' | '22k' | '18k';
export const GOLD_PURITIES: readonly GoldPurity[] = ['24k', '22k', '18k'];

/** What a retirement holding is. Required when the kind is retirement and absent otherwise. */
export type RetirementType = 'epf' | 'nps' | 'ppf';
export const RETIREMENT_TYPES: readonly RetirementType[] = ['epf', 'nps', 'ppf'];

export const INSTRUMENT_KINDS: readonly InstrumentKind[] = [
  'equity',
  'etf',
  'mutual_fund',
  'bond',
  'deposit',
  'retirement',
  'gold',
  'other',
];

export type ValuationSource = 'manual' | 'backfill' | 'driver';

export const VALUATION_SOURCES: readonly ValuationSource[] = ['manual', 'backfill', 'driver'];

export interface Instrument {
  readonly id: Uuid;
  readonly name: string;
  readonly kind: InstrumentKind;
  readonly symbol: string | null;
  /**
   * The international identifier, where the household has one.
   *
   * Read as well as written now: a statement supplies it for every scheme, and
   * it is what AMFI's file is keyed by — so it is what turns a fund the
   * importer created into a fund the price driver can quote.
   */
  readonly isin: string | null;
  /** What it is priced in. */
  readonly currency: string;
  /** What its value tracks, which is not always the same thing. See §293. */
  readonly exposureCurrency: string;
  /** Schedule FA classification. A recorded decision, never inferred. */
  readonly isForeignAsset: boolean;
  /** What a deposit is (FD, SSY...). Null on anything that is not a deposit, and on a deposit nobody labelled. */
  readonly scheme: Scheme | null;
  /** An EPF, an NPS or a PPF. Present on a retirement holding and on nothing else. */
  readonly retirementType: RetirementType | null;
  /** Physical gold, a gold ETF or a gold fund. Present on a gold holding and on nothing else. */
  readonly goldForm: GoldForm | null;
  /** 24K, 22K or 18K. Present on physical gold and on nothing else (GD-I1). */
  readonly goldPurity: GoldPurity | null;
  /**
   * Which capital-gains rules apply, or null for "not classified".
   *
   * Not derivable from `kind`: a mutual fund is equity or debt depending on
   * what it holds, and a gold ETF is neither. Null means the app declines to
   * say whether a gain is long or short term, which is better than a default
   * that is right for most instruments and silently wrong for the rest.
   */
  readonly taxAssetClass: AssetClass | null;
  /**
   * Which driver prices this and how that driver names it.
   *
   * Both or neither, as the schema insists: a source with nothing to look up
   * cannot fetch, and an identifier with no source does not say who to ask.
   * Null means no feed covers it and its value is typed in, which is most
   * holdings and is not an error.
   */
  readonly priceSource: string | null;
  readonly priceExternalId: string | null;
  readonly isArchived: boolean;
}

/**
 * Quantity is a decimal string, not a number.
 *
 * Fractional shares are ordinary on US brokers, and a double cannot hold
 * 12.3456789 exactly. It stays a string through the whole layer and is parsed
 * only where arithmetic actually happens.
 */
export type Quantity = string;

export interface Holding {
  readonly id: Uuid;
  readonly householdId: Uuid;
  readonly member: Member;
  readonly instrument: Instrument;
  readonly quantity: Quantity;
  readonly cost: Money | null;
  readonly openedOn: IsoDate | null;
  /**
   * The account the opening cost was paid from, when the person said (LI-I34). Only for a holding with a cost and no purchase and no terms, and only an
   * account in the instrument's own currency: one in another is not read, and nothing counts it.
   */
  readonly costAccountId: Uuid | null;
  readonly isArchived: boolean;
  /** The IST day it was archived. Its history before this day still counts. */
  readonly archivedOn: IsoDate | null;
  /**
   * §20, on a position rather than a transaction.
   *
   * The column has existed since the table was created and the mapper never
   * read it, so no holding could be private in practice however the policies
   * were written. Always `household` on a row that came from somebody else —
   * a personal one of theirs never arrives here at all.
   */
  readonly visibility: Visibility;
  /** What this household's money here is for. Only emergency, child and house leave the FIRE corpus. */
  readonly earmark: Earmark;
  /**
   * What a registrar's statement said this position holds, and on what date.
   *
   * Null for a holding nobody imported. Where it exists it answers *how many
   * units*, and only that: cost still comes from the lots, and never borrows
   * this. See `domain/position.ts`.
   */
  readonly stated: StatedBalanceRow | null;
}

export interface StatedBalanceRow {
  readonly quantity: Quantity;
  /** The date the balance was true. Without one it is not a balance. */
  readonly asOf: IsoDate;
  /** The import that stated it, or null for a balance nobody imported. */
  readonly sourceBatchId: Uuid | null;
  /**
   * What a broker says was paid per unit on average, with its currency (build-plan step 7c). A stated figure and nothing more: it is never cost, gain, return or tax, which come from lots alone.
   * The price is a decimal string, since a price carries places a minor unit would round.
   */
  readonly averagePrice: { readonly price: string; readonly currency: string } | null;
}

export interface Valuation {
  readonly id: Uuid;
  readonly holdingId: Uuid;
  readonly date: IsoDate;
  readonly quantity: Quantity;
  readonly amount: Money;
  readonly source: ValuationSource;
  readonly note: string | null;
}

export const COMPOUNDINGS = ['monthly', 'quarterly', 'half_yearly', 'yearly', 'simple'] as const;
export type CompoundingKind = (typeof COMPOUNDINGS)[number];

export const REPAY_MODES = ['payout', 'cumulative'] as const;
export type RepayMode = (typeof REPAY_MODES)[number];

export const COUPON_FREQUENCIES = ['monthly', 'quarterly', 'half_yearly', 'yearly'] as const;
export type CouponFrequencyKind = (typeof COUPON_FREQUENCIES)[number];

/**
 * The terms of a deposit or a bond, one per holding.
 *
 * What the value is made of, never the value: that is worked out on a day from
 * these (`domain/fixed-income.ts`) and is not stored.
 */
export interface FixedIncomeTerms {
  readonly holdingId: Uuid;
  readonly householdId: Uuid;
  readonly kind: 'deposit' | 'bond';
  /** A deposit's first-term principal, or a bond's face value. */
  readonly principal: Money;
  /** As the database holds it, a decimal string: 7.500, never a double. */
  readonly ratePct: string;
  readonly start: IsoDate;
  readonly maturity: IsoDate;
  readonly compounding: CompoundingKind | null;
  readonly couponFrequency: CouponFrequencyKind | null;
  readonly rating: string | null;
  /** Bonds only. Null is payout. */
  readonly repayMode: RepayMode | null;
  readonly autoRenew: boolean;
  readonly renewalRatePct: string | null;
  readonly institution: string | null;
  /** The last four characters of the account or certificate: all this app keeps. */
  readonly accountLast4: string | null;
  readonly note: string | null;
  /** The account the principal was paid from, when the person said, and what left it in that account's currency (LI-I32). */
  readonly paidVia: EntryAccount | null;
  /** The account the maturity payout is paid into, in the principal's own currency, when the person said (LI-I33). */
  readonly payoutAccountId: Uuid | null;
}

/** A later term of a deposit, as the bank renewed it. */
export interface DepositRenewal {
  readonly id: Uuid;
  readonly holdingId: Uuid;
  readonly start: IsoDate;
  readonly maturity: IsoDate;
  readonly principal: Money;
  readonly ratePct: string;
  readonly compounding: CompoundingKind;
  readonly note: string | null;
}

/** One change to a bond's rating, as the database logged it. Never written by the client. */
export interface RatingChange {
  readonly id: Uuid;
  /** The order of the changes: several can fall on one day. */
  readonly seq: number;
  readonly holdingId: Uuid;
  /** Null on the first row: the rating as first recorded. */
  readonly from: string | null;
  /** Null when a rating was removed. */
  readonly to: string | null;
  /** The day it was noticed, in IST. */
  readonly changedOn: IsoDate;
}

export interface FixedIncomeListing {
  readonly terms: readonly FixedIncomeTerms[];
  readonly renewals: readonly DepositRenewal[];
}

export interface NewFixedIncome {
  readonly householdId: Uuid;
  readonly memberId: Uuid;
  readonly name: string;
  readonly kind: 'deposit' | 'bond';
  readonly principal: Money;
  readonly ratePct: string;
  readonly start: IsoDate;
  readonly maturity: IsoDate;
  readonly compounding?: CompoundingKind;
  readonly couponFrequency?: CouponFrequencyKind;
  readonly rating?: string | null;
  readonly repayMode?: RepayMode;
  readonly autoRenew?: boolean;
  readonly renewalRatePct?: string | null;
  readonly institution?: string | null;
  readonly accountLast4?: string | null;
  /** The account the principal was paid from. Null names none; left out, an update leaves what is there (LI-I32). */
  readonly paidVia?: EntryAccount | null;
  /** The account the maturity payout is paid into, in the principal's own currency. Null names none; left out, an update leaves what is there (LI-I33). */
  readonly payoutAccountId?: Uuid | null;
  /** What the money is for, said when it is added. None when left out. */
  readonly earmark?: Earmark;
  /** What a deposit is: a PPF, an SSY, an FD. Only a deposit has one (PF-C5). */
  readonly scheme?: Scheme;
}

/** The terms of a deposit or bond that is already a holding. */
export type NewTermsForHolding = Omit<NewFixedIncome, 'memberId' | 'name' | 'earmark' | 'scheme'> & { readonly holdingId: Uuid };

export interface NewDepositRenewal {
  readonly householdId: Uuid;
  readonly holdingId: Uuid;
  readonly start: IsoDate;
  readonly maturity: IsoDate;
  readonly principal: Money;
  readonly ratePct: string;
  readonly compounding: CompoundingKind;
  readonly note?: string | null;
}

/** Everything the holdings screen needs in one load. */
export interface HoldingListing {
  readonly household: Household;
  readonly viewer: Viewer;
  readonly members: readonly Member[];
  readonly holdings: readonly Holding[];
  /** Every valuation for the household, newest first. */
  readonly valuations: readonly Valuation[];
  /** Every acquisition, oldest first — the order the FIFO matcher wants. */
  readonly lots: readonly Lot[];
  /** Every sale, oldest first. */
  readonly disposals: readonly Disposal[];
}

export interface NewHolding {
  readonly householdId: Uuid;
  readonly memberId: Uuid;
  readonly instrument: {
    readonly name: string;
    readonly kind: InstrumentKind;
    readonly symbol?: string | null;
    readonly currency: string;
    readonly exposureCurrency: string;
    readonly isForeignAsset: boolean;
    /** What a deposit is. Only a deposit has one (PF-C5). */
    readonly scheme?: Scheme;
    /** What a retirement holding is. Required for that kind and given for no other. */
    readonly retirementType?: RetirementType;
    /** Which gold a gold holding is. Required for that kind and given for no other. */
    readonly goldForm?: GoldForm;
    /** The purity of physical gold. Required for physical gold and given for nothing else. */
    readonly goldPurity?: GoldPurity;
    /** The international identifier, where the household has one: a gold ETF or fund is found by it. */
    readonly isin?: string | null;
    /** Which driver prices it and what that driver calls it; both or neither. */
    readonly priceSource?: string | null;
    readonly priceExternalId?: string | null;
    /** Which capital-gains rules apply, where the form decides it. Left out, it is not classified. */
    readonly taxAssetClass?: 'gold';
  };
  readonly quantity: Quantity;
  readonly cost?: Money | null;
  readonly openedOn?: IsoDate | null;
  /** What the money is for, said when it is added. None when left out. */
  readonly earmark?: Earmark;
}

/**
 * One acquisition, as the repository hands it out.
 *
 * `quantity` is a decimal string for the same reason `Holding.quantity` is:
 * a double cannot hold 12.3456789 exactly, and it stays a string until
 * something actually does arithmetic on it.
 */
export interface Lot {
  readonly id: Uuid;
  readonly holdingId: Uuid;
  readonly acquiredOn: IsoDate;
  readonly quantity: Quantity;
  readonly cost: Money;
  readonly kind: LotKind;
  readonly note: string | null;
  /** The account it was paid from, when the person said (LI-I28). */
  readonly paidVia: EntryAccount | null;
}

/**
 * The account a holding's entry says its money went from or into, and how much moved there, in that account's own currency as its statement shows it.
 * For an entry in the account's currency the amount is the entry's own: the cost, the proceeds, the payment. For a purchase abroad paid from a rupee
 * account it is the rupees that left. Nothing is converted: the figure is the one typed.
 */
export interface EntryAccount {
  readonly accountId: Uuid;
  readonly amount: Money;
}

export const LOT_KINDS = ['purchase', 'bonus', 'split', 'transfer', 'gift', 'esop'] as const;
export type LotKind = (typeof LOT_KINDS)[number];

/** One sale. */
export interface Disposal {
  readonly id: Uuid;
  readonly holdingId: Uuid;
  readonly disposedOn: IsoDate;
  readonly quantity: Quantity;
  readonly proceeds: Money;
  readonly kind: DisposalKind;
  readonly note: string | null;
  /** The account the proceeds were paid into, when the person said (LI-I28). */
  readonly paidVia: EntryAccount | null;
}

export const DISPOSAL_KINDS = ['sale', 'redemption', 'maturity', 'transfer', 'gift'] as const;
export type DisposalKind = (typeof DISPOSAL_KINDS)[number];

/**
 * One member's personal holdings, as a single figure.
 *
 * Never a breakdown, and the shape is the guarantee: there is nowhere to put
 * a holding or an asset class. "If a total is visible and only one entry is
 * private, the private amount can be recovered by subtraction" — a per-class
 * version of this would hand the subtraction back.
 */
export interface PersonalHoldingTotal {
  readonly memberId: Uuid;
  readonly total: Money;
  /** How many of them have never been valued, so a screen can say the sum is short. */
  readonly unvalued: number;
}

export interface NewLot {
  readonly householdId: Uuid;
  readonly holdingId: Uuid;
  readonly acquiredOn: IsoDate;
  readonly quantity: Quantity;
  readonly cost: Money;
  readonly kind?: LotKind;
  readonly note?: string | null;
  /** The account it was paid from: left out when the person does not say. */
  readonly paidVia?: EntryAccount | null;
}

export interface NewDisposal {
  readonly householdId: Uuid;
  readonly holdingId: Uuid;
  readonly disposedOn: IsoDate;
  readonly quantity: Quantity;
  readonly proceeds: Money;
  readonly kind?: DisposalKind;
  readonly note?: string | null;
  /** The account the proceeds were paid into: left out when the person does not say. */
  readonly paidVia?: EntryAccount | null;
}

export interface NewValuation {
  readonly householdId: Uuid;
  readonly holdingId: Uuid;
  readonly date: IsoDate;
  readonly quantity: Quantity;
  readonly amount: Money;
  readonly source?: ValuationSource;
  readonly note?: string | null;
}

// ─── planning: categories, budgets, and the commitments beside them ───────

export type CategoryNature = 'fixed' | 'variable';
export const CATEGORY_NATURES: readonly CategoryNature[] = ['fixed', 'variable'];

/** How often a planned figure recurs. On the plan, not on the thing planned. */
export type BudgetCadence = 'monthly' | 'yearly';
export const BUDGET_CADENCES: readonly BudgetCadence[] = ['monthly', 'yearly'];

/** What a loan or a premium is paid at. Wider than a budget's, as they are. */
export type CommitmentCadence = 'monthly' | 'quarterly' | 'half_yearly' | 'yearly';
export const COMMITMENT_CADENCES: readonly CommitmentCadence[] = [
  'monthly',
  'quarterly',
  'half_yearly',
  'yearly',
];

export interface ExpenseCategory {
  readonly id: Uuid;
  readonly name: string;
  /** Fixed means compulsory; variable means it depends on need. */
  readonly nature: CategoryNature;
  readonly parentId: Uuid | null;
  readonly isEssential: boolean;
  readonly sortOrder: number;
  readonly isArchived: boolean;
}

export interface Budget {
  readonly id: Uuid;
  readonly categoryId: Uuid;
  readonly fy: number;
  readonly cadence: BudgetCadence;
  /** Null is the ordinary case: one occurrence of the cadence. */
  readonly period: number | null;
  readonly planned: Money;
  readonly memberId: Uuid | null;
}

export type LiabilityKind =
  | 'home_loan'
  | 'vehicle_loan'
  | 'personal_loan'
  | 'education_loan'
  | 'credit_card'
  | 'loan'
  | 'other';

export const LIABILITY_KINDS: readonly LiabilityKind[] = [
  'home_loan',
  'vehicle_loan',
  'personal_loan',
  'education_loan',
  'credit_card',
  'loan',
  'other',
];

export interface Liability {
  readonly id: Uuid;
  readonly name: string;
  readonly kind: LiabilityKind;
  /** What the loan is in, and so what a payment on it is in. */
  readonly currency: string;
  readonly instalment: Money | null;
  readonly cadence: CommitmentCadence;
  readonly memberId: Uuid | null;
  readonly isClosed: boolean;
  /**
   * What is still owed. Null means nobody has said — which is not nothing
   * owed, and net worth has to tell those two apart.
   */
  readonly outstanding: Money | null;
  /** The date that balance was true. A balance without one ages into a wrong figure. */
  readonly outstandingAsOf: IsoDate | null;
  /** The card whose EMI plans this debt is, when it is one: its outstanding follows that card's statements and is not typed, and no payment is typed against it (card-cycles.md 4a, CY-I17). */
  readonly cardAccountId?: Uuid | null;
  /** The day of the month the instalment leaves, 1 to 31; null where nobody has said. The Calendar reads it for a monthly loan only. */
  readonly dueDay?: number | null;
}

export type PolicyKind =
  | 'health'
  | 'term_life'
  | 'endowment'
  | 'ulip'
  | 'money_back'
  | 'vehicle'
  | 'home'
  | 'personal_accident'
  | 'other';

export const POLICY_KINDS: readonly PolicyKind[] = [
  'health',
  'term_life',
  'endowment',
  'ulip',
  'money_back',
  'vehicle',
  'home',
  'personal_accident',
  'other',
];

export interface InsurancePolicy {
  readonly id: Uuid;
  readonly name: string;
  readonly kind: PolicyKind;
  readonly premium: Money | null;
  readonly cadence: CommitmentCadence;
  readonly memberId: Uuid | null;
  readonly isLapsed: boolean;
  readonly insurer: string | null;
  /** The last four characters of the policy number, and no more. */
  readonly policyLast4: string | null;
  /**
   * What the policy pays if it is claimed. Not money the household owns: never an input to net worth,
   * allocation or FIRE. Null where nobody has said, which is not a cover of nothing.
   */
  readonly cover: Money | null;
  readonly startedOn: IsoDate | null;
  /** The date the last premium falls due, for a policy paid over a limited term; null for no end or none recorded. */
  readonly premiumsEndOn: IsoDate | null;
  /** The IST day it lapsed, if it has: no premium falls due after it. */
  readonly lapsedOn: IsoDate | null;
  readonly renewalOn: IsoDate | null;
  readonly note: string | null;
  /** The holding that carries a hybrid policy's surrender value. */
  readonly linkedHoldingId: Uuid | null;
}

/** Everything the planning screen needs in one load. */
export interface PlanListing {
  readonly household: Household;
  readonly viewer: Viewer;
  readonly members: readonly Member[];
  readonly categories: readonly ExpenseCategory[];
  readonly budgets: readonly Budget[];
  readonly liabilities: readonly Liability[];
  readonly policies: readonly InsurancePolicy[];
  /** The tax year these budgets belong to. */
  readonly fy: number;
}

/** Raised when the caller is a member of no household at all. */
export class NoHouseholdError extends Error {
  constructor() {
    super(
      'This account is not a member of any household yet. An owner has to add you to one before there is anything to show.',
    );
    this.name = 'NoHouseholdError';
  }
}

// ─── property ──────────────────────────────────────────────────────────────

export type PropertyKind = 'land' | 'plot' | 'apartment' | 'house' | 'commercial';
export const PROPERTY_KINDS: readonly PropertyKind[] = ['land', 'plot', 'apartment', 'house', 'commercial'];

/** How a valuation was arrived at. The app never pretends a property is worth a precise number. */
export type ValuationBasis = 'own_estimate' | 'circle_rate' | 'broker' | 'registered';
export const VALUATION_BASES: readonly ValuationBasis[] = ['own_estimate', 'circle_rate', 'broker', 'registered'];

export interface Property {
  readonly id: Uuid;
  readonly member: Member;
  readonly kind: PropertyKind;
  readonly label: string;
  /** Every amount of this property is in it. */
  readonly currency: string;
  readonly purchaseDate: IsoDate;
  readonly purchaseCost: Money;
  readonly stampDuty: Money;
  readonly registration: Money;
  /** The household's share, a percentage with up to two decimal places: "100", "50", "33.33". */
  readonly sharePct: string;
  readonly isSelfOccupied: boolean;
  /** The home loan, if there is one. */
  readonly linkedLiabilityId: Uuid | null;
  readonly visibility: Visibility;
  readonly isArchived: boolean;
  /** The IST day it was archived. Its months before this still count in the history. */
  readonly archivedOn: IsoDate | null;
  readonly note: string | null;
}

export interface PropertyImprovement {
  readonly id: Uuid;
  readonly propertyId: Uuid;
  readonly date: IsoDate;
  readonly description: string;
  readonly amount: Money;
  /** Capital work adds to the cost basis; a repair is recorded and does not. */
  readonly isCapital: boolean;
  readonly isVoided: boolean;
}

export interface PropertyValuation {
  readonly id: Uuid;
  readonly propertyId: Uuid;
  readonly asOf: IsoDate;
  /** The whole property's estimated value: the household's share is applied when it is read. */
  readonly value: Money;
  readonly basis: ValuationBasis;
  readonly note: string | null;
}

/** A loan a property can be linked to, with what is still owed on it. */
export interface PropertyLoan {
  readonly id: Uuid;
  readonly name: string;
  readonly isClosed: boolean;
  readonly outstanding: Money | null;
  readonly outstandingAsOf: IsoDate | null;
}

export interface PropertyListing {
  readonly household: Household;
  /** How long a valuation may be before it is marked stale. A household setting. */
  readonly staleMonths: number;
  readonly viewer: Viewer;
  readonly members: readonly Member[];
  readonly properties: readonly Property[];
  /** Every improvement, oldest first. */
  readonly improvements: readonly PropertyImprovement[];
  /** Every valuation, newest first. */
  readonly valuations: readonly PropertyValuation[];
  readonly loans: readonly PropertyLoan[];
}

export interface NewProperty {
  readonly householdId: Uuid;
  readonly memberId: Uuid;
  readonly kind: PropertyKind;
  readonly label: string;
  readonly currency: string;
  readonly purchaseDate: IsoDate;
  readonly purchaseCost: Money;
  readonly stampDuty: Money;
  readonly registration: Money;
  readonly sharePct: string;
  readonly isSelfOccupied: boolean;
  readonly linkedLiabilityId?: Uuid | null;
  readonly note?: string | null;
}

export interface NewPropertyImprovement {
  readonly householdId: Uuid;
  readonly propertyId: Uuid;
  readonly date: IsoDate;
  readonly description: string;
  readonly amount: Money;
  readonly isCapital: boolean;
}

export interface NewPropertyValuation {
  readonly householdId: Uuid;
  readonly propertyId: Uuid;
  readonly asOf: IsoDate;
  readonly value: Money;
  readonly basis: ValuationBasis;
  readonly note?: string | null;
}

// ─── retirement: a PPF's account and entries, and the notified rate ──────────────

/** A PPF's account: where it is and the balance it was opened from, as at a day. The balance now is worked out, never stored. */
export interface PpfAccount {
  readonly holdingId: Uuid;
  readonly institution: string | null;
  readonly accountLast4: string | null;
  readonly openingDate: IsoDate;
  readonly openingBalance: Money;
  /** The day the account was opened, or null where nobody has said: not `openingDate`, which is the day the opening balance is as at. */
  readonly openedOn: IsoDate | null;
  readonly note: string | null;
}

/** A payment into a PPF, or a withdrawal out of it as a negative amount. */
export interface PpfEntryRow {
  readonly id: Uuid;
  readonly holdingId: Uuid;
  readonly date: IsoDate;
  readonly amount: Money;
  readonly note: string | null;
  readonly isVoided: boolean;
  /** The account a payment was paid from, or a withdrawal paid into, when the person said. */
  readonly paidVia: EntryAccount | null;
}

/** The rate the government notified, by the day it took effect: the same for every household. */
export interface SchemeRate {
  readonly scheme: 'ppf';
  readonly effectiveFrom: IsoDate;
  /** A percentage a year to three places, as text: "7.100". */
  readonly ratePct: string;
}

/**
 * The household's typed gold rate for a purity on a day (docs/design/gold.md section 3). Appended, never changed: a value uses the
 * latest on or before its date.
 */
export interface GoldRateRow {
  readonly id: Uuid;
  readonly purity: GoldPurity;
  /** Per gram, in minor units of its currency. */
  readonly perGram: Money;
  /** The day the rate is for, which is not always the day it was typed. */
  readonly asAt: IsoDate;
  /** When it was typed, which breaks a tie between two rates for one day: the later wins. */
  readonly typedAt: string;
  /** The account that typed it, shown as who by. */
  readonly typedBy: Uuid;
}

export interface NewGoldRate {
  readonly householdId: Uuid;
  readonly purity: GoldPurity;
  readonly perGram: Money;
  readonly asAt: IsoDate;
}

/**
 * What is needed to add gold. Physical gold is grams of a purity and a cost; a gold ETF or fund is units, priced like any fund.
 * Either way what is stored is a holding and its first lot.
 */
export interface NewGold {
  readonly householdId: Uuid;
  readonly memberId: Uuid;
  /** What it is called in the list: Necklace, Coin, Axis Gold ETF. */
  readonly name: string;
  readonly form: GoldForm;
  /** Physical gold only. */
  readonly purity?: GoldPurity | null;
  /** Grams for physical gold, units for an ETF or a fund: a decimal string. */
  readonly quantity: Quantity;
  readonly boughtOn: IsoDate;
  /** What it cost in all. A gift or an inheritance is nothing (GD-I8 stores one figure, whichever way it was typed). */
  readonly cost: Money;
  /** Received, not bought: the lot is a gift and what it cost is not known. */
  readonly isGift?: boolean;
  /** How the cost was typed, for the lot's note: the price paid, or the rate per gram that day. */
  readonly costNote?: string | null;
  /** A gold ETF or fund: its ISIN, which is also what the price driver finds it by. */
  readonly isin?: string | null;
  /** A gold ETF or fund: what a unit is worth today, where the household has it. Recorded as the first reading. */
  readonly worth?: Money | null;
  readonly earmark?: Earmark;
}

export interface PpfListing {
  readonly accounts: readonly PpfAccount[];
  /** Every entry, voided ones included, oldest first. */
  readonly entries: readonly PpfEntryRow[];
  readonly rates: readonly SchemeRate[];
}

export interface NewPpfEntry {
  readonly householdId: Uuid;
  readonly holdingId: Uuid;
  readonly date: IsoDate;
  /** A payment in is positive; a withdrawal is negative. */
  readonly amount: Money;
  readonly note?: string | null;
  /** The account it was paid from, or into for a withdrawal. Rupees: the account is a rupee account. */
  readonly accountId?: Uuid | null;
}

/** What is needed to add a retirement holding: an EPF and an NPS are a holding and a reading, a PPF is also an account. */
export type NewRetirement =
  | {
      readonly type: 'epf';
      readonly householdId: Uuid;
      readonly memberId: Uuid;
      readonly name: string;
      readonly currency: string;
      readonly earmark?: Earmark;
    }
  | {
      readonly type: 'nps';
      readonly householdId: Uuid;
      readonly memberId: Uuid;
      readonly name: string;
      readonly currency: string;
      /** The units held, a decimal string of up to eight places. */
      readonly units: Quantity;
      readonly earmark?: Earmark;
    }
  | {
      readonly type: 'ppf';
      readonly householdId: Uuid;
      readonly memberId: Uuid;
      readonly name: string;
      readonly currency: string;
      readonly institution?: string | null;
      readonly accountLast4?: string | null;
      /** The balance it is worked out from and the day it is as at: a 31 March credit, or the day it opened. */
      readonly openingDate: IsoDate;
      readonly openingBalance: Money;
      /** The day the account was opened, if it is known: the Calendar works its maturity from it. */
      readonly openedOn?: IsoDate | null;
      readonly earmark?: Earmark;
    };

// ───────────────────────────────────────────── recurring rules

export type RecurringCadence = 'monthly' | 'quarterly' | 'half_yearly' | 'yearly';

export const RECURRING_CADENCES: readonly RecurringCadence[] = ['monthly', 'quarterly', 'half_yearly', 'yearly'];

export type RuleStatus = 'active' | 'paused' | 'archived';

export const RULE_STATUSES: readonly RuleStatus[] = ['active', 'paused', 'archived'];

/** How an expense entry arrived: typed by a person, shared into the app, posted by a recurring rule, or imported from a statement. */
export type CapturedVia = 'typed' | 'shared' | 'rule' | 'import';

export const CAPTURED_VIA: readonly CapturedVia[] = ['typed', 'shared', 'rule', 'import'];

/** What recurs: a category, a member, an amount, how often and on which day (docs/design/spending-capture.md section 3). */
export interface RecurringRule {
  readonly id: Uuid;
  readonly householdId: Uuid;
  readonly name: string;
  readonly categoryId: Uuid;
  readonly memberId: Uuid;
  readonly amount: Money;
  readonly cadence: RecurringCadence;
  /** The day of the month, 1 to 28. */
  readonly dueDay: number;
  /** The next day it falls due and has not been posted. */
  readonly nextDue: IsoDate;
  readonly payee: string | null;
  readonly method: PaymentMethod | null;
  readonly visibility: Visibility;
  readonly autoPost: boolean;
  readonly reminderDays: number;
  readonly status: RuleStatus;
}

export interface NewRecurringRule {
  readonly householdId: Uuid;
  readonly name: string;
  readonly categoryId: Uuid;
  readonly memberId: Uuid;
  readonly amount: Money;
  readonly cadence: RecurringCadence;
  /** The first day it falls due. Its day of the month is the rule's due day (1 to 28). */
  readonly firstDue: IsoDate;
  readonly payee?: string | null;
  readonly method?: PaymentMethod | null;
  readonly visibility?: Visibility;
  readonly autoPost?: boolean;
  readonly reminderDays?: number;
}

/** What may change on a rule. A new due day comes with the day it next falls due, which must be on it. */
export interface RecurringRulePatch {
  readonly name?: string;
  readonly categoryId?: Uuid;
  readonly memberId?: Uuid;
  readonly amount?: Money;
  readonly cadence?: RecurringCadence;
  readonly nextDue?: IsoDate;
  readonly payee?: string | null;
  readonly method?: PaymentMethod | null;
  readonly autoPost?: boolean;
  readonly reminderDays?: number;
  readonly status?: RuleStatus;
}

// ─────────────────────────────────────────────────────────── ledger and income
// docs/design/ledger-income.md; the schema is supabase/migrations/20261114120000_ledger_income.sql.

export type AccountType = 'savings' | 'current' | 'card';
export const ACCOUNT_TYPES: readonly AccountType[] = ['savings', 'current', 'card'];

/**
 * An account of the household: a savings or current account, or a card. Cash is not one. Only its last four characters are kept. There is no private
 * account (decisions.md, 16 November 2026): every account is the household's, and a contributor reads their own and an owner or a partner reads all.
 */
export interface Account {
  readonly id: Uuid;
  readonly householdId: Uuid;
  readonly memberId: Uuid;
  readonly name: string;
  readonly institution: string | null;
  readonly type: AccountType;
  readonly currency: string;
  readonly last4: string | null;
  readonly isForeign: boolean;
  readonly openedOn: IsoDate | null;
  readonly isArchived: boolean;
  /** The day it was archived, in India: an account is in the closes of the months up to and including it. */
  readonly archivedOn?: IsoDate | null;
  /** When a card's month closes: at month end (the default, and absent) or on its statement date (docs/design/card-cycles.md). Always month end for a bank account. */
  readonly cycleEnds?: 'month_end' | 'statement';
  /** The first month a card is on its statement date, `YYYY-MM`; the months before it were closed at month end and stay as they were (card-cycles.md 6.1). Absent is every month. */
  readonly cycleFrom?: string;
}

export interface NewAccount {
  readonly householdId: Uuid;
  readonly memberId: Uuid;
  readonly name: string;
  readonly institution?: string | null;
  readonly type: AccountType;
  readonly currency: string;
  readonly last4?: string | null;
  readonly isForeign?: boolean;
  readonly openedOn?: IsoDate | null;
  /** When a card's month closes; absent is at month end (card-cycles.md). Only a card may close on its statement date. */
  readonly cycleEnds?: 'month_end' | 'statement';
}

/** What may change on an account. It is archived and never deleted. */
export interface AccountPatch {
  readonly name?: string;
  /** Type, currency and where it is held are fixed once the account has a credit, a transfer or a balance; the screen offers them only before. */
  readonly type?: AccountType;
  readonly currency?: string;
  readonly isForeign?: boolean;
  readonly institution?: string | null;
  readonly last4?: string | null;
  readonly archived?: boolean;
  /** A card's month closes at month end or on its statement date; applies to every month, either way (card-cycles.md 6). */
  readonly cycleEnds?: 'month_end' | 'statement';
}

export type BalanceSource = 'typed' | 'statement';
export const BALANCE_SOURCES: readonly BalanceSource[] = ['typed', 'statement'];

/** The payment a card statement asks for: the statement's date, the day it is due and the sum, in the card's currency (docs/design/calendar.md section 9, question 5). Read as the card is. */
export interface CardPaymentDue {
  readonly id: Uuid;
  readonly householdId: Uuid;
  readonly accountId: Uuid;
  readonly statementOn: IsoDate;
  readonly dueOn: IsoDate;
  readonly amount: Money;
}

/** A balance of an account as at a day: for a card, the amount due, positive. */
export interface AccountBalance {
  readonly id: Uuid;
  readonly householdId: Uuid;
  readonly accountId: Uuid;
  readonly asAt: IsoDate;
  readonly balance: Money;
  readonly source: BalanceSource;
  readonly note: string | null;
  /** For a card's due: what was converted to EMI plans in the cycle, and the principal of the instalments billed in it (card-cycles.md 4a). Absent is none. */
  readonly emiConvertedMinor?: bigint;
  readonly emiPrincipalMinor?: bigint;
}

export interface NewBalance {
  readonly householdId: Uuid;
  readonly accountId: Uuid;
  readonly asAt: IsoDate;
  readonly balance: Money;
  readonly note?: string | null;
  /** For a card's due: what was converted to EMI plans in the cycle and the principal of the instalments billed in it (card-cycles.md 4a). Left out, the row's figures are not touched. */
  readonly emiConvertedMinor?: bigint;
  readonly emiPrincipalMinor?: bigint;
}

export type CreditSource = 'typed' | 'rule' | 'import';
export const CREDIT_SOURCES: readonly CreditSource[] = ['typed', 'rule', 'import'];

/** One thing that came in, with exactly one category. Voided, never deleted. */
export interface Credit {
  readonly id: Uuid;
  readonly householdId: Uuid;
  readonly memberId: Uuid;
  /** The account it was credited to, or null: accounts are optional, and a credit with none still counts as came in (LI-I4). */
  readonly accountId: Uuid | null;
  readonly category: CreditCategory;
  readonly amount: Money;
  readonly date: IsoDate;
  readonly visibility: Visibility;
  readonly source: CreditSource;
  /** For a credit confirmed from a rule: the rule and the due date it answers. */
  readonly ruleId: Uuid | null;
  readonly dueDate: IsoDate | null;
  readonly payer: string | null;
  readonly note: string | null;
  readonly isVoided: boolean;
}

export interface NewCredit {
  readonly householdId: Uuid;
  readonly memberId: Uuid;
  /** Omitted or null for money that came in outside the accounts added. */
  readonly accountId?: Uuid | null;
  readonly category: CreditCategory;
  readonly amount: Money;
  readonly date: IsoDate;
  /** Private for income and the household's for a refund unless it says otherwise. Only the member it belongs to can make it private. */
  readonly visibility?: Visibility;
  readonly payer?: string | null;
  readonly note?: string | null;
  /** Set when a credit is confirmed from a rule's expected one. */
  readonly rule?: { readonly ruleId: Uuid; readonly dueDate: IsoDate };
}

/** What may change on a credit. A credit is corrected here until a figure has been relied on, and voided after. */
export interface CreditPatch {
  readonly accountId?: Uuid | null;
  /** Whose income it is. An owner or a partner may move a credit to another member; a contributor's own stay their own. */
  readonly memberId?: Uuid;
  readonly category?: CreditCategory;
  readonly amount?: Money;
  readonly date?: IsoDate;
  readonly visibility?: Visibility;
  readonly payer?: string | null;
  readonly note?: string | null;
}

/** One payment on a loan: all of what left, principal and interest (docs/design/ledger-income.md section 4c). */
export interface LoanPayment {
  readonly id: Uuid;
  readonly householdId: Uuid;
  readonly liabilityId: Uuid;
  readonly amount: Money;
  readonly date: IsoDate;
  /** The account it left, in the loan's currency, or null: not said, and the close does not count it. */
  readonly accountId: Uuid | null;
  readonly note: string | null;
  readonly isVoided: boolean;
}

export interface NewLoanPayment {
  readonly householdId: Uuid;
  readonly liabilityId: Uuid;
  readonly amount: Money;
  readonly date: IsoDate;
  readonly accountId?: Uuid | null;
  readonly note?: string | null;
}

/** A move between two of the household's own accounts, a card payment among them. Neither income nor spent. */
export interface Transfer {
  readonly id: Uuid;
  readonly householdId: Uuid;
  readonly fromAccountId: Uuid;
  readonly toAccountId: Uuid;
  readonly amount: Money;
  readonly date: IsoDate;
  readonly source: 'typed' | 'import';
  readonly note: string | null;
  readonly isVoided: boolean;
}

export interface NewTransfer {
  readonly householdId: Uuid;
  readonly fromAccountId: Uuid;
  readonly toAccountId: Uuid;
  readonly amount: Money;
  readonly date: IsoDate;
  readonly note?: string | null;
}

/** A recurring credit: a salary or other income rule. It never posts by itself; an expected credit counts only once it is confirmed. */
export interface IncomeRule {
  readonly id: Uuid;
  readonly householdId: Uuid;
  readonly name: string;
  readonly memberId: Uuid;
  /** The account the money arrives in, or null when the household has added none (LI-I4). */
  readonly accountId: Uuid | null;
  readonly category: CreditCategory;
  readonly amount: Money;
  readonly cadence: RecurringCadence;
  /** The day of the month, 1 to 28. */
  readonly dueDay: number;
  readonly nextDue: IsoDate;
  readonly visibility: Visibility;
  readonly reminderDays: number;
  readonly status: RuleStatus;
}

export interface NewIncomeRule {
  readonly householdId: Uuid;
  readonly name: string;
  readonly memberId: Uuid;
  /** Omitted or null for a household with no accounts. */
  readonly accountId?: Uuid | null;
  readonly category: CreditCategory;
  readonly amount: Money;
  readonly cadence: RecurringCadence;
  /** The first day it falls due. Its day of the month is the rule's due day. */
  readonly firstDue: IsoDate;
  readonly visibility?: Visibility;
  readonly reminderDays?: number;
}

export interface IncomeRulePatch {
  readonly name?: string;
  /** Who sees the credits it writes from now on; only the member the rule belongs to can make them private. */
  readonly visibility?: Visibility;
  readonly accountId?: Uuid | null;
  readonly amount?: Money;
  readonly cadence?: RecurringCadence;
  readonly nextDue?: IsoDate;
  readonly reminderDays?: number;
  readonly status?: RuleStatus;
}

/** The Tax screen's typed gross figure for a member, tax year and head. Never derived from the credits. */
export interface TaxInputRecord {
  readonly id: Uuid;
  readonly householdId: Uuid;
  readonly memberId: Uuid;
  /** `'2026-27'`: 1 April to 31 March, in India. */
  readonly taxYear: string;
  readonly head: TaxHead;
  readonly amount: Money;
  readonly tds: Money | null;
  readonly source: TaxSource;
  /** Whoever typed it, who can read it as the member can. */
  readonly typedBy: Uuid;
  /** The day in India it was last typed or corrected: the source pill's date. */
  readonly updatedOn: IsoDate;
}

export interface NewTaxInput {
  readonly householdId: Uuid;
  readonly memberId: Uuid;
  readonly taxYear: string;
  readonly head: TaxHead;
  readonly amount: Money;
  readonly tds?: Money | null;
  readonly source: TaxSource;
}

/**
 * The cash reserve as at a day, for the whole household, every account included: the latest balance of each account, a
 * card's taken off, per currency, with how many accounts had a balance and how many there are (*2 of 3 accounts*). No account, no member.
 */
export interface CashReserve {
  readonly reserve: Money;
  readonly counted: number;
  readonly total: number;
}

/**
 * What a month close needs of the money the caller cannot read: sums per currency, of other members' private credits and the entries of their
 * private holdings. Every account is read, so none is hidden. No account, no member, no balance. The field names are the domain's `MonthUnreadable`.
 */
export interface PrivateClose {
  readonly currency: string;
  readonly left: bigint;
  readonly outside: bigint;
  readonly refunds: bigint;
  readonly cameIn: bigint;
  /** Money paid into, and taken out of, holdings that the caller's own screen does not add (LI-I30). */
  readonly intoHoldings: bigint;
  readonly outOfHoldings: bigint;
}

/**
 * A person's stated total of what the household spent on living in a month that has ended, in one currency (docs/design/spending-capture.md section 11).
 * Not derived and not a balance. Voided and stated again, never edited; an owner and a partner read and write it, nobody else.
 */
export interface SpendStatement {
  readonly id: Uuid;
  readonly householdId: Uuid;
  /** The month it is about, `YYYY-MM` (IST). */
  readonly month: string;
  readonly amount: Money;
  readonly note: string | null;
}

/** What came in and what was refunded in a period, for the whole household, private credits included. One line per currency. */
export interface MoneyTotals {
  readonly cameIn: Money;
  readonly refunds: Money;
}

/** The household's yearly salary and business income, the sum over its earners, per currency. */
export interface YearlyIncomeTotals {
  readonly yearlySalary: Money;
  readonly yearlyBusiness: Money;
}
