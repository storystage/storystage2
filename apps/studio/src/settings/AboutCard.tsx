/**
 * Settings › About StoryStage (the owner's choice of 29 Nov 2026; spec 17 section 3a and section
 * 2b rule 7): the installed version (spec 05 section 4.6), and **Credits…**, every shipped model's
 * credit under Cast, Props, Set and Backdrops, then every shelf sound's under Music and Sound
 * effects, each with its licence and its own page as links, as CC BY asks where they're shared.
 *
 * The lists are the shipped Backstage's (`ModelSourceHandle.credits`), so a class's own models
 * aren't here: a film credits those it uses itself (spec 08 section 7).
 */
import type { Section, ShelfSoundKind } from '@storystage/backstage';
import { Button, Dialog } from '@storystage/ui';
import { useState } from 'react';
import type { ShippedCredits } from '../stage/useModelSource.ts';
import { words } from '../strings.ts';

export interface AboutCardProps {
  /** The installed version (`HostInterface.version`); `null` in the browser version. */
  readonly version: string | null;
  readonly credits: ShippedCredits;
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

/** A link out of StoryStage, to a licence's deed or an item's own page. */
function Out({ href, label, children }: { href: string; label?: string; children: string }) {
  return (
    <a
      className="st-credit-link"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      {...(label ? { 'aria-label': label } : {})}
    >
      {children}
    </a>
  );
}

function Credits({ id, title, lines }: { id: string; title: string; lines: readonly Line[] }) {
  return (
    <section className="st-credits-section" aria-labelledby={id}>
      <h3 id={id} className="st-credits-title">
        {title}
      </h3>
      <ul className="st-credits" aria-labelledby={id}>
        {lines.map((l) => (
          <li key={l.id} className="st-credit">
            <span className="st-credit-text">{l.text}</span>
            {l.licence && <Out href={l.licence.url}>{l.licence.name}</Out>}
            {l.source && (
              <Out href={l.source} label={words.t('about.page', { credit: l.text })}>
                {words.t('about.pageShort')}
              </Out>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function AboutCard({ version, credits }: AboutCardProps) {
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
        <div>
          <Button variant="secondary" icon="groups" onPress={() => setOpen(true)}>
            {words.t('about.credits')}
          </Button>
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
                />
              ))}
              {credits.sounds.map((s) => (
                <Credits
                  key={s.kind}
                  id={`st-credits-${s.kind}`}
                  title={words.t(KIND_WORDS[s.kind])}
                  lines={s.lines}
                />
              ))}
            </>
          )}
        </div>
      </Dialog>
    </div>
  );
}
