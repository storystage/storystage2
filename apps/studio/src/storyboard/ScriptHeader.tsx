import type { ArcTemplate, Production } from '@storystage/production';
import { Icon, TextField, messages, useThemeStyle } from '@storystage/ui';
import {
  Button as AriaButton,
  Header,
  Label,
  ListBox,
  ListBoxItem,
  ListBoxSection,
  Popover,
  Select,
  SelectValue,
} from 'react-aria-components';
import { useFieldSpeech } from '../speech/talkToType.tsx';
import { hasWord, words } from '../strings.ts';
import { FilmKindChoice } from '../filmKind/FilmKindChoice.tsx';
import { ARC_TEMPLATES, arcKey, isBuiltIn, type ArcTemplateDef } from './arc.ts';
import { FoldButton, useFold } from './folds.tsx';
import { LIMITS, planLength, setArc, setLogline, setSynopsis, setTitle } from './edits.ts';

export interface ScriptHeaderProps {
  production: Production;
  /** Records a change as an undo step; changes with the same `key` join one step while typing. */
  onChange: (label: string, next: Production, key?: string) => void;
  /** The learner left a field, so the next change is a new step. */
  onLeave: () => void;
}

/** "3 scenes · 1 min 12 s" */
function summary(p: Production): string {
  const { scenes, seconds } = planLength(p);
  const length =
    seconds >= 60
      ? words.t('storyboard.minutes', { minutes: Math.floor(seconds / 60), seconds: seconds % 60 })
      : words.t('storyboard.seconds', { seconds });
  return words.t('storyboard.summary', {
    scenes: messages.plural('count.scenes', scenes),
    length,
  });
}

/** An arc part's words, from its id; one the studio has no words for (a newer file's) as written. */
export function partName(part: string): string {
  const key = `storyboard.arc.part.${part}`;
  return hasWord(key) ? words.t(key) : part;
}

/** The question under a part, for a class arc's parts (WP16.6), or null. */
export function partQuestion(part: string): string | null {
  const key = `storyboard.arc.question.${part}`;
  return hasWord(key) ? words.t(key) : null;
}

/** An arc's name: "3-part", "Traditional tale"; one the studio doesn't know, by its id. */
export function arcName(template: ArcTemplate): string {
  const key = isBuiltIn(template)
    ? `storyboard.arc.${template}`
    : `storyboard.arc.class.${template.curriculum}`;
  return hasWord(key) ? words.t(key) : isBuiltIn(template) ? template : template.curriculum;
}

/**
 * The script header (Direction A screen 01; `07-ux.md` sections 6.2, 6.3): the title, logline and
 * synopsis, the plan's size, and the arc. The Prompter never writes these (rule 4). Rolled up, it
 * shows only the title and the plan's size (the owner's ask of 9 Dec).
 */
export function ScriptHeader({ production: p, onChange, onLeave }: ScriptHeaderProps) {
  const { arc } = p.storyboard;
  const [rolled, roll] = useFold('film');
  const themeStyle = useThemeStyle();
  // A class arc this copy doesn't have (a newer file's) is kept, and shown with the class arcs.
  const known = ARC_TEMPLATES.some((a) => arcKey(a.template) === arcKey(arc.template));
  const sections: { id: string; heading: string; arcs: readonly ArcTemplateDef[] }[] = [
    {
      id: 'any',
      heading: words.t('storyboard.arc.anyStory'),
      arcs: ARC_TEMPLATES.filter((a) => isBuiltIn(a.template)),
    },
    {
      id: 'class',
      heading: words.t('storyboard.arc.fromClass'),
      arcs: [
        ...ARC_TEMPLATES.filter((a) => !isBuiltIn(a.template)),
        ...(known ? [] : [{ template: arc.template, parts: arc.parts }]),
      ],
    },
  ];
  const speech = {
    title: useFieldSpeech('title'),
    logline: useFieldSpeech('logline'),
    synopsis: useFieldSpeech('synopsis'),
  };
  return (
    <section className="sb-header" aria-labelledby="sb-header-title">
      <h2 id="sb-header-title" className="ss-visually-hidden">
        {words.t('storyboard.header')}
      </h2>
      <div className={rolled ? 'sb-header-top sb-fold-beside' : 'sb-header-top'}>
        <div className="sb-title">
          <TextField
            label={words.t('storyboard.title')}
            hideLabel
            placeholder={words.t('storyboard.titlePlaceholder')}
            value={p.manifest.title}
            maxLength={LIMITS.title}
            onChange={(v) => onChange(words.t('step.title'), setTitle(p, v), 'title')}
            {...(speech.title ? { speech: speech.title } : {})}
            onBlur={onLeave}
          />
        </div>
        <span className="sb-pill">{summary(p)}</span>
      </div>
      {!rolled && (
        <>
          <div className="sb-row">
            <TextField
              label={words.t('storyboard.logline')}
              placeholder={words.t('storyboard.loglinePlaceholder')}
              value={p.storyboard.logline}
              maxLength={LIMITS.logline}
              onChange={(v) => onChange(words.t('step.logline'), setLogline(p, v), 'logline')}
              {...(speech.logline ? { speech: speech.logline } : {})}
              onBlur={onLeave}
            />
          </div>
          <div className="sb-row">
            <TextField
              label={words.t('storyboard.synopsis')}
              placeholder={words.t('storyboard.synopsisPlaceholder')}
              multiline
              value={p.storyboard.synopsis}
              maxLength={LIMITS.synopsis}
              onChange={(v) => onChange(words.t('step.synopsis'), setSynopsis(p, v), 'synopsis')}
              {...(speech.synopsis ? { speech: speech.synopsis } : {})}
              onBlur={onLeave}
            />
          </div>
          <div className="sb-arc sb-fold-beside">
            <FilmKindChoice production={p} onChange={onChange} />
            <div className="sb-arc-choice">
              {/* One Arc menu: any story's arcs, then the class arcs (the owner's choice of 5 Dec). */}
              <Select
                className="sb-arc-picker"
                selectedKey={arcKey(arc.template)}
                onSelectionChange={(key) => {
                  const def = sections
                    .flatMap((x) => x.arcs)
                    .find((a) => arcKey(a.template) === String(key));
                  if (!def) return;
                  onChange(words.t('step.arc', { arc: arcName(def.template) }), setArc(p, def));
                }}
              >
                <Label className="sb-arc-label">{words.t('storyboard.arc')}</Label>
                <AriaButton className="sb-arc-button">
                  <SelectValue />
                  <Icon name="arrow_drop_down" />
                </AriaButton>
                <Popover className="ss-root sb-popover" style={themeStyle}>
                  <ListBox className="sb-menu sb-arc-menu" items={sections}>
                    {(section) => (
                      <ListBoxSection id={section.id}>
                        <Header className="sb-menu-heading">{section.heading}</Header>
                        {section.arcs.map((a) => (
                          <ListBoxItem
                            key={arcKey(a.template)}
                            id={arcKey(a.template)}
                            className="sb-menu-item"
                            textValue={arcName(a.template)}
                          >
                            {arcName(a.template)}
                          </ListBoxItem>
                        ))}
                      </ListBoxSection>
                    )}
                  </ListBox>
                </Popover>
              </Select>
              <span className="sb-arc-parts">
                {arc.parts.length === 0
                  ? words.t('storyboard.arc.freeHint')
                  : arc.parts.map(partName).join(' · ')}
              </span>
            </div>
          </div>
        </>
      )}
      <FoldButton
        rolled={rolled}
        onRoll={roll}
        rollName={words.t('storyboard.rollUpFilm')}
        unfoldName={words.t('storyboard.unfoldFilm')}
      />
    </section>
  );
}
