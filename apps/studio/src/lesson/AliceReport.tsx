/**
 * What came across from an Alice world (spec 19, section 7): after the import, whether the film came
 * in as linear or interactive (decision 0097; the owner's ask, 25 Dec 2026), then a list grouped by
 * kind (models, set-up, blocks…) with the count of each, every gap with what it was in Alice,
 * where, and why. A world with no gaps says so in one line. Then every model of The Sims 2's that
 * was swapped for Backstage's closest, the same ones together. An `.a3w` brings its models and
 * sounds with it (decision 0095), so what came in is listed too, last. A loop that would stop the
 * film has a button that puts a short wait in it (9.8).
 */
import type { GapKind, ImportReport } from '@storystage/a3p-import';
import type { NodeId } from '@storystage/ast';
import type { FilmKind } from '@storystage/production';
import { Button, Dialog } from '@storystage/ui';
import { useEffect, useRef, useState } from 'react';
import { words, type WordKey } from '../strings.ts';

/** The order the report's groups are shown in. */
const KINDS: readonly GapKind[] = ['model', 'setUp', 'class', 'block', 'value', 'event', 'unknown'];

export function AliceReport({
  title,
  filmKind,
  report,
  models = [],
  sounds = [],
  waits,
  onClose,
}: {
  title: string;
  /** Which kind of film the import made of it, by its blocks. */
  filmKind: FilmKind;
  report: ImportReport;
  /** The names of the models that came in with the world. */
  models?: readonly string[];
  /** The names of its sounds that came in. */
  sounds?: readonly string[];
  /** Adding a short wait to one of its loops, in the film as it is now. */
  waits?: LoopWaits;
  onClose: () => void;
}) {
  const kinds = KINDS.filter((k) => report.counts[k] > 0);
  return (
    <Dialog
      isOpen
      onOpenChange={(open) => !open && onClose()}
      title={words.t('alice.reportTitle', { title })}
      icon="description"
      width={680}
    >
      <div className="al-report">
        <p className="al-summary">
          {`${words.t(`alice.${filmKind}`)} ${words.t('alice.changeKind')}`}
        </p>
        {kinds.length === 0 ? (
          report.swaps.length === 0 && <p className="al-summary">{words.t('alice.allCame')}</p>
        ) : (
          <>
            <p className="al-summary">{words.plural('alice.gaps', report.gaps.length)}</p>
            {kinds.map((kind) => (
              <section key={kind} aria-labelledby={`al-${kind}`}>
                <h3 id={`al-${kind}`} className="al-kind">
                  {words.t(`alice.kind.${kind}` as WordKey)} ({report.counts[kind]})
                </h3>
                <ul className="al-gaps">
                  {report.gaps
                    .filter((g) => g.kind === kind)
                    .map((g, i) => (
                      <li key={`${kind}-${i}`}>
                        <span id={`al-${kind}-${i}`} className="al-line">
                          <span className="al-what">{g.what}</span>{' '}
                          <span className="al-where">{g.where}</span>
                        </span>
                        <span className="al-why">{g.why}</span>
                        {g.loop && waits && (
                          <ShortWait loop={g.loop} waits={waits} line={`al-${kind}-${i}`} />
                        )}
                      </li>
                    ))}
                </ul>
              </section>
            ))}
          </>
        )}
        <Swapped swaps={report.swaps} />
        {kinds.length === 0 && report.swaps.length > 0 && (
          <p className="al-summary">{words.t('alice.restCame')}</p>
        )}
        <CameIn heading="alice.came.models" id="al-came-models" names={models} />
        <CameIn heading="alice.came.sounds" id="al-came-sounds" names={sounds} />
        <div className="al-actions">
          <Button variant="primary" onPress={onClose}>
            {words.t('alice.close')}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

export interface LoopWaits {
  /** Whether the loop would still stop the film, as it is now. */
  readonly needed: (loop: NodeId) => boolean;
  readonly add: (loop: NodeId) => void;
}

/** The button for one loop, then what it did. It's back if the loop needs a wait again. */
function ShortWait({ loop, waits, line }: { loop: NodeId; waits: LoopWaits; line: string }) {
  const [pressed, setPressed] = useState(false);
  const needed = waits.needed(loop);
  const said = useRef<HTMLSpanElement>(null);
  const done = pressed && !needed;
  // The button that had the focus has gone.
  useEffect(() => {
    if (done) said.current?.focus();
  }, [done]);
  if (needed)
    return (
      <span className="al-wait">
        <Button
          variant="secondary"
          icon="hourglass_empty"
          aria-describedby={line}
          onPress={() => {
            setPressed(true);
            waits.add(loop);
          }}
        >
          {words.t('alice.wait.add')}
        </Button>
      </span>
    );
  return done ? (
    <span ref={said} tabIndex={-1} className="al-waited">
      {words.t('alice.wait.added')}
    </span>
  ) : null;
}

/** Each swap once, with how many objects had it: nothing at all when there were none. */
function Swapped({ swaps }: { swaps: ImportReport['swaps'] }) {
  if (swaps.length === 0) return null;
  const lines = new Map<string, { what: string; model: string; count: number }>();
  for (const { what, model } of swaps) {
    const key = JSON.stringify([what, model]);
    lines.set(key, { what, model, count: (lines.get(key)?.count ?? 0) + 1 });
  }
  return (
    <section aria-labelledby="al-swaps">
      <h3 id="al-swaps" className="al-kind">
        {words.t('alice.swaps', { count: String(swaps.length) })}
      </h3>
      <p className="al-summary">{words.t('alice.swapsWhy')}</p>
      <ul className="al-came">
        {[...lines].map(([key, { what, model, count }]) => (
          <li key={key}>
            {count === 1
              ? words.t('alice.swap', { what, model })
              : words.t('alice.swapMany', { what, model, count: String(count) })}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What came in with the world, by name: nothing at all when nothing did, as for an `.a3p`. */
function CameIn({
  heading,
  id,
  names,
}: {
  heading: 'alice.came.models' | 'alice.came.sounds';
  id: string;
  names: readonly string[];
}) {
  if (names.length === 0) return null;
  return (
    <section aria-labelledby={id}>
      <h3 id={id} className="al-kind">
        {words.t(heading, { count: String(names.length) })}
      </h3>
      <ul className="al-came">
        {names.map((name, i) => (
          <li key={i}>{name}</li>
        ))}
      </ul>
    </section>
  );
}
