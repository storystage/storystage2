/**
 * Settings in tabs (the owner's ask, 30 Dec 2026; 07-ux section 9.3a). Every tab's cards stay on
 * the page while Settings is open, the others hidden, so changing tab loses nothing: a self-test
 * goes on, and half-typed words and a report already made are still there.
 */
import { Icon, type IconName } from '@storystage/ui';
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { Tab, TabList, TabPanel, Tabs } from 'react-aria-components';
import { words } from '../strings.ts';
import {
  keepSettingsTab,
  lastSettingsTab,
  settingsCard,
  type SettingsCard,
  type SettingsTab,
} from './settingsTab.ts';

export interface SettingsPage {
  readonly id: SettingsTab;
  readonly cards: ReactNode;
  /** A `TabMark`, or what draws one while something in the tab wants a look. */
  readonly mark?: ReactNode;
}

/** An icon beside a tab's name, with its words: after the name to a screen reader, or on pointing. */
export function TabMark({ icon, said }: { icon: IconName; said: string }) {
  return (
    <>
      <span className="ss-visually-hidden">, {said}</span>
      <span
        className="st-tab-mark"
        aria-hidden="true"
        title={said.charAt(0).toUpperCase() + said.slice(1)}
      >
        <Icon name={icon} size={18} />
      </span>
    </>
  );
}

const Shown = createContext(true);
/** Whether the tab a card is in shows now. True for a card that's in no tab. */
export const useTabShown = () => useContext(Shown);

export function SettingsTabs({
  pages,
  start,
  mustSee,
}: {
  /** The tabs, in order. One alone has no tab: only its cards. */
  pages: readonly SettingsPage[];
  /** The tab to open on before anybody has chosen one on this device. */
  start: SettingsTab;
  /** Asked once, as Settings opens: a tab to open on whatever was last chosen, if there is one. */
  mustSee?: () => SettingsTab | null;
}) {
  const root = useRef<HTMLDivElement>(null);
  const asked = useSyncExternalStore(settingsCard.subscribe, settingsCard.get);
  const [tab, setTab] = useState<SettingsTab>(
    () => asked?.tab ?? mustSee?.() ?? lastSettingsTab() ?? start,
  );
  const [seen, setSeen] = useState<SettingsCard | null>(asked);
  if (asked && asked !== seen) {
    setSeen(asked);
    setTab(asked.tab);
  }
  useEffect(() => {
    if (!asked) return;
    const card = document.getElementById(asked.title)?.closest('section');
    if (card && root.current?.contains(card)) {
      card.scrollIntoView?.({ block: 'start' });
      card.querySelector('button')?.focus({ preventScroll: true });
    }
    settingsCard.shown();
  }, [asked]);

  // The tab last chosen may not be here: before a name is chosen, there are fewer.
  const shown = [tab, start].find((id) => pages.some((p) => p.id === id)) ?? pages[0]?.id;
  if (!shown || pages.length < 2)
    return (
      <div ref={root} className="st-tabs">
        {pages[0]?.cards}
      </div>
    );
  return (
    <Tabs
      ref={root}
      className="st-tabs"
      selectedKey={shown}
      onSelectionChange={(key) => {
        const next = pages.find((p) => p.id === key)?.id;
        // Only a change is somebody's choice.
        if (!next || next === shown) return;
        setTab(next);
        keepSettingsTab(next);
      }}
    >
      <TabList className="st-tab-list" aria-label={words.t('settings.tabs')}>
        {pages.map(({ id, mark }) => (
          <Tab key={id} id={id} className="st-tab">
            {words.t(`settings.tab.${id}`)}
            {mark}
          </Tab>
        ))}
      </TabList>
      {pages.map(({ id, cards }) => (
        <TabPanel key={id} id={id} shouldForceMount className="st-tab-panel">
          <Shown value={id === shown}>{cards}</Shown>
        </TabPanel>
      ))}
    </Tabs>
  );
}
