/**
 * The browser version's AAC encoder's credits (WP11.5, decision 0094), apart from `credits.ts`:
 * the apps' list of links they may open is checked against every link in that file
 * (`credit_links.rs`), and the apps never show these, as they don't carry the encoder.
 * `credits.ts` re-exports them, so `@storystage/export/credits` still gives them.
 */
import type { FilmCreditLine } from './credits.ts';

/**
 * The AAC encoder the browser version carries for a browser that can't encode AAC itself (WP11.5,
 * decision 0094), for its About screen, as `NOTICE` credits it: FFmpeg's encoder, inside
 * Mediabunny's. **Where it came from** opens the folder's SOURCE.txt: what it is, our copy of
 * its exact source, and how to put another build in its place. The apps don't carry it, so they
 * don't list it, and a film's roll never does.
 */
export const AAC_ENCODER_CREDITS: readonly FilmCreditLine[] = [
  {
    text: 'FFmpeg’s AAC encoder, by the FFmpeg developers',
    licence: {
      name: 'GNU LGPL 2.1 or later',
      url: 'https://www.gnu.org/licenses/old-licenses/lgpl-2.1.html',
    },
    source: 'https://app.storystage.org/aac-encoder/SOURCE.txt',
  },
  {
    text: 'Mediabunny’s AAC encoder, by Vanilagy and contributors',
    licence: { name: 'MPL 2.0', url: 'https://www.mozilla.org/MPL/2.0/' },
    source: 'https://github.com/Vanilagy/mediabunny/tree/v1.66.8/packages/aac-encoder',
  },
];
