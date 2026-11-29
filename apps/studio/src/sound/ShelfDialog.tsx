/**
 * The sound shelf (spec 17 section 2b; the owner's choice, 29 Nov 2026): Backstage's openly
 * licensed music and sound effects, found by name or theme, heard with **Play** before one is
 * chosen. Add music… adds one as a cue from here, and a `playAudio` block's **From the shelf…**
 * chooses one for the block. Each plays whole, so its length is the file's.
 *
 * A file is read only when it's first played. Focus goes back to what had it when the dialog
 * opened: a block's field, a Tiles slot, or Add music….
 */
import { shelfSoundKind, type ShelfSound } from '@storystage/backstage';
import { Button, Dialog, TextField } from '@storystage/ui';
import { useEffect, useState } from 'react';
import { words } from '../strings.ts';
import type { SoundPlayer } from './player.ts';
import { secondsWords } from './TrimDialog.tsx';
import './sound.css';

/** The shelf as the studio has it: its sounds, and each one's file once it's asked for. */
export interface ShelfSource {
  readonly sounds: readonly ShelfSound[];
  readonly bytes: (id: string) => Promise<Uint8Array | null>;
}

export interface ShelfDialogProps {
  readonly sounds: readonly ShelfSound[];
  /** A sound's file, read the first time it's played: `null` if it can't be. */
  readonly bytes: (id: string) => Promise<Uint8Array | null>;
  readonly player: SoundPlayer;
  /** What choosing does, on each sound's button ("Add", "Choose"). */
  readonly choose: string;
  /** The same, for a screen reader, with the sound's name ("Add Waves"). */
  readonly chooseNamed: (name: string) => string;
  /** Choosing is switched off, with why said above the lists. */
  readonly refusal?: string | null;
  readonly onChoose: (sound: ShelfSound) => void;
  readonly onClose: () => void;
}

/**
 * Sounds whose name, themes or description has `query` at the start of a word, ignoring case:
 * "rain" finds "light rain" but not "steam train".
 */
export function findOnShelf(sounds: readonly ShelfSound[], query: string): ShelfSound[] {
  const q = query.trim().toLocaleLowerCase('en-GB');
  if (q === '') return [...sounds];
  const atWordStart = (w: string) => {
    const text = w.toLocaleLowerCase('en-GB');
    for (let i = text.indexOf(q); i >= 0; i = text.indexOf(q, i + 1))
      if (i === 0 || !/[\p{L}\p{N}]/u.test(text[i - 1]!)) return true;
    return false;
  };
  return sounds.filter((s) => [s.displayName, s.description ?? '', ...s.themes].some(atWordStart));
}

const byName = (a: ShelfSound, b: ShelfSound) =>
  a.displayName.localeCompare(b.displayName, 'en-GB', { sensitivity: 'base', numeric: true });

/** A shelf sound's length: seconds to the tenth, or minutes and whole seconds from a minute. */
export function lengthWords(seconds: number): string {
  const whole = Math.round(seconds);
  return whole < 60
    ? secondsWords(seconds)
    : words.t('sound.shelf.minutes', { minutes: Math.floor(whole / 60), seconds: whole % 60 });
}

export function ShelfDialog(props: ShelfDialogProps) {
  const { sounds, bytes, player, choose, chooseNamed, refusal = null, onChoose, onClose } = props;
  const [query, setQuery] = useState('');
  const [playing, setPlaying] = useState<string | null>(null);
  const [unplayable, setUnplayable] = useState<string | null>(null);
  useEffect(() => () => player.stop(), [player]);

  const stop = () => {
    player.stop();
    setPlaying(null);
  };
  const play = async (sound: ShelfSound) => {
    stop();
    setUnplayable(null);
    setPlaying(sound.id);
    const file = await bytes(sound.id);
    if (!file) {
      setPlaying((now) => (now === sound.id ? null : now));
      setUnplayable(words.t('sound.shelf.unplayable', { name: sound.displayName }));
      return;
    }
    player.play(file, 'mp3', 0, sound.length, () =>
      setPlaying((now) => (now === sound.id ? null : now)),
    );
  };

  const found = findOnShelf(sounds, query);
  const groups = [
    { kind: 'Music', title: words.t('sound.shelf.music') },
    { kind: 'Effect', title: words.t('sound.shelf.effects') },
  ]
    .map((g) => ({
      ...g,
      sounds: found.filter((s) => shelfSoundKind(s.id) === g.kind).sort(byName),
    }))
    .filter((g) => g.sounds.length > 0);

  return (
    <Dialog
      isOpen
      title={words.t('sound.shelf.title')}
      icon="music_note"
      width={640}
      onOpenChange={(isOpen) => {
        if (!isOpen) {
          stop();
          onClose();
        }
      }}
    >
      <div className="sd-add-music">
        <TextField
          label={words.t('sound.shelf.find')}
          type="search"
          value={query}
          onChange={setQuery}
        />
        {refusal !== null && <p className="sd-refusal">{refusal}</p>}
        {unplayable !== null && <p className="sd-refusal">{unplayable}</p>}
        {groups.length === 0 && (
          <p className="sd-note">{words.t('sound.shelf.noMatch', { query: query.trim() })}</p>
        )}
        {/* The lists scroll on their own, so Find, the title and Cancel stay in sight. */}
        <div className="sd-shelf-lists" hidden={groups.length === 0}>
          {groups.map((g) => (
            <section key={g.kind} className="sd-shelf-group">
              <h3 className="sd-heading" id={`sd-shelf-${g.kind}`}>
                {g.title}
              </h3>
              <ul className="sd-list" aria-labelledby={`sd-shelf-${g.kind}`}>
                {g.sounds.map((s) => (
                  <li key={s.id} className="sd-row">
                    <span className="sd-name">{s.displayName}</span>
                    <span className="sd-length">{lengthWords(s.length)}</span>
                    <span className="sd-row-actions">
                      {playing === s.id ? (
                        <Button
                          variant="quiet"
                          icon="stop"
                          aria-label={words.t('sound.stopNamed', { name: s.displayName })}
                          onPress={stop}
                        >
                          {words.t('sound.stop')}
                        </Button>
                      ) : (
                        <Button
                          variant="quiet"
                          icon="play_arrow"
                          aria-label={words.t('sound.playNamed', { name: s.displayName })}
                          onPress={() => void play(s)}
                        >
                          {words.t('sound.play')}
                        </Button>
                      )}
                      <Button
                        variant="secondary"
                        icon="add"
                        isDisabled={refusal !== null}
                        aria-label={chooseNamed(s.displayName)}
                        onPress={() => {
                          stop();
                          onChoose(s);
                        }}
                      >
                        {choose}
                      </Button>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <div className="sd-actions">
          <Button
            variant="quiet"
            onPress={() => {
              stop();
              onClose();
            }}
          >
            {words.t('sound.cancel')}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
