# Website drafts (WP19.1) and the teacher guide (WP19.2)

Session D keeps this folder. It holds the draft pages for **storystage.org**, and the teacher guide. The owner publishes them (19.1 is "C drafts; U publishes").

- **Status:** drafts, written from the approved mock-ups (decision 0044) and brought up to date with the app on 29 Nov 2026 (sound, voices, talk to type, the set-up from the Prompter's panel, the system key dialog, Class set-up as built, the school lock's file). Nothing here is published yet.
- **Workplan:** 19.1 (website pages: downloads per device, the browser version, a set-up guide for keys and the school lock, privacy, credits), 19.2 (teacher guide), and the teacher's-guide pages that 24.7 adds for each step of the teacher's journey.

## Pages

| Page | What it is | Waiting for |
|---|---|---|
| [index.md](index.md) | Home: what StoryStage is, who it's for, and where to go next | — |
| [download.md](download.md) | The apps for each device, and the browser version | Signed builds, store listings and install sizes (WP15.4–15.6, M6) |
| [set-up.md](set-up.md) | Getting started: a learner on their own, an adult adding the Prompter, a school or club | How the Prompter reaches a whole class (WP24.3, M1); a lock example for each platform (WP15.3); Anthropic on parents holding the key (WP17.5) |
| [privacy.md](privacy.md) | Publishes Parts 1 and 2 of the privacy notice, `docs/privacy.md` | Who provides StoryStage (the owner); the date it goes up |
| [feedback.md](feedback.md) | Feedback and problems: what to send to feedback@storystage.org, and what never to send | — |
| [credits.md](credits.md) | Who made what StoryStage is built from | The Alice credit wording (CMU's reply, WP17.1); the commissioned cast (WP3.6); the sound shelf's list; the full lists, generated at release |
| [teacher-guide/](teacher-guide/index.md) | The teacher guide (19.2, merged in #81) | Its own open items |
| [teacher-pack/](teacher-pack/index.md) | The KS1–KS2 teacher pack (16.9), from `docs/curriculum/teacher-pack/`: the progression map's stages and order, and the printable sheets as PDFs (uploaded to the media library); later class films and slides. Its child page [progression-map.md](teacher-pack/progression-map.md) is the full progression map | The pack's review with teachers (16.6) |

### Fixed addresses

The studio's **Settings › Help and guides** (decision 0077, 12.6) links to two pages, so their addresses must not change once the apps ship:

- **The teacher guide:** `https://storystage.org/teacher-guide/`. Its pages are WordPress child pages under it, such as `/teacher-guide/class-set-up/`.
- **The teacher pack:** `https://storystage.org/teacher-pack/`, a page of its own, linked from the guide's start page and its curriculum page. The full map is its child page, `/teacher-pack/progression-map/`.

Both pages must be up before the pilot (M7). Until then the links in a release-candidate build lead nowhere, so those builds stay with the project team.

## Where it goes (decision 0046)

- **The website, `storystage.org`,** is the existing WordPress site on Bluehost, built with Elementor. Each reviewed page here becomes a WordPress page, updated through WPVibe. The `title` and `description` in each page's header block become the page title and its meta description, and `order` its place in the menu.
- **The browser version, `app.storystage.org`,** is a separate subdomain with its own clean folder on the same Bluehost account: the static build of `apps/studio` (15.6), and nothing else. No WordPress there. Builds are uploaded through Bluehost's file manager.
- **Pictures** are the approved mock-up screenshots in `docs/design/direction-a/screenshots/`, uploaded to the WordPress media library with their alt text. The app now runs, so **take real screenshots before publishing** wherever the screen is built: some screens have changed since the mock-ups (Class set-up, and the key, which is added in a system dialog).
- **Licence:** the text is CC BY 4.0 (decision 0045). Each page's footer says so: "Text: CC BY 4.0. From StoryStage (storystage.org)".

## Rules for the website itself

The site makes the same promises as the app, so it has to keep them:

- **No analytics, no tracking, no adverts, no cookies for visitors.** Then it needs no cookie banner. (WordPress sets cookies only for people logged in to edit the site.)
- **Nothing loaded from third parties:** fonts and images are served from the site itself (the app's fonts are bundled, decision 0031), and there are no embedded videos or social media widgets. Links to other sites are plain links.
- **Accessible:** WCAG 2.2 AA, like the app (CLAUDE.md rule 7), with text alternatives for every picture, and a page that works with the keyboard alone.
- **Plain words:** UK English, short sentences, product terms used exactly (Storyboard, Production stage, Screening room, Backstage, Cast, Props, Set, Backdrops, the Prompter, Rehearse, frame, shot, Talk to type, Speech, Music, Sound FX), and button names as the app shows them. The site is for adults, so it may say "AI" and, once, that Anthropic calls the Claude key an "API key"; the app never does.
- **No promises ahead of the decisions.** Anything still open is marked like this: **[Open: what is waiting, and the workplan item]**. Remove the mark when the decision lands.
- **The host's own logs:** Bluehost keeps ordinary server logs for both the site and the browser version, such as visitors' IP addresses. The privacy notice (17.4) covers them.

## Before the first page goes up: check the WordPress site

WordPress, Elementor and Bluehost's own plugins can quietly break the rules above. Check, and fix where needed:

1. **Plugins:** no statistics or analytics plugins (for example Jetpack Stats, Site Kit, MonsterInsights), no marketing or chat widgets, nothing that adds a cookie banner. Bluehost installs some plugins by default; review them.
2. **Elementor:** switch off Google Fonts loading (Elementor › Settings › Advanced) and Font Awesome from a CDN, and host the fonts on the site.
3. **Theme:** no Google Fonts or other external loads in the theme.
4. **Comments, emojis and embeds:** comments off; WordPress's emoji and oEmbed scripts off if they load from elsewhere.
5. **Look at a page as a visitor:** load it with the browser's developer tools open, and confirm every request goes to `storystage.org` and no cookies are set.

The site isn't connected to WPVibe yet; connecting it is a one-click authorisation by the owner.

## Still to decide (owner)

- The contact address for the site (privacy questions, problem reports, schools): **feedback@storystage.org** (decision 0063; live since 28 Nov 2026).
- Connecting `storystage.org` to WPVibe, and setting up the `app.storystage.org` subdomain on Bluehost, when the first pages and builds are ready.
