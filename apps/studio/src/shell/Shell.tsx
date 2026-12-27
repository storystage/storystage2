import {
  Button,
  Icon,
  MODES,
  ModePanel,
  ModeTabList,
  ModeTabs,
  NeutralNote,
  messages,
  type IconName,
  type Mode,
  type ModeBadge,
} from '@storystage/ui';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ToggleButton } from 'react-aria-components';
import { words } from '../strings.ts';
import { INSTEAD, StageGuard } from './StageGuard.tsx';

/** One change undone (1) or redone (-1), and the film after it. */
export type HistoryStep = (by: 1 | -1, film: unknown) => void;

/** Learn and Settings open over the current mode and close back to it (07-ux §2.1). */
export type Overlay = 'learn' | 'settings';

export interface ShellProps {
  /** The production's title and a sub-line ("Scene 2 · Frame 2.3"), once a production is open. */
  title?: ReactNode;
  subtitle?: ReactNode;
  /** The working area of each mode. WP10a, WP7 and WP11b build them. */
  panels: Readonly<Record<Mode, ReactNode>>;
  /** What Learn and Settings show while open. Learn's is given a way to close it (a film starting). */
  learn?: ReactNode | ((close: () => void) => ReactNode);
  settings?: ReactNode;
  initialMode?: Mode;
  /** The mode, when the App needs to change it ("Go to the Storyboard"); the shell keeps it otherwise. */
  mode?: Mode;
  onModeChange?: (mode: Mode) => void;
  /** A note across every mode, above the working area: a failed save, a film opened read-only. */
  notice?: ReactNode;
  /**
   * The study bar (spec 14 section 6.3): the working area's first row for a whole study session,
   * apart from the notices, which come and go.
   */
  studyBar?: ReactNode;
  /**
   * Learn or Settings opened (true) or closed (false). The panels stay mounted under them, so a
   * panel that plays (the Screening room) pauses while it's hidden.
   */
  onOverlayChange?: (open: boolean, overlay: Overlay | null) => void;
  /** Something going on in a mode, as a badge on its tab: an export running (S2's #317). */
  badges?: Partial<Record<Mode, ModeBadge>>;
  /** The open film: a stage that couldn't be shown is tried again when it changes. */
  film?: unknown;
  /** Undo and Redo, for a stage that can't be shown: each stage's own go with it. */
  history?: (onStep: HistoryStep) => ReactNode;
}

/**
 * The studio's shell (Direction A, "Global layout"): a 64 px header with the logo and the
 * production's title, the three mode tabs and, set apart, Learn and Settings; below it the working
 * area inside a 3 px amber frame. Below 1024 px wide, a note asks for more room (decision 0033).
 */
export function Shell({
  title,
  subtitle,
  panels,
  learn,
  settings,
  initialMode = 'storyboard',
  mode: controlled,
  onModeChange,
  notice,
  studyBar,
  onOverlayChange,
  badges,
  film,
  history,
}: ShellProps) {
  const [own, setOwn] = useState<Mode>(initialMode);
  const mode = controlled ?? own;
  const [overlay, setShown] = useState<Overlay | null>(null);
  const setOverlay = (next: Overlay | null) => {
    setShown(next);
    if (next !== overlay) onOverlayChange?.(next !== null, next);
  };
  // Faults in each stage since it was last well (7.20).
  const [faults, setFaults] = useState<Partial<Record<Mode, number>>>({});
  const onFault = useCallback((m: Mode) => setFaults((f) => ({ ...f, [m]: (f[m] ?? 0) + 1 })), []);
  const onWell = useCallback((m: Mode) => setFaults((f) => ({ ...f, [m]: 0 })), []);
  // Undo and Redo from a stage that can't be shown, while the film is as the last of them left it.
  const [tried, setTried] = useState<{ mode: Mode; film: unknown; undone: number } | null>(null);
  const undoneIn = (m: Mode) => (tried?.mode === m && tried.film === film ? tried.undone : null);
  // Settings opened for Report a problem: that card, in view and with the focus.
  const [reports, setReports] = useState(0);
  useEffect(() => {
    if (reports === 0) return;
    const card = document.querySelector('.st-problem');
    card?.scrollIntoView?.({ block: 'start' });
    card?.querySelector('button')?.focus({ preventScroll: true });
  }, [reports]);
  const modeName = messages.t(`mode.${mode}`);
  const toggle = (which: Overlay) => (on: boolean) => setOverlay(on ? which : null);
  const changeMode = (next: Mode) => {
    setOwn(next);
    onModeChange?.(next);
    setOverlay(null);
  };

  return (
    <>
      <div className="studio-shell" data-overlay={overlay ?? undefined}>
        <ModeTabs mode={mode} onModeChange={changeMode}>
          <header className="studio-header">
            <div className="studio-brand">
              <LogoMark />
              <span className="studio-wordmark">
                {words.t('shell.wordmark.story')}
                <span className="studio-wordmark-stage">{words.t('shell.wordmark.stage')}</span>
              </span>
              {title && (
                <>
                  <span className="studio-divider" aria-hidden="true" />
                  <span className="studio-title">
                    <span className="studio-title-main">{title}</span>
                    {subtitle && <span className="studio-title-sub">{subtitle}</span>}
                  </span>
                </>
              )}
            </div>
            <div className="studio-modes">
              <ModeTabList badges={badges} />
            </div>
            <div className="studio-tools">
              <span className="studio-divider" aria-hidden="true" />
              <HeaderTool
                icon="school"
                label={messages.t('header.learn')}
                kind="button"
                isSelected={overlay === 'learn'}
                onChange={toggle('learn')}
              />
              <HeaderTool
                icon="settings"
                label={messages.t('header.settings')}
                kind="tab"
                isSelected={overlay === 'settings'}
                onChange={toggle('settings')}
              />
            </div>
          </header>
          <main className="studio-frame">
            {studyBar}
            {notice && <div className="studio-notice">{notice}</div>}
            <div className="studio-panels" hidden={overlay !== null}>
              {MODES.map((m) => (
                <ModePanel key={m} mode={m}>
                  <h1 className="ss-visually-hidden">{messages.t(`mode.${m}`)}</h1>
                  <StageGuard
                    mode={m}
                    faults={faults[m] ?? 0}
                    insteadFailed={(faults[INSTEAD[m]] ?? 0) > 0}
                    again={film}
                    undone={undoneIn(m)}
                    history={history?.((by, next) =>
                      setTried({
                        mode: m,
                        film: next,
                        undone: Math.max(0, (undoneIn(m) ?? 0) + by),
                      }),
                    )}
                    onFault={onFault}
                    onWell={onWell}
                    onReport={() => {
                      setOverlay('settings');
                      setReports((n) => n + 1);
                    }}
                  >
                    {panels[m]}
                  </StageGuard>
                </ModePanel>
              ))}
            </div>
          </main>
        </ModeTabs>
        {/*
          Learn and Settings lie over the working area, outside the mode tabs: React Aria's Tabs
          renders everything inside it while building its collection, except tab panels, and a
          list or grid in there would find no state.
        */}
        {overlay && (
          <section className="studio-overlay" aria-labelledby="studio-overlay-title">
            <h1 id="studio-overlay-title" className="studio-overlay-title">
              {words.t(overlay === 'learn' ? 'shell.learn.title' : 'shell.settings.title')}
            </h1>
            <Button variant="quiet" icon="chevron_left" onPress={() => setOverlay(null)}>
              {words.t('shell.back', { mode: modeName })}
            </Button>
            {overlay === 'learn'
              ? typeof learn === 'function'
                ? learn(() => setOverlay(null))
                : learn
              : settings}
          </section>
        )}
      </div>
      <div className="studio-too-narrow">
        <LogoMark />
        <h1 className="studio-overlay-title">{words.t('shell.tooNarrow.title')}</h1>
        <NeutralNote>{messages.t('note.tooNarrow')}</NeutralNote>
      </div>
    </>
  );
}

/**
 * Direction A's logo: a spotlight beam, a lamp and a pool of light. Not a clapperboard. The
 * beam's sides are the outer common tangents of the lamp and the pool (the brand pack's beam
 * update, December 2026): its 360 grid's points, divided by 10.
 */
function LogoMark() {
  return (
    <svg className="studio-logo" viewBox="0 0 36 36" width="36" height="36" aria-hidden="true">
      <rect className="studio-logo-tile" x="0.5" y="0.5" width="35" height="35" rx="9.5" />
      <polygon
        className="studio-logo-beam"
        points="5.342,8.008 11.055,4.108 32.591,27.106 15.112,28.472"
      />
      <circle className="studio-logo-lamp" cx="8.5" cy="6.5" r="3.5" />
      <ellipse className="studio-logo-pool" cx="24" cy="28" rx="9" ry="3" />
    </svg>
  );
}

interface HeaderToolProps {
  icon: IconName;
  label: string;
  /** Settings becomes an amber tab when open, Learn an amber button (Direction A). */
  kind: 'button' | 'tab';
  isSelected: boolean;
  onChange: (isSelected: boolean) => void;
}

/** Learn or Settings: 84 × 46, an icon over its label, pressed while its view is open. */
function HeaderTool({ icon, label, kind, isSelected, onChange }: HeaderToolProps) {
  return (
    <ToggleButton
      className="studio-tool"
      data-kind={kind}
      isSelected={isSelected}
      onChange={onChange}
    >
      <Icon name={icon} size={22} />
      <span>{label}</span>
    </ToggleButton>
  );
}
