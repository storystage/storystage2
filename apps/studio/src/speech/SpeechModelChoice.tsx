/**
 * Settings › Talk to type's model (spec 06 sections 1.3, 1.4 and 1.10; the owner's choice of
 * 2 Dec 2026 for 14.1): built in, or more accurate. The more accurate one is downloaded only when
 * the learner presses Download, after being told its size, that it's once, and where it comes from
 * (GitHub Releases, through the native layer, which checks it against its pin). Then its size,
 * and Remove, which goes back to the built-in one.
 */
import {
  SpeechModelError,
  type SpeechErrorCode,
  type SpeechModelInfo,
  type SpeechModels,
} from '@storystage/host';
import { Button, NeutralNote, Segmented } from '@storystage/ui';
import { useEffect, useRef, useState } from 'react';
import { words } from '../strings.ts';
import { BUILT_IN, useSpeechModelSetting } from './speechModelSetting.ts';
// The voices' download layout: the same words, bar and button, one under another.
import './voices.css';

const ACCURATE = 'tiny.en' as const;

const megabytes = (bytes: number) => Math.max(1, Math.round(bytes / 1_000_000));

type Phase =
  | { readonly kind: 'idle'; readonly problem?: string }
  | { readonly kind: 'downloading'; readonly percent: number };

/** What a download's failure says (section 1.10). Cancel says nothing. */
function problemOf(code: SpeechErrorCode): string | undefined {
  switch (code) {
    case 'cancelled':
      return undefined;
    case 'check_failed':
    case 'offline':
      return words.t('settings.talkToType.model.notWhole');
    case 'no_space':
      return words.t('settings.talkToType.model.noRoom');
    case 'refused_by_policy':
      return words.t('settings.talkToType.model.refused');
    default:
      return words.t('settings.talkToType.model.failed');
  }
}

export function SpeechModelChoice({ models }: { models: SpeechModels }) {
  const [chosen, choose] = useSpeechModelSetting();
  const [info, setInfo] = useState<SpeechModelInfo | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const stop = useRef<AbortController | null>(null);
  const live = useRef(true);

  // A host that can't list its models offers no download, and the choice stays as it is.
  const look = () =>
    Promise.resolve()
      .then(() => models.list())
      .then(
        (list) => live.current && setInfo(list.find((m) => m.name === ACCURATE) ?? null),
        () => undefined,
      );
  useEffect(() => {
    live.current = true;
    void look();
    return () => {
      live.current = false;
      // Leaving Settings stops a download; it can be started again.
      stop.current?.abort();
    };
    // `look` reads only `models`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [models]);

  const set = (next: Phase) => {
    if (live.current) setPhase(next);
  };

  const download = () => {
    const controller = new AbortController();
    stop.current = controller;
    set({ kind: 'downloading', percent: 0 });
    models
      .download(
        ACCURATE,
        (received, total) =>
          set({
            kind: 'downloading',
            percent: total > 0 ? Math.min(100, Math.floor((received / total) * 100)) : 0,
          }),
        controller.signal,
      )
      .then(
        () => {
          set({ kind: 'idle' });
          // On the device now, whether or not the list can be read again (S7's review).
          if (live.current) setInfo((was) => (was ? { ...was, ready: true } : was));
          return look();
        },
        (e: unknown) => {
          const problem = problemOf(e instanceof SpeechModelError ? e.code : 'internal');
          set(problem ? { kind: 'idle', problem } : { kind: 'idle' });
        },
      )
      .finally(() => {
        if (stop.current === controller) stop.current = null;
      });
  };

  const remove = () => {
    set({ kind: 'idle' });
    models.remove(ACCURATE).then(
      () => {
        choose(BUILT_IN);
        return look();
      },
      () => set({ kind: 'idle', problem: words.t('settings.talkToType.model.failed') }),
    );
  };

  const size = info ? megabytes(info.bytes) : null;
  const problem = phase.kind === 'idle' ? phase.problem : undefined;
  let more = null;
  if (chosen === ACCURATE && phase.kind === 'downloading') {
    more = (
      <div className="vo-download">
        <p className="st-note" role="status">
          {words.t('settings.talkToType.model.downloading', { percent: phase.percent })}
        </p>
        <progress
          className="vo-progress"
          max={100}
          value={phase.percent}
          aria-label={words.t('settings.talkToType.model.progress')}
        />
        <Button
          variant="secondary"
          aria-label={words.t('settings.talkToType.model.cancelName')}
          onPress={() => stop.current?.abort()}
        >
          {words.t('settings.talkToType.model.cancel')}
        </Button>
      </div>
    );
  } else if (chosen === ACCURATE && info?.ready) {
    more = (
      <div className="vo-download">
        <p className="st-note">
          {words.t('settings.talkToType.model.ready', { size: size ?? 0 })}
          {problem && (
            <>
              {' '}
              <span role="alert">{problem}</span>
            </>
          )}
        </p>
        <Button
          variant="secondary"
          icon="delete"
          aria-label={words.t('settings.talkToType.model.removeName')}
          onPress={remove}
        >
          {words.t('settings.talkToType.model.remove')}
        </Button>
      </div>
    );
  } else if (chosen === ACCURATE && size !== null) {
    more = (
      <NeutralNote>
        <span>
          {words.t('settings.talkToType.model.ask', { size })}
          {problem && (
            <>
              {' '}
              <span role="alert">{problem}</span>
            </>
          )}
        </span>{' '}
        <Button variant="secondary" icon="download" onPress={download}>
          {words.t(
            problem ? 'settings.talkToType.model.tryAgain' : 'settings.talkToType.model.download',
          )}
        </Button>
      </NeutralNote>
    );
  }

  return (
    <>
      <Segmented
        label={words.t('settings.talkToType.model')}
        options={[
          { id: BUILT_IN, label: words.t('settings.talkToType.model.builtIn') },
          { id: ACCURATE, label: words.t('settings.talkToType.model.accurate') },
        ]}
        value={chosen}
        onChange={(next) => {
          // Back to the built-in one stops a download that's going.
          if (next === BUILT_IN) stop.current?.abort();
          choose(next);
        }}
      />
      {more}
    </>
  );
}
