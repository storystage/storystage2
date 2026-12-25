import {
  deleteScene,
  type Production,
  type SceneId,
  type Transition,
  type SceneStep,
} from '@storystage/production';
import { Button, Dialog, Icon, NeutralNote, Segmented, useThemeStyle } from '@storystage/ui';
import { useState } from 'react';
import {
  Button as AriaButton,
  Label,
  ListBox,
  ListBoxItem,
  Popover,
  Select,
  SelectValue,
} from 'react-aria-components';
import { SceneLength } from '../lengths/SceneLength.tsx';
import type { SceneLengths } from '../lengths/sceneLengths.ts';
import { SpokenField } from '../speech/SpokenField.tsx';
import { words } from '../strings.ts';
import {
  LIMITS,
  framesOf,
  sceneNumber,
  setCardArcPart,
  setCardHeading,
  setTransition,
} from './edits.ts';
import { FoldButton, useFold } from './folds.tsx';
import { partName, partQuestion } from './ScriptHeader.tsx';
import { useSketches } from './sketchSource.tsx';

export interface SceneDetailsProps {
  production: Production;
  scene: SceneId;
  /** How long each scene is now, where that's known (0097). */
  lengths: SceneLengths;
  readOnly: boolean;
  onAnnounce: (text: string) => void;
  onChange: (label: string, next: Production, key?: string) => void;
  /** A scene step (delete): the program and the rest of the production, one undo step. */
  onStep: (step: SceneStep) => void;
  onLeave: () => void;
  /** After a delete, the strip chooses another scene. */
  onDeleted: () => void;
}

/** The "None" choice: no part of the arc. An arc's parts are words, so this can't be one. */
const NO_PART = '~none';

const TRANSITIONS: readonly Transition['kind'][] = ['cut', 'fadeToBlack', 'crossfade'];

/**
 * The chosen scene's card in full (`07-ux.md` section 6.4): its heading (place and time), part of
 * the arc, how it ends, its cast, and Delete scene, which asks first. The cast is filled from
 * Backstage (10.9). Part of the arc and Ends with share a row, and rolled up the card shows only
 * its heading (the owner's asks of 9 Dec), for every scene alike.
 */
export function SceneDetails({
  production: p,
  scene,
  lengths,
  readOnly,
  onAnnounce,
  onChange,
  onStep,
  onLeave,
  onDeleted,
}: SceneDetailsProps) {
  const art = useSketches();
  const themeStyle = useThemeStyle();
  const [confirming, setConfirming] = useState(false);
  const [rolled, roll] = useFold('scene');
  const [refusal, setRefusal] = useState<string | null>(null);
  const card = p.storyboard.cards.find((c) => c.id === scene);
  const entry = p.manifest.runningOrder.find((r) => r.scene === scene);
  if (!card || !entry) return null;
  const n = sceneNumber(p, scene);
  const last = n === p.manifest.runningOrder.length;
  const frameCount = framesOf(p, scene).length;
  const { parts } = p.storyboard.arc;

  const remove = () => {
    const result = deleteScene(p, scene, words.t('step.deleteScene', { n }));
    if (!result.ok) {
      setRefusal(result.refusal.code === 'refused' ? result.refusal.reason : null);
      return;
    }
    setConfirming(false);
    onStep(result.step);
    onDeleted();
  };

  return (
    <section className="sb-details" aria-labelledby="sb-details-title">
      <h2 id="sb-details-title" className="sb-details-title">
        {words.t('storyboard.scene.details', { n })}
      </h2>
      <div className={rolled ? 'sb-row sb-fold-beside' : 'sb-row'}>
        <SpokenField
          field={`heading:${scene}`}
          label={words.t('storyboard.scene.heading')}
          placeholder={words.t('storyboard.scene.headingPlaceholder')}
          value={card.heading}
          maxLength={LIMITS.heading}
          onChange={(v) =>
            onChange(
              words.t('step.heading', { n }),
              setCardHeading(p, scene, v),
              `heading:${scene}`,
            )
          }
          onBlur={onLeave}
        />
      </div>
      {!rolled && (
        <>
          <div className="sb-details-row sb-details-arc-row">
            {/* A menu, as the Arc is (the owner's choice of 5 Dec): a class arc's five long names,
                or 5-part's, don't fit as buttons on an iPad. */}
            {parts.length > 0 && (
              <div className="sb-details-part">
                <Select
                  className="sb-details-picker"
                  selectedKey={card.arcPart ?? NO_PART}
                  onSelectionChange={(key) => {
                    if (key === null) return;
                    const part = String(key);
                    if (part === (card.arcPart ?? NO_PART)) return;
                    onChange(
                      part === NO_PART
                        ? words.t('step.noArcPart', { n })
                        : words.t('step.arcPart', { n, part: partName(part) }),
                      setCardArcPart(p, scene, part === NO_PART ? null : part),
                    );
                  }}
                >
                  <Label className="sb-details-label">{words.t('storyboard.scene.arcPart')}</Label>
                  <AriaButton className="sb-arc-button">
                    <SelectValue />
                    <Icon name="arrow_drop_down" />
                  </AriaButton>
                  <Popover className="ss-root sb-popover" style={themeStyle}>
                    <ListBox
                      className="sb-menu sb-arc-menu"
                      items={[
                        { id: NO_PART, name: words.t('storyboard.scene.noPart') },
                        ...parts.map((part) => ({ id: part, name: partName(part) })),
                      ]}
                    >
                      {(item) => (
                        <ListBoxItem id={item.id} className="sb-menu-item" textValue={item.name}>
                          {item.name}
                        </ListBoxItem>
                      )}
                    </ListBox>
                  </Popover>
                </Select>
                {/* A class arc's part asks its question (WP16.6), under it; the learner writes the
                  answer. */}
                {card.arcPart !== null && partQuestion(card.arcPart) && (
                  <p className="sb-details-question">{partQuestion(card.arcPart)}</p>
                )}
              </div>
            )}
            <span className="sb-details-ends">
              <span className="sb-details-label" aria-hidden="true">
                {words.t('storyboard.scene.transition')}
              </span>
              <Segmented
                label={words.t('storyboard.scene.transition')}
                options={TRANSITIONS.map((kind) => ({
                  id: kind,
                  label: words.t(`storyboard.transition.${kind}`),
                }))}
                value={entry.transition.kind}
                onChange={(kind) =>
                  onChange(
                    words.t('step.transition', {
                      n,
                      transition: words.t(`storyboard.transition.${kind}`).toLowerCase(),
                    }),
                    setTransition(p, scene, kind),
                  )
                }
              />
            </span>
            {last && (
              <span className="sb-details-hint">{words.t('storyboard.scene.lastEnding')}</span>
            )}
          </div>
          <div className="sb-details-row">
            <span className="sb-details-label">{words.t('storyboard.scene.cast')}</span>
            <span className="sb-details-cast">
              {card.cast.length === 0
                ? words.t('storyboard.scene.noCast')
                : card.cast.map((m) => art.name(m)).join(', ')}
            </span>
          </div>
          <SceneLength
            // Another scene starts afresh, without what the button said of this one.
            key={scene}
            production={p}
            scene={scene}
            lengths={lengths}
            readOnly={readOnly}
            help="tooltip"
            onPlan={onChange}
            onAnnounce={onAnnounce}
          />
          {(frameCount < 3 || frameCount > 9) && (
            <p className="sb-details-hint">{words.t('storyboard.scene.framesHint')}</p>
          )}
          <div className="sb-fold-beside">
            <Button variant="quiet" icon="close" onPress={() => setConfirming(true)}>
              {words.t('storyboard.scene.delete')}
            </Button>
          </div>
        </>
      )}
      <Dialog
        isOpen={confirming}
        onOpenChange={(open) => {
          setConfirming(open);
          if (!open) setRefusal(null);
        }}
        title={words.t('storyboard.scene.deleteTitle', { n })}
        width={520}
      >
        {refusal ? (
          <NeutralNote>{refusal}</NeutralNote>
        ) : (
          <p className="sb-dialog-text">{words.t('storyboard.scene.deleteWhat')}</p>
        )}
        <div className="sb-dialog-actions">
          {!refusal && (
            <Button variant="stop" icon="close" iconFilled={false} onPress={remove}>
              {words.t('storyboard.scene.delete')}
            </Button>
          )}
          <Button variant="secondary" onPress={() => setConfirming(false)}>
            {words.t('storyboard.scene.keep')}
          </Button>
        </div>
      </Dialog>
      <FoldButton
        rolled={rolled}
        onRoll={roll}
        rollName={words.t('storyboard.scene.rollUp', { n })}
        unfoldName={words.t('storyboard.scene.unfold', { n })}
      />
    </section>
  );
}
