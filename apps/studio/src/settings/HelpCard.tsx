/**
 * Settings › Help and guides (decision 0077; workplan 12.6; Direction A screen 11's "Help and
 * guides", where "lesson plans and slides live"): the teacher guide (19.2) and the teacher pack
 * (16.9), both on storystage.org, and where learners find help in the studio itself: Learn's
 * guided films and Show tips.
 *
 * The addresses are in `help-links.json`, with About's privacy notice, kept in one place for the
 * apps' native layer, which opens only the links it knows (spec 07 section 9.6a).
 */
import type { OpenLink } from '@storystage/host';
import { words } from '../strings.ts';
import HELP_LINKS from './help-links.json';
import { LinkOut } from './LinkOut.tsx';

export interface HelpCardProps {
  /** The host's `openLink`: the apps' way to open a link; `null` in the browser version. */
  readonly openLink: OpenLink | null;
}

export function HelpCard({ openLink }: HelpCardProps) {
  return (
    <div className="st-page">
      <section className="st-card st-help" aria-labelledby="st-help-title">
        <h2 id="st-help-title" className="st-card-title">
          {words.t('help.title')}
        </h2>
        <ul className="st-guides">
          <li className="st-guide">
            <p className="st-guide-text">{words.t('help.guide')}</p>
            <LinkOut href={HELP_LINKS.teacherGuide} openLink={openLink}>
              {words.t('help.openGuide')}
            </LinkOut>
          </li>
          <li className="st-guide">
            <p className="st-guide-text">{words.t('help.pack')}</p>
            <LinkOut href={HELP_LINKS.teacherPack} openLink={openLink}>
              {words.t('help.openPack')}
            </LinkOut>
          </li>
        </ul>
        <p className="st-note">{words.t('help.inBrowser')}</p>
        <p className="st-note">{words.t('help.learners')}</p>
      </section>
    </div>
  );
}
