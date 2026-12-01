/**
 * A link out of StoryStage, to a page on the web: About's credits (a licence's deed, an item's own
 * page) and Help and guides. It stays a link, showing where it goes. In the apps the host's
 * `openLink` opens it in the system's browser (spec 07 section 9.6a), as a new tab may not open
 * there; in the browser version it's a plain link to a new tab.
 */
import type { OpenLink } from '@storystage/host';
import type { MouseEvent } from 'react';

export function LinkOut({
  href,
  label,
  openLink,
  className = 'st-credit-link',
  children,
}: {
  href: string;
  label?: string;
  /** The host's `openLink`: the apps' way to open a link; `null` in the browser version. */
  openLink: OpenLink | null;
  className?: string;
  children: string;
}) {
  return (
    <a
      className={className}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      {...(label ? { 'aria-label': label } : {})}
      {...(openLink
        ? {
            onClick: (e: MouseEvent) => {
              e.preventDefault();
              void openLink(href);
            },
          }
        : {})}
    >
      {children}
    </a>
  );
}
