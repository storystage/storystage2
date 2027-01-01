/**
 * What came across from an Alice world (spec 19, section 7): after the import, whether the film came
 * in as linear or interactive (decision 0097; the owner's ask, 25 Dec 2026), that what's said shows
 * as captions, not in bubbles (the owner, 1 Jan 2027), then a list grouped by
 * kind (models, set-up, blocks…) with the count of each, every gap with what it was in Alice,
 * where, and why. A world with no gaps says so in one line. Then every model of The Sims 2's that
 * was swapped for Backstage's closest, the same ones together, and each loop that was given a short
 * wait, as it could have stopped the film (9.8). An `.a3w` brings its models and sounds with it
 * (decision 0095), so what came in is listed too, last.
 *
 * It can't be opened again once the film is, so it can be kept as a text file (`reportFile`).
 */
import type { ImportReport } from '@storystage/a3p-import';
import type { FilePicker } from '@storystage/host';
import { Button, Dialog } from '@storystage/ui';
import { useRef, useState } from 'react';
import { words, type WordKey } from '../strings.ts';
import {
  KINDS,
  reportFile,
  reportFileName,
  swapLines,
  waitLines,
  type AliceReportContent,
} from './aliceReportText.ts';

export function AliceReport({
  picker,
  onClose,
  ...content
}: AliceReportContent & {
  /** Where the report can be saved as a text file. */
  picker?: Pick<FilePicker, 'saveCopy'>;
  onClose: () => void;
}) {
  const { title, filmKind, captions, report, models = [], sounds = [], pictures = 0 } = content;
  const kinds = KINDS.filter((k) => report.counts[k] > 0);
  // Not a disabled button: that would lose the keyboard's place.
  const saving = useRef(false);
  const [said, setSaid] = useState('');
  const exportText = async () => {
    if (!picker || saving.current) return;
    saving.current = true;
    setSaid('');
    try {
      await picker.saveCopy(reportFileName(title), reportFile(content));
      setSaid(words.t('alice.export.done'));
    } catch (error) {
      const code = (error as { code?: unknown } | null)?.code;
      if (code === 'cancelled') return;
      setSaid(words.t(code === 'full' ? 'alice.export.full' : 'alice.export.failed'));
    } finally {
      saving.current = false;
    }
  };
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
        {captions && <p className="al-summary">{words.t('alice.captions')}</p>}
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
                        <span className="al-line">
                          <span className="al-what">{g.what}</span>{' '}
                          <span className="al-where">{g.where}</span>
                        </span>
                        <span className="al-why">{g.why}</span>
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
        <Waits where={report.waits} />
        <CameIn heading="alice.came.models" id="al-came-models" names={models} />
        <CameIn heading="alice.came.sounds" id="al-came-sounds" names={sounds} />
        {pictures > 0 && (
          <p className="al-summary">{words.plural('alice.came.pictures', pictures)}</p>
        )}
        {picker && (
          <p role="status" className="al-summary">
            {said || words.t('alice.export.why')}
          </p>
        )}
        <div className="al-actions">
          {picker && <Button onPress={() => void exportText()}>{words.t('alice.export')}</Button>}
          <Button variant="primary" onPress={onClose}>
            {words.t('alice.close')}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

/** Each swap once, with how many objects had it: nothing at all when there were none. */
function Swapped({ swaps }: { swaps: ImportReport['swaps'] }) {
  if (swaps.length === 0) return null;
  return (
    <section aria-labelledby="al-swaps">
      <h3 id="al-swaps" className="al-kind">
        {words.t('alice.swaps', { count: String(swaps.length) })}
      </h3>
      <p className="al-summary">{words.t('alice.swapsWhy')}</p>
      <ul className="al-came">
        {swapLines(swaps).map((line, i) => (
          <li key={i}>{line}</li>
        ))}
      </ul>
    </section>
  );
}

/** Where a short wait was added, each script once: nothing at all when none was. */
function Waits({ where }: { where: readonly string[] }) {
  if (where.length === 0) return null;
  return (
    <section aria-labelledby="al-waits">
      <h3 id="al-waits" className="al-kind">
        {words.t('alice.waits', { count: String(where.length) })}
      </h3>
      <p className="al-summary">{words.t('alice.waitsWhy')}</p>
      <ul className="al-came">
        {waitLines(where).map((line, i) => (
          <li key={i}>{line}</li>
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
