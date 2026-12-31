/**
 * Export my investments (docs/design/investments.md, part A; board HoldingsExport): what goes in the file, a fresh authenticator code,
 * then the file. Facts only: no score, no advice and no other app's name.
 */

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { buildHoldingsFile, type HoldingsPreview } from '../../domain/export/holdingsFile.ts';
import { readOwnHoldings } from '../../repo/holdingsExport.ts';
import { Button, Loading, Problem } from '../../ui/primitives.tsx';
import { FreshCodeForm } from '../profile/FreshCodeForm.tsx';
import { goldWords, incompleteReason, leftOutRows, privateSentence } from './exportHoldingsModel.ts';
import { runHoldingsExport } from './runHoldingsExport.ts';

type Step = 'preview' | 'confirm' | 'done';

interface Read {
  readonly preview: HoldingsPreview;
  readonly leftOut: readonly { readonly kind: string; readonly reason: string }[];
}

function Row({ label, sub, value }: { label: string; sub?: ReactNode; value?: number | string }) {
  return (
    <li className="setrow !px-0">
      <span className="setrow-text">
        <span className="sk font-semibold">{label}</span>
        {sub !== undefined && sub !== null && <span className="sd">{sub}</span>}
      </span>
      {value !== undefined && <span className="sv numeric">{value}</span>}
    </li>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="card" aria-label={title}>
      <h3 className="card-title font-sans mb-1.5">{title}</h3>
      <ul className="[&>li+li]:[border-top:1px_solid_var(--line)]">{children}</ul>
    </section>
  );
}

export function ExportHoldings({ householdId, onBack }: { householdId: string; onBack: () => void }) {
  const [read, setRead] = useState<Read | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [step, setStep] = useState<Step>('preview');
  const [filename, setFilename] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let current = true;
    void (async () => {
      try {
        const own = await readOwnHoldings(householdId);
        const made = buildHoldingsFile({ ...own.rows, now: new Date() });
        if (current) setRead({ preview: made.preview, leftOut: made.file.left_out });
      } catch (error) {
        if (current) setProblem(error instanceof Error ? error.message : 'Your holdings could not be read.');
      }
    })();
    return () => {
      current = false;
    };
  }, [householdId]);

  // Each step takes the place of the last, so the focus is brought to its heading; the confirm step's is on the code field.
  useEffect(() => {
    if (step !== 'confirm') heading.current?.focus();
  }, [step]);

  const nothing = read !== null && read.preview.total === 0;
  const title = nothing ? 'Nothing to export' : step === 'preview' ? 'Check what goes in the file' : step === 'confirm' ? 'Confirm it is you' : 'Done';

  return (
    <div className="flex flex-col gap-2.5">
      {/* On a phone the app's own bar names the screen and goes back; from a tablet up this is the head of the page. */}
      <div className="hidden sm:block">
        <button type="button" className="quiet-button" onClick={onBack}>
          ‹ Holdings
        </button>
        <h1 className="mt-1 text-[1.5rem] font-semibold">Export my investments</h1>
      </div>

      <h2 ref={heading} tabIndex={-1} className="font-sans text-caption outline-none" style={{ color: 'var(--ink-2)' }}>
        {title}
      </h2>

      {problem !== null && <Problem>{problem}</Problem>}
      {read === null && problem === null && <Loading />}

      {nothing && (
        <>
          <p className="text-caption">You have no shares, funds or ETFs recorded as yours.</p>
          <div>
            <button type="button" className="btn btn-quiet" onClick={onBack}>
              Back
            </button>
          </div>
        </>
      )}

      {read !== null && !nothing && step === 'preview' && (
        <>
          <Preview read={read} />
          <div className="flex flex-wrap items-center gap-3">
            <Button
              onClick={() => {
                setStep('confirm');
              }}
            >
              Next
            </Button>
            <button type="button" className="btn btn-quiet" onClick={onBack}>
              Cancel
            </button>
          </div>
        </>
      )}

      {read !== null && step === 'confirm' && (
        <>
          <section className="card" aria-label="What this file holds">
            <h3 className="card-title font-sans mb-1.5">What this file holds</h3>
            <p className="text-caption">
              {read.preview.total} {read.preview.total === 1 ? 'holding' : 'holdings'}, with quantities, costs, dates and latest values. Your name, the household, accounts,
              folios and brokers are not in it.
            </p>
          </section>
          <FreshCodeForm
            label="Code from your authenticator app"
            hint="This takes your figures out of the app, so it asks for a fresh code first. The export is noted in your activity."
            submitLabel="Download"
            cancelLabel="Back"
            cancelAsButton
            onConfirmed={async () => {
              const saved = await runHoldingsExport(householdId);
              setFilename(saved.filename);
              setStep('done');
            }}
            onCancel={() => {
              setStep('preview');
            }}
          />
        </>
      )}

      {step === 'done' && (
        <>
          <section className="card" aria-label="Saved">
            <h3 className="card-title font-sans mb-1.5">Saved</h3>
            <p className="text-caption" role="status" data-testid="holdings-saved">
              <b className="break-all">{filename}</b> is in your downloads.
            </p>
            <p className="note mt-1.5">Anyone who opens it can read what you hold and what it cost. Keep it as you would a statement.</p>
          </section>
          <div>
            <Button onClick={onBack}>Done</Button>
          </div>
        </>
      )}
    </div>
  );
}

function Preview({ read }: { read: Read }) {
  const { preview, leftOut } = read;
  const privately = privateSentence(preview.privateCount);
  const left = leftOutRows(leftOut);

  return (
    <>
      <p className="text-caption">One file of what you hold in shares, funds and ETFs, with each purchase still held. It is made on this device, and nothing is uploaded.</p>
      <Panel title={`In the file · ${String(preview.total)}`}>
        <Row label="Shares" value={preview.stock} />
        <Row label="Mutual funds" sub={goldWords(preview.goldFunds)} value={preview.mutualFund} />
        <Row label="ETFs" value={preview.etf} />
        <Row label="US stocks and ETFs" sub="In dollars" value={preview.usCount} />
      </Panel>
      {privately !== null && <p className="text-caption">{privately}</p>}
      {preview.incomplete.length > 0 && (
        <Panel title={`Purchases incomplete · ${String(preview.incomplete.length)}`}>
          {preview.incomplete.map((entry, index) => (
            <Row
              key={`${entry.name}-${String(index)}`}
              label={entry.name}
              sub={
                <>
                  <span className="notice-mark mr-1.5" aria-hidden="true" style={{ color: 'var(--brass)' }}>
                    !
                  </span>
                  <b>Check:</b> {incompleteReason(entry.reason)}
                </>
              }
            />
          ))}
        </Panel>
      )}
      <Panel title="Also said in the file">
        {preview.noIsin.length > 0 && <Row label="No ISIN" sub={`${preview.noIsin.join(', ')}. The file says so, with a blank.`} value={preview.noIsin.length} />}
        {preview.unchecked > 0 && <Row label="Not checked against a statement" sub="The purchases are as recorded; no statement gives a count." value={preview.unchecked} />}
        <Row label="No AMFI code or exchange" sub="The app does not keep these." value="All" />
      </Panel>
      {left.length > 0 && (
        <Panel title="Left out">
          {left.map((row) => (
            <Row key={row.label} label={row.label} sub={row.reason} value={row.count} />
          ))}
        </Panel>
      )}
    </>
  );
}
