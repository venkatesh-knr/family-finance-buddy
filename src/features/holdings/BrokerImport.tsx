/**
 * Import a broker's file: Zerodha's holdings statement and tradewise exits, INDmoney's holdings and trades (docs/build-plan.md step 7c; docs/decisions.md, "Broker files" and "The broker import
 * boards"; docs/design/vibrant-canvas.html, BrokerImportChoose to BrokerImportConfirm, and BrokerImportShareOrEtf).
 *
 * A page of its own, reached from Import on Holdings, in three steps and a result: choose the files, check what each would write, then a summary with Import. Several files at once, each read on
 * this device (nothing is uploaded, and the files are not kept); one that cannot be read and a tax summary are left out and the rest go ahead. *Whose holdings are these?* applies to every file in the
 * one import. Nothing is written until Import, and Import asks for a fresh authenticator code first, checked before anything is written, as the statement import does (docs/later.md, "A fresh
 * authenticator code before an import").
 *
 * The preview shows no gain figure, the broker's or the app's. The broker's average price appears only in words, with *Not counted as cost*; cost and return come from purchases alone.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { formatIsoDate } from '../../lib/dates.ts';
import { readWorkbookFile } from '../../lib/workbookFile.ts';
import {
  averagePriceWords,
  confirmSentences,
  coverageNote,
  fileRefusalSentence,
  fileSummary,
  noteSentence,
  refusalSentence,
  statedWords,
  type Moment,
  type StatedLine,
  type StatedOutcome,
} from '../../domain/broker/preview.ts';
import type { PlanNote, Refusal } from '../../domain/broker/plan.ts';
import { readBrokerWorkbook } from '../../domain/broker/read.ts';
import { verifyTotpCode } from '../../repo/auth.ts';
import { importBrokerFile, readExistingPositions, type BrokerImportOutcome } from '../../repo/brokerImport.ts';
import type { HoldingListing } from '../../repo/types.ts';
import { Select } from '../../ui/Select.tsx';
import { Button, Field, Loading, Pill, Problem, RequiredKey } from '../../ui/primitives.tsx';
import { differingKinds, newTickersToAsk, type TickerToAsk } from './brokerKinds.ts';
import type { HeldRecord } from '../../domain/broker/preview.ts';
import { buildPreview, canImport, CODE_PROBLEM, isSixDigitCode, leftOutSentence, specsFor, type BrokerPreview, type ChosenFile, type StockCard } from './brokerImportModel.ts';

type Step = 'choose' | 'kinds' | 'preview' | 'confirm' | 'done';

const HEADINGS: Record<Step, string> = {
  choose: 'Zerodha or INDmoney · read on this device',
  kinds: 'Say which are ETFs',
  preview: 'Check what it would write, then import',
  confirm: 'Check, then import',
  done: 'Done',
};

const OUTCOME_TAG: Record<StatedOutcome, string> = {
  new: 'New',
  replaces: 'Replaces',
  already_in: 'Already in',
  older: 'Older, not written',
  differs: 'Not written',
};

// ── marks ───────────────────────────────────────────────────────────────────────────────────────────

/** Something not written, and nothing here can put it right: the filled coral mark, the word, and an alert. */
function Refused({ children }: { children: string }) {
  return (
    <p className="broker-refused" role="alert">
      <span className="notice-mark" aria-hidden="true">
        !
      </span>
      <span>
        <b>Refused.</b> {children}
      </span>
    </p>
  );
}

/** Something written with a note to act on later: the brass ring and the word. A note, so no alert. */
function Check({ children }: { children: string }) {
  return (
    <p className="broker-check">
      <span className="notice-mark" aria-hidden="true">
        !
      </span>
      <span>
        <b>Check:</b> {children}
      </span>
    </p>
  );
}

/** A neutral note: the caveat marker, drawn and not a control. */
function Neutral({ children }: { children: string }) {
  return (
    <p className="broker-note">
      <span className="caveat-mark caveat-info" aria-hidden="true">
        <span>i</span>
      </span>
      <span>{children}</span>
    </p>
  );
}

// ── the parts of the preview ────────────────────────────────────────────────────────────────────────

function StockPanel({ stock }: { stock: StockCard }) {
  return (
    <section className="card" aria-label={stock.symbol}>
      <div className="broker-stock-head">
        <div className="min-w-0">
          <span className="text-body font-semibold">{stock.symbol}</span> {stock.name !== null && <span className="note">{stock.name}</span>}
        </div>
        <span className="broker-stock-count" style={stock.refusal === null ? undefined : { color: 'var(--coral)' }}>
          {stock.heading}
        </span>
      </div>
      {stock.refusal !== null ? (
        <>
          <Refused>{refusalSentence(stock.refusal, 'will')}</Refused>
          <p className="note mt-2">The other stocks still go ahead. To bring {stock.symbol} in, check its purchases on the holding, then import this file again.</p>
        </>
      ) : (
        <div>
          {stock.rows.map((row, at) => (
            <div key={`${row.text}-${String(at)}`} className="broker-row">
              <div className="broker-row-line">
                <div className="broker-row-text text-caption" style={{ color: 'var(--ink)' }}>
                  {row.text}
                </div>
                <span className="broker-row-tag">{row.tag === 'writes' ? 'Writes' : 'Already in'}</span>
              </div>
              {row.detail !== null && <div className="broker-row-detail">{row.detail}</div>}
            </div>
          ))}
          {stock.notes.map((note) => (
            <Check key={note.kind}>{noteSentence(note, 'will')}</Check>
          ))}
        </div>
      )}
    </section>
  );
}

function StatedPanel({ title, lines }: { title: string; lines: readonly StatedLine[] }) {
  return (
    <section className="card" aria-label={title}>
      <h2 className="card-title font-sans mb-1.5">
        {title} · {lines.length}
      </h2>
      <div>
        {lines.map((line) => {
          const price = line.outcome === 'new' || line.outcome === 'replaces' ? averagePriceWords(line.stated) : null;
          const cover = coverageNote(line);
          return (
            <div key={`${line.stated.symbol}-${line.stated.isin ?? ''}`} className="broker-row">
              <div className="broker-row-line">
                <div className="broker-row-text text-caption" style={{ color: 'var(--ink)' }}>
                  <b className="font-semibold">{line.stated.symbol}</b> {line.stated.etf === true && <span className="note">· ETF </span>}
                  {line.stated.name !== null && line.stated.name !== line.stated.symbol && <span className="note">· {line.stated.name}</span>}
                </div>
                <span className="broker-row-tag">{OUTCOME_TAG[line.outcome]}</span>
              </div>
              {statedWords(line).map((sentence) => (
                <div key={sentence} className="broker-row-detail">
                  {sentence}
                </div>
              ))}
              {price !== null && (
                <div className="broker-row-detail">
                  {price} <Pill tone="neutral">Not counted as cost</Pill>
                </div>
              )}
              {cover !== null && <Neutral>{cover}</Neutral>}
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** The kinds of file that read, in the order the first of each was chosen. */
const kindsIn = (files: readonly ChosenFile[]): ('holdings' | 'exits' | 'trades')[] => [...new Set(files.flatMap((file) => (file.read.ok ? [file.read.what] : [])))];

/** The stated lines under the titles the board gives: shares and ETFs, US stocks, mutual funds. */
function statedGroups(lines: readonly StatedLine[]): { title: string; lines: StatedLine[] }[] {
  const groups = [
    { title: 'Shares and ETFs', lines: lines.filter((line) => line.stated.instrument === 'equity') },
    { title: lines.some((line) => line.stated.instrument === 'us_stock' && line.stated.etf === true) ? 'US stocks and ETFs' : 'US stocks', lines: lines.filter((line) => line.stated.instrument === 'us_stock') },
    { title: 'Mutual funds', lines: lines.filter((line) => line.stated.instrument === 'mutual_fund') },
  ];
  return groups.filter((group) => group.lines.length > 0);
}

// ── share or ETF ────────────────────────────────────────────────────────────────────────────────────

/** Instruments recorded as shares that a file calls ETFs: said, and never changed by the import. */
function Differing({ items }: { items: readonly { symbol: string; sentence: string }[] }) {
  return (
    <section className="card" aria-label="Already in your records">
      <h2 className="card-title font-sans mb-1.5">Already in your records</h2>
      {items.map((item) => (
        <div key={item.symbol} className="broker-row">
          <div className="text-caption font-semibold">{item.symbol}</div>
          <Check>{item.sentence}</Check>
        </div>
      ))}
    </section>
  );
}

/** The step before the preview: which of the tickers new to the records are ETFs (board BrokerImportShareOrEtf). */
function Kinds({ asked, ticked, onToggle }: { asked: readonly TickerToAsk[]; ticked: ReadonlySet<string>; onToggle: (key: string) => void }) {
  // Only those still ticked: a sentence saying a box is ticked must stop once it is not.
  const preTicked = asked.filter((each) => each.ticked && ticked.has(each.key)).map((each) => each.symbol);
  return (
    <>
      <p className="note">These files do not say whether each is a share or an ETF. Tick the ETFs. The rest are recorded as shares.</p>
      <section className="card" aria-label="New to your records">
        <h2 className="card-title font-sans mb-1.5">New to your records · {asked.length}</h2>
        {asked.map((each) => (
          <label key={each.key} className="broker-row flex min-h-11 cursor-pointer items-center gap-3">
            <input
              type="checkbox"
              className="h-5 w-5 shrink-0"
              checked={ticked.has(each.key)}
              onChange={() => {
                onToggle(each.key);
              }}
            />
            <span className="min-w-0">
              <span className="block text-body font-semibold">{each.symbol}</span>
              <span className="note block">{each.name ?? 'The file gives no name'}</span>
            </span>
          </label>
        ))}
      </section>
      {preTicked.length > 0 && (
        <p className="note">
          {preTicked.join(', ')} {preTicked.length === 1 ? 'is' : 'are'} ticked because INDmoney’s own name for {preTicked.length === 1 ? 'it' : 'each'} says ETF. Check the others.
        </p>
      )}
    </>
  );
}

// ── the screen ──────────────────────────────────────────────────────────────────────────────────────

export function BrokerImport({ listing, onBack, onImported }: { listing: HoldingListing | null; onBack: () => void; onImported: () => void }) {
  const [step, setStep] = useState<Step>('choose');
  const [files, setFiles] = useState<readonly ChosenFile[]>([]);
  const [reading, setReading] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [preview, setPreview] = useState<BrokerPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<BrokerImportOutcome | null>(null);
  const [code, setCode] = useState('');
  const [held, setHeld] = useState<ReadonlyMap<string, HeldRecord>>(new Map());
  const [asked, setAsked] = useState<readonly TickerToAsk[]>([]);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const heading = useRef<HTMLHeadingElement>(null);
  const picker = useRef<HTMLInputElement>(null);

  const viewer = listing?.viewer ?? null;
  const members = useMemo(() => (listing?.members ?? []).filter((member) => !member.isArchived), [listing]);
  // A contributor writes only under their own name (the policies refuse anything else), so they are not offered a choice.
  const mayChoose = viewer?.canFileForOthers === true && members.length > 1;
  const memberId = mayChoose ? (picked ?? viewer?.memberId ?? '') : (viewer?.memberId ?? '');
  const memberName = members.find((member) => member.id === memberId)?.displayName ?? '';
  // Said as the boards say it, by name; the choice above marks which one is the viewer.
  const forWhom = memberName;

  // A step takes focus when it opens, so a screen reader hears where it is.
  useEffect(() => {
    heading.current?.focus();
  }, [step]);

  if (listing === null || viewer === null) return <Loading />;
  if (!viewer.canRecord) return <p className="note">Only a member who can record can import a broker’s file.</p>;

  async function choose(list: FileList | null): Promise<void> {
    const chosen = Array.from(list ?? []);
    if (chosen.length === 0) return;
    setReading(true);
    setProblem(null);
    const read = await Promise.all(
      chosen.map(async (file): Promise<ChosenFile> => {
        try {
          return { name: file.name, read: readBrokerWorkbook(await readWorkbookFile(await file.arrayBuffer())) };
        } catch {
          return { name: file.name, read: { ok: false, refusal: { kind: 'unreadable', why: 'it could not be opened as an Excel workbook.' } } };
        }
      }),
    );
    setFiles(read);
    setPreview(null);
    setReading(false);
  }

  async function toPreview(): Promise<void> {
    if (listing === null) return;
    setBusy(true);
    setProblem(null);
    try {
      const records = await readExistingPositions(listing.household.id, memberId, specsFor(files));
      const questions = newTickersToAsk(files, records);
      const ticks = new Set(questions.filter((each) => each.ticked).map((each) => each.key));
      setHeld(records);
      setAsked(questions);
      setTicked(ticks);
      if (questions.length > 0) setStep('kinds');
      else {
        setPreview(buildPreview(files, records));
        setStep('preview');
      }
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'What you already hold could not be read, so nothing can be checked.');
    } finally {
      setBusy(false);
    }
  }

  async function doImport(): Promise<void> {
    if (listing === null || preview === null) return;
    if (!isSixDigitCode(code)) {
      setProblem(CODE_PROBLEM);
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      // The code is checked first and nothing is written if it is refused: an import writes to the household's record, so the session's earlier second factor is not enough.
      await verifyTotpCode(code);
      // No label: a broker's file name carries the client's ID, and a batch is only ever described by what it wrote.
      const written = await importBrokerFile({ householdId: listing.household.id, memberId, label: null, positions: preview.write.positions, stated: preview.write.stated });
      setOutcome(written);
      setStep('done');
      onImported();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'That import could not be written. Nothing was doubled: run it again to write the rest.');
    } finally {
      setBusy(false);
    }
  }

  const leftOut = leftOutSentence(files);
  const readFiles = files.filter((file) => file.read.ok);
  const differing = differingKinds(files, held);

  return (
    <div className="broker-page" data-testid="broker-import">
      {/* On a phone the app's own bar names the screen and goes back; from a tablet up this is the head of the page. */}
      <div className="hidden sm:block">
        <button type="button" className="quiet-button" onClick={onBack}>
          ‹ Holdings
        </button>
        <h1 className="mt-1 text-[1.5rem] font-semibold">Import a broker’s file</h1>
      </div>

      {/* The step's name, as the artboards draw it: the one line under the title. */}
      <h2 ref={heading} tabIndex={-1} className="text-caption outline-none" style={{ color: 'var(--ink-2)' }} data-testid="broker-step">
        {HEADINGS[step]}
      </h2>

      {step === 'choose' && (
        <>
          <p className="note">
            Choose a Zerodha or INDmoney Excel file, or several together. They are read on this device: nothing is uploaded, and the files are not kept. You see what each would write before anything is.
          </p>

          {mayChoose ? (
            <Select
              label="Whose holdings are these?"
              hint="Everything in these files is written as this member’s."
              value={memberId}
              onChange={(event) => {
                setPicked(event.target.value);
              }}
            >
              {members.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.id === viewer.memberId ? `${member.displayName} (you)` : member.displayName}
                </option>
              ))}
            </Select>
          ) : (
            <p className="note">
              Everything in these files is written as {forWhom}’s.
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <span className="label w-full">Files</span>
            <label className="btn btn-quiet broker-choose">
              {reading ? 'Reading…' : 'Choose files'}
              <input
                ref={picker}
                type="file"
                multiple
                className="sr-only"
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                data-testid="broker-files"
                disabled={reading || busy}
                onChange={(event) => {
                  void choose(event.target.files);
                  // The same file chosen again must still read, so the input is cleared.
                  event.target.value = '';
                }}
              />
            </label>
            <span className="note">{files.length === 0 ? 'No file chosen' : files.length === 1 ? '1 file' : `${String(files.length)} files`}</span>
          </div>

          {files.length === 0 ? (
            <section className="card" aria-label="What it reads">
              <h2 className="card-title font-sans mb-1.5">What it reads</h2>
              <div className="broker-row">
                <div className="text-caption">
                  <b className="font-semibold">Zerodha holdings statement</b>
                  <br />
                  <span className="note">What you held on a day, and the broker’s average price</span>
                </div>
              </div>
              <div className="broker-row">
                <div className="text-caption">
                  <b className="font-semibold">Zerodha tradewise exits</b>
                  <br />
                  <span className="note">Each sale, and the purchase it closed</span>
                </div>
              </div>
              <div className="broker-row">
                <div className="text-caption">
                  <b className="font-semibold">INDmoney holdings and trades</b>
                  <br />
                  <span className="note">US stocks, in dollars</span>
                </div>
              </div>
            </section>
          ) : (
            <section className="card" aria-label="Files chosen">
              <h2 className="card-title font-sans mb-1.5">{files.length === 1 ? '1 file chosen' : `${String(files.length)} files chosen`}</h2>
              {files.map((file, at) => (
                <div key={`${file.name}-${String(at)}`} className="broker-row" style={{ display: 'flex', gap: '0.625rem', alignItems: 'flex-start' }}>
                  {!file.read.ok && (
                    <span className="notice-mark" aria-hidden="true" style={{ background: 'var(--coral)', borderColor: 'var(--coral)', color: 'var(--surface)', marginBlockStart: '0.35em' }}>
                      !
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="broker-file-name">{file.name}</div>
                    {file.read.ok ? (
                      <>
                        <div className="broker-row-detail">
                          {file.read.description} · {file.read.lines === 1 ? '1 line' : `${String(file.read.lines)} lines`} read
                        </div>
                        {file.read.skipped.map((sentence) => (
                          <div key={sentence} className="broker-row-detail">
                            {sentence}
                          </div>
                        ))}
                      </>
                    ) : (
                      <div className="broker-row-detail" role="alert" style={{ color: 'var(--coral)' }}>
                        <b>Refused.</b> {fileRefusalSentence(file.read.refusal)}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </section>
          )}

          {leftOut !== null && (
            <p className="note" data-testid="left-out">
              {leftOut}
            </p>
          )}

          {problem !== null && <Problem>{problem}</Problem>}

          {/* No Next while no file has read. Where every file was refused, the way on is to choose others. */}
          <div className="broker-foot">
            {readFiles.length > 0 ? (
              <Button
                type="button"
                disabled={reading || busy}
                onClick={() => {
                  void toPreview();
                }}
              >
                {busy ? 'Reading what you hold…' : 'Next'}
              </Button>
            ) : (
              files.length > 0 && (
                <Button
                  type="button"
                  disabled={reading}
                  onClick={() => {
                    picker.current?.click();
                  }}
                >
                  Choose other files
                </Button>
              )
            )}
            <button type="button" className="btn btn-quiet" onClick={onBack}>
              Cancel
            </button>
          </div>
        </>
      )}

      {step === 'kinds' && (
        <>
          <Kinds
            asked={asked}
            ticked={ticked}
            onToggle={(key) => {
              const next = new Set(ticked);
              if (!next.delete(key)) next.add(key);
              setTicked(next);
            }}
          />
          {differing.length > 0 && <Differing items={differing} />}
          <div className="broker-foot">
            <Button
              type="button"
              onClick={() => {
                setPreview(buildPreview(files, held, ticked));
                setStep('preview');
              }}
            >
              Next
            </Button>
            <button
              type="button"
              className="btn btn-quiet"
              onClick={() => {
                setStep('choose');
              }}
            >
              Back
            </button>
          </div>
        </>
      )}

      {step === 'preview' && preview !== null && (
        <>
          {differing.length > 0 && <Differing items={differing} />}

          {preview.repeated > 0 && (
            <Neutral>{`${String(preview.repeated)} ${preview.repeated === 1 ? 'line is' : 'lines are'} in more than one of these files, and ${preview.repeated === 1 ? 'is' : 'are'} read once.`}</Neutral>
          )}

          {/* Each kind of file under its own header lines, as BrokerImportTrades draws a trades file and then a holdings file. Files of one kind are planned together, so they share a section. */}
          {kindsIn(preview.accepted).map((kind) => (
            <div key={kind} className="broker-page">
              {preview.accepted
                .filter((file) => file.read.ok && file.read.what === kind)
                .map((file) => (
                  <p key={file.name} className="note">
                    <span className="broker-file-name">{file.name}</span> · {file.read.ok ? file.read.description : ''} · for {forWhom}
                  </p>
                ))}
              {kind === 'holdings' && (
                <Neutral>
                  A holdings statement says how many units you held on its day. It is not a purchase, so it adds no cost, gain or return: those come only from purchases. The broker’s average price is kept
                  beside the holding, in words, and is never counted.
                </Neutral>
              )}
              {kind === 'exits' && <Neutral>Each sale is written with the purchase it closed. The app pairs them itself, first in, first out, and checks that it agrees with Zerodha.</Neutral>}
              {kind === 'trades' && <Neutral>Tax on US trades is not worked out yet: it needs the prescribed exchange rate, which the app does not have. The trades are kept in dollars.</Neutral>}
              {kind !== 'holdings' && preview.stocks.filter((stock) => stock.from === kind).map((stock) => <StockPanel key={stock.symbol} stock={stock} />)}
              {kind === 'holdings' && statedGroups(preview.stated).map((group) => <StatedPanel key={group.title} title={group.title} lines={group.lines} />)}
              {kind === 'holdings' && preview.statedRefusals.map((refusal) => <Refused key={refusal.symbol}>{refusalSentence(refusal, 'will')}</Refused>)}
            </div>
          ))}

          <p className="text-caption" data-testid="file-summary" style={{ color: 'var(--ink)' }}>
            {fileSummary(preview.counts, preview.accepted.length)}
          </p>

          <div className="broker-foot">
            <Button
              type="button"
              onClick={() => {
                setStep('confirm');
              }}
            >
              Next
            </Button>
            <button
              type="button"
              className="btn btn-quiet"
              onClick={() => {
                setStep(asked.length > 0 ? 'kinds' : 'choose');
              }}
            >
              Back
            </button>
          </div>
        </>
      )}

      {step === 'confirm' && preview !== null && (
        <>
          <section className="card" aria-label="What this import does">
            {/* The desktop board draws the panel without a title; the phone's has one. */}
            <h2 className="card-title font-sans mb-1.5 sm:hidden">What this import does</h2>
            {confirmSentences(preview.counts).map((sentence) => (
              <p key={sentence} className="text-body mt-1.5" data-testid="confirm-sentence">
                {sentence}
              </p>
            ))}
            <p className="note mt-3">
              From {preview.accepted.length === 1 ? '1 file' : `${String(preview.accepted.length)} files`}: {preview.accepted.map((file) => file.name).join(', ')}.
            </p>
            <p className="note mt-1">For {forWhom}.</p>
          </section>

          {/* Under the summary and above Import, as the export and the statement import draw it. Nothing to write means nothing to confirm, so no code is asked for. */}
          {preview.hasWork && (
            <>
              <RequiredKey />
              <Field
                label="Code from your authenticator app"
                needed
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(event) => {
                  setCode(event.target.value);
                }}
              />
              <p className="note">An import writes to the household’s record, so it asks for a fresh code first.</p>
            </>
          )}

          {problem !== null && <Problem>{problem}</Problem>}

          <div className="broker-foot">
            <Button
              type="button"
              disabled={!canImport({ hasWork: preview.hasWork, busy, code })}
              onClick={() => {
                void doImport();
              }}
            >
              {busy ? 'Importing…' : 'Import'}
            </Button>
            <button
              type="button"
              className="btn btn-quiet"
              disabled={busy}
              onClick={() => {
                setStep('preview');
              }}
            >
              Back
            </button>
          </div>
        </>
      )}

      {step === 'done' && preview !== null && outcome !== null && <Result preview={preview} outcome={outcome} forWhom={forWhom} onDone={onBack} />}
    </div>
  );
}

// ── the result ──────────────────────────────────────────────────────────────────────────────────────

const plural = (n: number, one: string, many: string): string => `${String(n)} ${n === 1 ? one : many}`;

function Result({ preview, outcome, forWhom, onDone }: { preview: BrokerPreview; outcome: BrokerImportOutcome; forWhom: string; onDone: () => void }) {
  const { counts } = preview;
  const refusals: Refusal[] = [...preview.stocks.flatMap((stock) => (stock.refusal === null ? [] : [stock.refusal])), ...preview.statedRefusals];
  const notes: PlanNote[] = preview.stocks.flatMap((stock) => stock.notes);
  const days = [...new Set(preview.write.stated.map((stated) => stated.asOf))];
  const wrote = outcome.lotsWritten + outcome.disposalsWritten > 0;
  // What did happen, not only what the preview said would: a row another import wrote between the preview and Import was found already in, and a figure a later statement had landed was kept.
  const alreadyIn = counts.alreadyIn + outcome.alreadyPresent;
  const older = counts.older + outcome.balancesKept;
  const writtenWords = [outcome.lotsWritten > 0 ? plural(outcome.lotsWritten, 'purchase', 'purchases') : '', outcome.disposalsWritten > 0 ? plural(outcome.disposalsWritten, 'sale', 'sales') : ''].filter((part) => part !== '').join(' and ');
  const line = (words: string, tag: 'Written' | 'Left' | 'Refused') => (
    <div key={words} className="broker-row">
      <div className="broker-row-line">
        <div className="broker-row-text text-caption" style={{ color: 'var(--ink)' }}>
          {words}
        </div>
        <span className="broker-row-tag" style={tag === 'Refused' ? { color: 'var(--coral)' } : undefined}>
          {tag}
        </span>
      </div>
    </div>
  );

  return (
    <>
      <p className="note" data-testid="import-done">
        Imported · for {forWhom}
      </p>
      <section className="card" aria-label="What was written">
        {wrote && line(`${writtenWords} written`, 'Written')}
        {outcome.balancesRecorded > 0 &&
          line(`${plural(outcome.balancesRecorded, 'quantity', 'quantities')} stated${days.length === 1 && days[0] !== undefined ? `, as on ${formatIsoDate(days[0])}` : ''}`, 'Written')}
        {alreadyIn > 0 && line(`${String(alreadyIn)} already in, not written again`, 'Left')}
        {older > 0 && line(`${String(older)} older than what you have, not written`, 'Left')}
        {counts.refused > 0 && line(`${plural(counts.refused, 'stock', 'stocks')} refused`, 'Refused')}
        {!wrote && outcome.balancesRecorded === 0 && alreadyIn + older + counts.refused === 0 && <p className="note">Nothing was written.</p>}
      </section>

      {refusals.map((refusal) => (
        <Refused key={refusal.symbol}>{refusalSentence(refusal, 'did')}</Refused>
      ))}

      {notes.length > 0 && (
        <section className="card" aria-label="To check">
          <h2 className="card-title font-sans mb-1.5">To check · {notes.length}</h2>
          {notes.map((note) => (
            <Check key={`${note.symbol}-${note.kind}`}>{noteSentence(note, 'did' satisfies Moment)}</Check>
          ))}
        </section>
      )}

      {wrote && <Neutral>Costs and returns now read from the purchases. Each holding shows the broker’s average price in words, and never counts it.</Neutral>}

      <div className="broker-foot">
        <Button type="button" onClick={onDone}>
          Done
        </Button>
      </div>
    </>
  );
}
