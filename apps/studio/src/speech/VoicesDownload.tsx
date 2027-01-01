/**
 * The browser version's one download of the voices (spec 06 section 4.6): asked first, in plain
 * words with its size, then a progress bar. Shown under the scene view when a film's speak lines
 * need it, in the Screening room and Export film (so a film isn't exported silent without a word),
 * and in Settings › Voices. The apps bundle the voices, so they never show it. Nor does a film whose
 * lines are all recorded, as a starter's are; once one is changed, it says how many need the voices.
 */
import { Button, NeutralNote } from '@storystage/ui';
import { useSyncExternalStore } from 'react';
import { words } from '../strings.ts';
import type { Voices } from './voices.ts';
import './voices.css';

const megabytes = (bytes: number) => Math.max(1, Math.round(bytes / 1_000_000));

export function VoicesDownload({ voices }: { voices: Voices }) {
  const state = useSyncExternalStore(
    (l) => voices.subscribe(l),
    () => voices.state,
  );
  if (state.status === 'downloading') {
    const { done = 0, total = 0 } = state.download ?? {};
    const percent = total > 0 ? Math.floor((done / total) * 100) : 0;
    return (
      <div className="vo-download">
        <p className="vo-download-words" role="status">
          {words.t('voices.downloading', { percent })}
        </p>
        <progress
          className="vo-progress"
          max={100}
          value={percent}
          aria-label={words.t('voices.progress')}
        />
      </div>
    );
  }
  if (state.status !== 'ask') return null;
  const size = megabytes(state.download?.total ?? 0);
  return (
    <NeutralNote>
      <span>
        {state.some && state.silent > 0
          ? words.plural('voices.askSome', state.silent, { size })
          : words.t('voices.ask', { size })}
        {state.problem && <> {state.problem}</>}
      </span>{' '}
      <Button variant="secondary" icon="download" onPress={() => void voices.download()}>
        {words.t(state.problem ? 'voices.tryAgain' : 'voices.download')}
      </Button>
    </NeutralNote>
  );
}
