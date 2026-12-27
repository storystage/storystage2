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
| [privacy.md](privacy.md) | Publishes Parts 1 and 2 of the privacy notice, `docs/privacy.md` | The date it goes up |
| [cookies.md](cookies.md) | Cookies: none for visitors; what the browser version stores (19.10) | — |
| [accessibility.md](accessibility.md) | The accessibility statement, for the site and StoryStage (19.10) | The check before launch (19.9) and its date |
| [safeguarding.md](safeguarding.md) | How StoryStage keeps children safe, and how to raise a concern (19.10) | — (a DBS section returns if checks are in place, 0082) |
| [terms.md](terms.md) | Terms of use (19.10) | The owner's approval (0082); the effective date |
| [it-requirements.md](it-requirements.md) | IT requirements, for school IT staff: devices, the addresses StoryStage contacts, where work is kept, installing, the lock and updates (19.10) | The iPad's minimum version, installed sizes and the Windows installer (15.4–15.6); Poly Pizza's addresses (0058); a lock example for each platform (15.3) |
| [screening-room.md](screening-room.md) | Screening room (19.12): the playlist's link, how a school or family shares a film on YouTube safely, the project's checklist for adding one, and taking one off | The playlist's link, once the owner makes it |
| [other-tools.md](other-tools.md) | "StoryStage and other tools", under Resources: a fair comparison, dated and sourced, checked 4 Dec 2026 | A fresh check of every fact before each update of the page |
| [storystage-and-unreal.md](storystage-and-unreal.md) | "From StoryStage to Unreal Engine", for teachers, under Resources (`/resources/storystage-and-unreal-engine/`, page 373, linked from Resources' first paragraph): what carries over from the Story API to Unreal 5's Blueprints and C++ and to Verse, checked 6 Dec 2026. Published by S3 at the owner's request | A fresh check against Epic's pages before each update; UE6 news (Early Access end of 2027) |
| [mailing-list.md](mailing-list.md) | **Not a page:** the words for Mailchimp's sign-up page and emails, the site's link text, and the settings to check (19.11, 0082) | The owner's Mailchimp set-up |
| [feedback.md](feedback.md) | Feedback and problems: what to send to feedback@storystage.org, and what never to send | — |
| [credits.md](credits.md) | Who made what StoryStage is built from | The Alice credit wording (CMU's reply, WP17.1); the commissioned cast (WP3.6); the sound shelf's list; the full lists, generated at release |
| [teacher-guide/](teacher-guide/index.md) | The teacher guide (19.2, merged in #81) | Its own open items |
| [teacher-pack/](teacher-pack/index.md) | The KS1–KS2 teacher pack (16.9), from `docs/curriculum/teacher-pack/`: the progression map's stages and order, and the printable sheets as PDFs (uploaded to the media library); later class films and slides. Its child page [progression-map.md](teacher-pack/progression-map.md) is the full progression map | The pack's review with teachers (16.6) |

### Fixed addresses

The studio links to three pages, so their addresses must not change once the apps ship. **Settings › Help and guides** (decision 0077, 12.6) links to the teacher guide and the teacher pack, and **Settings › About StoryStage** to the privacy notice, which both app stores require inside the app (#994, `docs/store-listings.md`):

- **The teacher guide:** `https://storystage.org/teacher-guide/`. Its pages are WordPress child pages under it, such as `/teacher-guide/class-set-up/`.
- **The teacher pack:** `https://storystage.org/teacher-pack/`, a page of its own, linked from the guide's start page and its curriculum page. The full map is its child page, `/teacher-pack/progression-map/`.
- **The privacy notice:** `https://storystage.org/privacy-policy/`, exactly, with the trailing slash. `privacy.md`'s title is "Privacy", which WordPress would turn into `/privacy/`, so its header sets `slug: privacy-policy`. The footer, the mailing-list pages and both store listings use the same address.

The teacher guide and pack must be up before the pilot (M7), and the privacy notice before the apps are submitted to the stores. Until then the links in a release-candidate build lead nowhere, so those builds stay with the project team.

## The site's structure (decision 0079)

The owner's site plan of 2 Dec 2026 sets the menu:

- **How it works**
- **For schools**
- **For families**
- **Screening room:** a link to the curated YouTube playlist
- **Resources:** lesson plans, tutorials, the FAQ, the teacher guide and the teacher pack
- **About**
- a filled **Download** button

The footer links to the policy pages.

The drafts here map onto it like this:

- `index.md` is Home.
- `download.md` is Download.
- `set-up.md` sits under For schools and For families.
- `teacher-guide/` and `teacher-pack/` sit under Resources in the menu, but stay top-level pages (see Fixed addresses).
- `privacy.md` and `credits.md` go in the footer.
- `feedback.md` becomes Contact.

**Still to draft:**

- How it works
- For schools (leaders, IT and data protection)
- For families
- Resources
- About

These are on the live site already, built by the website session from the site plan, so they may need no draft here. The Screening room page, "StoryStage and other tools" and the policy pages (19.10) are drafted.

**Releases:** say what works now, and call the rest "next" or "later", without a release number or a date. The owner's plan of 27 December 2026: the Android app next, then the iPad app and AR, then projection (Export for MapMap first) and Welsh. Only the page Where your story can go lists what's coming.

## Where it goes (decision 0046)

- **The website, `storystage.org`,** is the existing WordPress site on Bluehost, built with Elementor. Each reviewed page here becomes a WordPress page, updated through WPVibe. The `title` and `description` in each page's header block become the page title and its meta description, and `order` its place in the menu. A `slug`, where there is one, is the page's address and must be used exactly.
- **The browser version, `app.storystage.org`,** is a separate subdomain with its own clean folder on the same Bluehost account: the static build of `apps/studio` (15.6), and nothing else. No WordPress there. Builds are uploaded through Bluehost's file manager.
- **Pictures** are real screenshots of the app in `website/screenshots/`, uploaded to the WordPress media library with their alt text. They were taken from the browser build (Edge, 1440 × 900 at 2×) with *The Owl and the Key* starter. The browser build has no Prompter, so the Prompter's pictures (Meet the Prompter, and the Prompter's plan) are still the approved mock-ups in `docs/design/direction-a/screenshots/` until they are taken in the Windows app.
- **Licence:** the text is CC BY 4.0 (decision 0045). Each page's footer says so: "Text: CC BY 4.0. From StoryStage (storystage.org)".
- **The legal line** in every page's footer (decision 0080): "StoryStage is a not-for-profit initiative of Sensonido Limited. Company registered in England number: 03929456. Registered office: 73 Redesdale Gardens, Isleworth, TW7 5JE."

## Rules for the website itself

The site makes the same promises as the app, so it has to keep them:

- **No tracking, no adverts, no cookies for visitors.** The only count of visitors is Koko Analytics on the site itself, with its cookie off (0082): no identifier carried across visits, no IP addresses kept, and nothing sent elsewhere (decision 0079). With no non-essential cookies, the site needs no cookie banner. (WordPress sets cookies only for people logged in to edit the site.)
- **Nothing loaded from third parties:** fonts and images are served from the site itself (the app's fonts are bundled, decision 0031), and there are no embedded videos or social media widgets. Links to other sites are plain links: so are the mailing list's sign-up page and the Screening room's YouTube playlist (0079).
- **Accessible:** WCAG 2.2 AA, like the app (CLAUDE.md rule 7), with text alternatives for every picture, and a page that works with the keyboard alone.
- **Plain words:** UK English, short sentences, product terms used exactly (Storyboard, Production stage, Screening room, Backstage, Cast, Props, Set, Backdrops, the Prompter, Rehearse, frame, shot, Talk to type, Speech, Music, Sound FX), and button names as the app shows them. The site is for adults, so it may say "AI" and, once, that Anthropic calls the Claude key an "API key"; the app never does.
- **No promises ahead of the decisions.** Anything still open is marked like this: **[Open: what is waiting, and the workplan item]**. Remove the mark when the decision lands.
- **The host's own logs:** Bluehost keeps ordinary server logs for both the site and the browser version, such as visitors' IP addresses. The privacy notice (17.4) covers them.

## Before the first page goes up: check the WordPress site

WordPress, Elementor and Bluehost's own plugins can quietly break the rules above. Check, and fix where needed:

1. **Plugins:** no statistics or analytics plugins that set cookies or send data elsewhere (for example Jetpack Stats, Site Kit, MonsterInsights), only Koko Analytics, with its cookie switched off (0082); no marketing or chat widgets, nothing that adds a cookie banner. Bluehost installs some plugins by default; review them.
2. **Elementor:** switch off Google Fonts loading (Elementor › Settings › Advanced) and Font Awesome from a CDN, and host the fonts on the site.
3. **Theme:** no Google Fonts or other external loads in the theme.
4. **Comments, emojis and embeds:** comments off; WordPress's emoji and oEmbed scripts off if they load from elsewhere.
5. **Look at a page as a visitor:** load it with the browser's developer tools open, and confirm every request goes to `storystage.org` and no cookies are set.

The site isn't connected to WPVibe yet; connecting it is a one-click authorisation by the owner.

## Still to decide (owner)

- The contact address for the site (privacy questions, problem reports, schools): **feedback@storystage.org** (decision 0063; live since 28 Nov 2026).
- Connecting `storystage.org` to WPVibe, and setting up the `app.storystage.org` subdomain on Bluehost, when the first pages and builds are ready.
