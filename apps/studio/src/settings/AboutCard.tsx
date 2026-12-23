/**
 * Settings › About StoryStage (the owner's choice of 29 Nov 2026; spec 17 section 3a and section
 * 2b rule 7): the installed version (spec 05 section 4.6), and **Credits…**, every shipped model's
 * credit under Cast, Props, Set and Backdrops, then every shelf sound's under Music and Sound
 * effects, each with its licence and its own page as links, as CC BY asks where they're shared.
 * Then the voices (decision 0083) and, in the browser version only, the encoder that gives a film
 * its sound where the browser can't (decision 0094).
 *
 * The lists are the shipped Backstage's (`ModelSourceHandle.credits`), so a class's own models
 * aren't here: a film credits those it uses itself (spec 08 section 7).
 *
 * Beside **Credits…**, the privacy notice on storystage.org, as Apple's and Google's stores ask
 * for inside the app (D's store review, #993).
 *
 * Its links open through `LinkOut`: in the apps, in the system's browser, never inside StoryStage.
 */
import type { Section, ShelfSoundKind } from '@storystage/backstage';
import {
  AAC_ENCODER_CREDITS,
  VOICES_CREDITS,
  type FilmCreditLine,
} from '@storystage/export/credits';
import type { OpenLink } from '@storystage/host';
import { Button, Dialog } from '@storystage/ui';
import { useState } from 'react';
import type { ShippedCredits } from '../stage/useModelSource.ts';
import { words } from '../strings.ts';
import HELP_LINKS from './help-links.json';
import { LinkOut } from './LinkOut.tsx';

export interface AboutCardProps {
  /** The installed version (`HostInterface.version`); `null` in the browser version. */
  readonly version: string | null;
  readonly credits: ShippedCredits;
  /** The host's `openLink`: the apps' way to open a link; `null` in the browser version. */
  readonly openLink: OpenLink | null;
}

interface Line {
  readonly id: string;
  readonly text: string;
  readonly licence?: { readonly name: string; readonly url: string };
  readonly source?: string;
}

type Key = Parameters<typeof words.t>[0];

const SECTION_WORDS: Readonly<Record<Section, Key>> = {
  cast: 'about.cast',
  props: 'about.props',
  set: 'about.set',
  backdrops: 'about.backdrops',
};
const KIND_WORDS: Readonly<Record<ShelfSoundKind, Key>> = {
  Music: 'about.music',
  Effect: 'about.effects',
};

/**
 * The voices, as every voiced film credits them (decision 0083; spec 08 section 7 item 5): the
 * engine, then the CC BY recordings it was trained on in part, each with **Where it came from**
 * (the owner's choice of 4 Dec 2026). They come with StoryStage itself, so they're listed even
 * before the models have loaded. Read from `@storystage/export/credits`, not the package itself,
 * which would bring the film export into the studio's first download.
 */
const VOICE_LINES = linesOf('voices', VOICES_CREDITS);

/**
 * The AAC encoder the browser version carries for a browser without one, such as Chrome on a
 * Chromebook (decision 0094). The apps don't carry it, so they never list it.
 */
const ENCODER_LINES = linesOf('encoder', AAC_ENCODER_CREDITS);

function linesOf(id: string, credits: readonly FilmCreditLine[]): readonly Line[] {
  return credits.map((l, n) => ({
    id: `${id}-${n}`,
    text: l.text,
    ...(l.licence && { licence: l.licence }),
    ...(l.source && { source: l.source }),
  }));
}

function Credits({
  id,
  title,
  lines,
  openLink,
}: {
  id: string;
  title: string;
  lines: readonly Line[];
  openLink: OpenLink | null;
}) {
  return (
    <section className="st-credits-section" aria-labelledby={id}>
      <h3 id={id} className="st-credits-title">
        {title}
      </h3>
      <ul className="st-credits" aria-labelledby={id}>
        {lines.map((l) => (
          <li key={l.id} className="st-credit">
            <span className="st-credit-text">{l.text}</span>
            {l.licence && (
              <LinkOut href={l.licence.url} openLink={openLink}>
                {l.licence.name}
              </LinkOut>
            )}
            {l.source && (
              <LinkOut
                href={l.source}
                label={words.t('about.page', { credit: l.text })}
                openLink={openLink}
              >
                {words.t('about.pageShort')}
              </LinkOut>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function AboutCard({ version, credits, openLink }: AboutCardProps) {
  const [open, setOpen] = useState(false);
  const none = credits.models.length === 0 && credits.sounds.length === 0;
  return (
    <div className="st-page">
      <section className="st-card st-about" aria-labelledby="st-about-title">
        <h2 id="st-about-title" className="st-card-title">
          {words.t('about.title')}
        </h2>
        {/* The owner's dedication, first on the card (29 Nov 2026). */}
        <p className="st-dedication">{words.t('about.dedication')}</p>
        <p className="st-note">
          {version === null ? words.t('about.browser') : words.t('about.version', { version })}
        </p>
        <p className="st-note">{words.t('about.help')}</p>
        <div className="st-about-actions">
          <Button variant="secondary" icon="groups" onPress={() => setOpen(true)}>
            {words.t('about.credits')}
          </Button>
          <LinkOut href={HELP_LINKS.privacyNotice} openLink={openLink}>
            {words.t('about.privacy')}
          </LinkOut>
        </div>
      </section>
      <Dialog
        isOpen={open}
        onOpenChange={setOpen}
        title={words.t('about.creditsTitle')}
        icon="groups"
        width={760}
      >
        <div className="st-credits-body">
          {none ? (
            <p className="st-note">{words.t('about.notYet')}</p>
          ) : (
            <>
              {credits.models.map((s) => (
                <Credits
                  key={s.section}
                  id={`st-credits-${s.section}`}
                  title={words.t(SECTION_WORDS[s.section])}
                  lines={s.lines}
                  openLink={openLink}
                />
              ))}
              {credits.sounds.map((s) => (
                <Credits
                  key={s.kind}
                  id={`st-credits-${s.kind}`}
                  title={words.t(KIND_WORDS[s.kind])}
                  lines={s.lines}
                  openLink={openLink}
                />
              ))}
            </>
          )}
          <Credits
            id="st-credits-voices"
            title={words.t('about.voices')}
            lines={VOICE_LINES}
            openLink={openLink}
          />
          {version === null && (
            <Credits
              id="st-credits-encoder"
              title={words.t('about.encoder')}
              lines={ENCODER_LINES}
              openLink={openLink}
            />
          )}
        </div>
      </Dialog>
    </div>
  );
}
