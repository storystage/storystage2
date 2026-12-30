/**
 * Settings › Class set-up, first of all: this device's settings aren't all in force, and why (spec
 * 05 section 3.9; D's words). Pupils see it too, so it says that their films are fine. With no
 * policy, in the browser version, or with nothing wrong, it isn't there.
 */
import type { PolicyInForce } from '@storystage/host';
import { useId } from 'react';
import { words } from '../strings.ts';
import { TabMark } from './SettingsTabs.tsx';
import { settingsFrom } from './settingsFrom.ts';

const CASES = {
  unreadable: { title: 'inForce.unreadable.title', help: 'inForce.unreadable.help' },
  device: { title: 'inForce.device.title', help: 'inForce.device.help' },
  school: { title: 'inForce.school.title', help: 'inForce.school.help' },
} as const;

/**
 * No card, as there's nothing to say. Any line that sends somebody here for the reason is one that
 * doesn't name the school (`settingsFrom`), so the card always shows then.
 */
const allInForce = (policy: PolicyInForce) =>
  policy.source === 'none' || (settingsFrom(policy) === 'school' && policy.diagnostic === null);

/** On the tab that has the card, so it's found from any other. */
export function SettingsInForceMark({ policy }: { policy: PolicyInForce }) {
  return allInForce(policy) ? null : <TabMark icon="error" said={words.t('settings.tab.device')} />;
}

export function SettingsInForceCard({ policy }: { policy: PolicyInForce }) {
  const id = useId();
  const { diagnostic, set } = policy;
  if (allInForce(policy)) return null;
  const says = CASES[settingsFrom(policy)];
  return (
    <div className="st-page">
      <section className="st-card" aria-labelledby={id}>
        <h2 id={id} className="st-card-title">
          {words.t(says.title)}
        </h2>
        <p className="st-dialog-text">{words.t(says.help)}</p>
        <p className="st-dialog-text">{words.t('inForce.after')}</p>
        {diagnostic !== null && (
          <>
            <h3 className="st-subtitle">{words.t('inForce.wrong')}</h3>
            <p className="st-note">{diagnostic}</p>
          </>
        )}
        <h3 className="st-subtitle">{words.t('inForce.inUse')}</h3>
        {set.length === 0 ? (
          <p className="st-note">{words.t('inForce.none')}</p>
        ) : (
          <ul className="st-in-force">
            {set.map((name) => (
              <li key={name}>
                <code>{name}</code>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
