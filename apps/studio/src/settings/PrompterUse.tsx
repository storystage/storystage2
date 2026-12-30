/**
 * Settings › The Prompter's use today (07-ux section 9.4): each pupil's requests, and this
 * device's, against the day's limit. It's read again each time its tab shows.
 */
import type { HostInterface, Pupil, UsageToday } from '@storystage/host';
import { useEffect, useState } from 'react';
import { words } from '../strings.ts';
import { useTabShown } from './SettingsTabs.tsx';

export function PrompterUseCard({
  host,
}: {
  host: Pick<HostInterface, 'classes' | 'prompterUsage'>;
}) {
  const { classes, prompterUsage: usage } = host;
  const shown = useTabShown();
  const [found, setFound] = useState<{ today: UsageToday; pupils: readonly Pupil[] } | null>(null);
  useEffect(() => {
    if (!usage || !shown) return;
    let gone = false;
    Promise.all([usage.today(), classes.pupils().catch(() => [])]).then(
      ([today, pupils]) => !gone && setFound({ today, pupils }),
      () => !gone && setFound(null),
    );
    return () => {
      gone = true;
    };
  }, [usage, classes, shown]);
  if (!found) return null;
  const { today, pupils } = found;
  const nameOf = (id: string | null) =>
    id === null
      ? words.t('settings.usage.device')
      : (pupils.find((p) => p.id === id)?.name ?? words.t('settings.usage.gone'));
  const amount = (used: number) =>
    today.dailyCap === null
      ? String(used)
      : words.t('settings.usage.of', { used, cap: today.dailyCap });
  return (
    <div className="st-page">
      <section className="st-card" aria-labelledby="st-usage-title">
        <h2 id="st-usage-title" className="st-card-title">
          {words.t('settings.usage')}
        </h2>
        <p className="st-note">{words.t('settings.usage.help')}</p>
        {today.entries.length === 0 ? (
          <p className="st-note">{words.t('settings.usage.none')}</p>
        ) : (
          <table className="st-usage">
            <thead>
              <tr>
                <th scope="col">{words.t('settings.usage.pupil')}</th>
                <th scope="col">{words.t('settings.usage.requests')}</th>
              </tr>
            </thead>
            <tbody>
              {[...today.entries]
                .sort((a, b) => b.used - a.used)
                .map((e) => (
                  <tr key={e.pupil ?? 'device'}>
                    <td>{nameOf(e.pupil)}</td>
                    <td>{amount(e.used)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
