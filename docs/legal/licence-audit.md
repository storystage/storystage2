# Backstage licence audit

- **Workplan:** WP3.1 (part of WP3a). **Spec:** `docs/spec/17-backstage.md`, section 3.
- **Owner:** S4 drafts; the owner signs off (WP3 done-when) and asks CMU (WP17.1).
- **Status:** for the owner's sign-off, 16 Nov 2026. Drafted 25 Oct 2026 with the owner's answers of that date (section 3); licences were checked on the sources' own pages then (links below). Brought up to date on 16 Nov with the owner's later choices and with what ships (section 4).

Every candidate source for Backstage, with its licence, credit line and verdict. Appendix A lists every model in Alice's gallery. Item-level rows for the other sources are added to `backstage.json` as WP3b picks them: each item records its own licence, credit line and source URL (`packages/backstage/src/manifest.ts`), and the rules in section 2 apply to every one.

Verdicts:

- **Ship:** may go in the shipped catalogue, subject to the conditions given.
- **Ship per item:** only items whose own page shows an allowed licence.
- **Not yet:** may be converted for testing, but not shipped until the condition is met.
- **Don't ship:** not in the shipped catalogue. Learners may still import such files into their class if their teacher allows it (3.11, 3.12).

## 1. Sources

| Source | Licence (as checked) | What we'd take | Credit line in the manifest | Verdict | Conditions |
|---|---|---|---|---|---|
| **Alice's gallery**: 340 Alice models of the 435 in appendix A (the other 95 are Sims 2 art, next row) | Alice 3 EULA, clause 5: the gallery "is contributed by Electronic Arts Inc." and is for personal, non-commercial and academic use only. CMU has not said which models CMU made or on what terms | Animals, storybook characters, props, scenery, a few vehicles; the joint vocabulary (which is not an asset, and is used regardless) | Set when CMU replies, for example "Abyssinian cat from Alice 3, Carnegie Mellon University" | **Not yet** | Ship only the models CMU confirms in writing, recorded in `docs/legal/` and given the manifest licence `permission` (WP17.1). Converting for testing and for spike 1.2 is allowed (workplan WP3, "Depends on"). Bamboo's two Sims 2 variants never ship (next row). **16 Nov:** CMU replied on 27 Oct and is consulting the University's legal counsel (`correspondence.md`). Some Alice 3 characters are converted for internal testing only, in a private model pack kept outside every repository, licence "not sure"; none ships |
| **The Sims 2 art**: the Alice 3 people; **95 whole gallery models** (all the cars and most household furniture, appliances and house plants, and some trees, aircraft and boats); and two Bamboo variants. 862 of the gallery's 1,772 texture variants in all | Alice 3.0 Art Gallery Licence: use only "without modification" and only with programs written with Alice 3.0 | Nothing | — | **Don't ship** | StoryStage 2 meets neither condition. Only EA's written permission would change this (WP17.7, decision 0008). Alice's own jars mark these variants `SIMS2`; the converter never converts them. Kenney, KayKit, Poly Pizza and the museum scans cover vehicles, furniture and plants instead |
| **[MakeHuman](https://static.makehumancommunity.org/oldsite/faq/can_i_sell_models_created_with_makehuman.html)** | Exported models are CC0. Some assets inside MakeHuman (community add-ons) are CC-BY | Diverse rigged everyday people (3.5) | "<Name>, made with MakeHuman (CC0)" | **Ship** | The export pipeline (3.5) uses only assets that are themselves CC0, and records which assets each person uses. A CC-BY asset is left out of the shipped set unless it has its own row here (the wizard's robe and hat). The owner reviews the first set for respectful, varied representation. **16 Nov:** headwear (hijab, turban, patka, kippah) and hearing aids, which no pack has, are made by the pipeline itself: our own work, CC0, under the person's credit. The owner reviewed the religious items (17.8) on 16 Nov: all four ship |
| **[MakeHuman community: Glasses 01](https://static.makehumancommunity.org/assets/assetpacks/glasses01.html)** | CC0, every asset in the pack (`glasses01_cc0.zip`) | Glasses worn by MakeHuman people (3.5) | None needed: the person's own credit, "<Name>, made with MakeHuman (CC0)", stands | **Ship** | Only the plain frames (`GLASSES` in `tools/makehuman-export/src/people.ts`); the costume and tinted ones aren't offered. The pipeline fetches the pack pinned by SHA-256 |
| **MakeHuman community: [Suits 03](https://static.makehumancommunity.org/assets/assetpacks/suits03.html) and [Hats 03](https://static.makehumancommunity.org/assets/assetpacks/hats03.html)** | CC BY 4.0, listed for each piece on the pack's page | MaciekG's wizard robe and wizard hat, for the Sorcerer (`makehuman/Biped/p43`) | "Sorcerer, made with MakeHuman; wizard robe and wizard hat by MaciekG (CC BY 4.0), via MakeHuman Community, changed for StoryStage" | **Ship** | The model is CC BY 4.0, not CC0, because it wears them. The files also carry a line saying AGPL3. It's about the tool that wrote them: MakeHuman's [own notes](https://github.com/makehumancommunity/mpfb-mcp/blob/HEAD/feature-requests/done/046-license-in-the-catalogues/README.md) call it "MakeClothes' boilerplate about the tool, not the asset", and go by the pack's record. The owner downloaded the packs, as the download site's robots.txt turns away automated programs. Only these two pieces are kept, in backstage-assets' `originals/makehuman/`. The rest of each pack isn't used, and hasn't been checked |
| **Storybook cast** (3.6): not commissioned (the owner, 14 Nov 2026: no budget) | Made from KayKit's CC0 parts (`kitbash` recipes, 15 Nov), so CC0; or found per item (the Sketchfab row) | Public-domain characters: Robin Hood, Arthur, Merlin, Beowulf, Fionn, Maid Marian, Branwen, Medusa, the selkie, Anansi, and "The detective" and "The doctor" (Holmes and Watson, renamed after the register check: `storybook-characters.md`, section 5) | "<Character>, made from <model> by Kay Lousberg, KayKit (CC0)" | **Ship** | Designs from public-domain text only, each with its cultural and trade-mark check (17.8, #54) before it ships. Names and credits don't use a live trade mark: the detective's credit is "The detective, made from Mage by Kay Lousberg, KayKit (CC0)". The cast's other characters are found per item: the Gingerbread Man (the Poly Pizza row) and two dragons (the General Sketchfab row). A commission, if one comes later, would be licence `permission`, citing the contract in `docs/legal/` |
| **[Kenney](https://kenney.nl/support)** | CC0. No attribution needed; the Kenney logo is reserved | From 24 Dec 2026 (the owner's choice, for things Alice's worlds have and Backstage doesn't): 11 pieces of furniture and bathroom fittings from the [Furniture Kit](https://www.kenney.nl/assets/furniture-kit) (2.0), 11 vehicles from the [Car Kit](https://www.kenney.nl/assets/car-kit) (3.1), and parts of four models made for StoryStage | "<Model> by Kenney (CC0)" | **Ship per item**, from those two packs. Kenney's characters stay out (owner, 12 Nov 2026): KayKit's cover them | Each pack's own `License.txt` was read on 24 Dec 2026, says CC0 1.0, and is kept with the models in backstage-assets' `originals/kenney/`, with each file's SHA-256. kenney.nl refuses scripted downloads, so the owner downloaded the packs by hand. No vehicle carries a real maker's badge, and the police car is repainted with no force's name. Don't use the Kenney logo. The Blocky and Mini character packs have no skeleton, so they are props or prop-only characters |
| **[KayKit](https://kaylousberg.itch.io/kaykit-adventurers)** (Kay Lousberg) | CC0, free and paid tiers alike. The page asks that unmodified copies not be resold | Rigged, animated characters (free tier: 5 Adventurers) and the free animation pack; the [Forest Nature Pack](https://kaylousberg.itch.io/kaykit-forest)'s free tier: 28 grasses, grey rocks and bare trees (the owner's choice of 21 Nov 2026, from a sheet of all 101; the rest left out); and two chairs and an armchair from [Furniture Bits](https://github.com/KayKit-Game-Assets/KayKit-Furniture-Bits-1.0) (24 Dec 2026) | "<Model> by Kay Lousberg, KayKit (CC0)"; "<Model> by Kay Lousberg, KayKit Forest Nature Pack (CC0)"; "<Model> by Kay Lousberg, KayKit Furniture Bits (CC0)" | **Ship** | Ship only inside StoryStage, never as a separate asset download. Paid tiers only if the owner buys them. The Forest pack has no GitHub copy: its free zip came from itch.io in the owner's Chrome (21 Nov 2026), and the 28 are kept in backstage-assets' `originals/kaykit-forest/` with the pack's `License.txt` and each file's SHA-256 |
| **[Open Source Avatars](https://github.com/toxsam/open-source-avatars)** registry: Polygonal Mind's 100Avatars series and the other CC0 collections | CC0: 100Avatars, Grifters Squaddies, ToxSam, Halloween Rising, Xmas Chibis, NeonGlitch86. CC-BY: VIPE Heroes | Rigged humanoids in VRM (3.7) | "<Avatar> by <maker>, <collection> (CC0)", for example "Robot by Polygonal Mind, 100Avatars (CC0)" | **Ship per item**: any CC0 collection (owner, 25 Oct 2026) | Record each avatar's own licence entry from the registry. Before an avatar ships, check it for respectful representation and age-appropriate content, and that its files carry no NFT, token or wallet link. Leave out VIPE Heroes (CC-BY) and any collection added later until it has been checked here |
| **[Poly Pizza](https://poly.pizza)** | Per model. The catalogue mixes CC0, CC-BY and other CC licences (SA, ND, NC variants) | Low-poly props and scenery; from 21 Nov 2026 (the owner's choice), 74 of Google's own Poly models (by "Poly by Google" and "jeremy", a Poly team account): 38 animals for the gaps in the rigged cast, with no joints until the four-legged autorig, and plants, vegetables, fruit and space props. For the storybook (the owner's picks of 29 Nov 2026): Turnip by Google (CC BY 3.0), for the Enormous Turnip, and Gingerbread by Polygonal Mind (CC0), rigged for StoryStage as the Gingerbread Man. From 24 Dec 2026 (the owner's picks): five more of Google's, a helicopter, a hot-air balloon, a flying saucer, a sailing boat and a cypress (CC BY 3.0); and a food processor by MilkAndBanana, an easel by reyshapes and a barbecue by CreativeTrio (all CC0) | CC0: "<Model> by <author> (CC0), via Poly Pizza". CC-BY: "<Model> by <author>, CC BY <version>, via Poly Pizza" ("by Google" for Poly by Google) | **Ship per item**: CC0, or CC-BY 3.0 or 4.0 | Never CC-BY-SA, ND or NC in the shipped catalogue. ND forbids the simplification every model gets (3.9); SA would bind learners' exports; NC blocks distribution. Items are picked offline. Poly Pizza's file server refuses GitHub's build runners, so backstage-assets keeps the files as fetched (`originals/polypizza/`, `originals/poly-google/`), each with its SHA-256. The API needs an account and isn't used by the app (any in-app search waits for the DPIA, 3.12) |
| **[Poly Haven](https://polyhaven.com/license)** | CC0 for HDRIs, textures and models. Site logos, renders and text are not CC0; the API has separate terms | Skies, environment images, ground textures for Backdrops; 33 scanned models for plants and habitats: plants, pot plants and planters, trees, a stump and a log, rocks, a shell, a rat, and fruit and vegetables (the owner's choice of 21 Nov 2026, from a sheet of the picks as the build ships them); seven scanned Apollo moon rocks for space; a microscope and rubbish bags, inside two models made for StoryStage, and ten more for the home: chairs, armchairs, a grandfather clock, a boombox, a microwave, a cardboard box, a garden gnome and a bin (the owner's choice of 24 Dec 2026) | "<Asset> by <author>, Poly Haven (CC0)" | **Ship** | Download the asset files themselves, never site images. Don't scrape; use the API only under its terms, which ask for a User-Agent naming the client (the tools send a generic one). The models' 1K glTFs are kept in backstage-assets' `originals/polyhaven/`, byte for byte, with each file's SHA-256 |
| **[ambientCG](https://docs.ambientcg.com/license/)** | CC0 | Ground and material textures for Backdrops | "<Asset> from ambientCG.com (CC0)" | **Ship** | None |
| **[Quaternius](https://quaternius.com/license.html)** (optional) | Quaternius Asset License: free for commercial use and needs no credit, but section 3(a) forbids redistributing the assets as an asset pack, stock file or template, or extracting and repackaging them. The version in force when the assets were obtained governs | Animated low-poly characters | "<Model> by Quaternius", with the terms of the permission | **Not yet**: the owner is asking Quaternius for permission (25 Oct 2026) | Backstage is a library learners pick models from and export in AR packs and pathway exports (WP20, WP22), which comes close to what 3(a) forbids. Ship only with Quaternius's written permission covering Backstage and learners' exports, recorded in `docs/legal/` with the licence `permission`. The owner holds the draft request |
| **Museum scans**: [Science Museum Group, Scottish Maritime Museum, University of Dundee](https://sketchfab.com/blogs/community/sketchfab-launches-public-domain-dedication-for-3d-cultural-heritage) on Sketchfab, and the Smithsonian's Open Access | CC0 per item, through Sketchfab's public-domain dedication for cultural organisations (2020) and Smithsonian Open Access. Other items from the same museums can carry other licences | Historical and scientific objects as props and sets (3.7); from 21 Nov 2026 (the owner's choice), 24 more for history from other museums' Sketchfab pages (The Hunt Museum, LWL-Archaeologie, the Cleveland and Minneapolis museums, Musée Saint-Raymond, Leiden's National Museum of Antiquities, the Virtual Museums of Małopolska, Stavanger's Arkeologisk Museum, Roscommon3D and Galway3D) | "<Object>, <museum> (CC0)", or for the history scans "<Title> by <museum> (CC0), via Sketchfab" | **Ship per item** | Only items whose own page shows CC0. Record the item URL and the date. Leave out items that note third-party rights. Usually needs simplifying (3.9). The history scans are kept in backstage-assets' `originals/sketchfab-history/` as prepared copies, reduced to their section's budget (the downloads came to 661 MB), with each download's SHA-256 and the prepared file's |
| **[Blender Studio](https://studio.blender.org/remixing/)** (optional, 3.8) | CC-BY, copyright Blender Foundation. Each asset page gives its version (older films CC BY 3.0, newer CC BY 4.0) | Two or three open-movie characters, if they simplify to the budget | "<Character> from <film> by Blender Studio, CC BY <version>" | **Ship per item**, only if 3.8 passes | Check each asset page for exceptions. The credit line is required and goes into every film that uses the character (WP11.4). **15 Nov:** Autumn (CC BY 4.0) passed and ships; Spring was left out (owner) |
| **[Solar System Scope](https://www.solarsystemscope.com/textures/)** | CC BY 4.0: the textures page says "Distributed under Attribution 4.0 International license", for any purpose, even commercially | The Sun, the Moon and the eight planets, made by the build as globes from its 2K textures (`globe`), Saturn with its ring (the owner's choice of 21 Nov 2026) | "<Planet> from a texture by Solar System Scope, CC BY 4.0", and changed for StoryStage | **Ship** | The pictures are kept in backstage-assets' `originals/solar-system/`, byte for byte, with each file's SHA-256. Only the textures, never the site's own app or images |
| **[NASA 3D Resources](https://science.nasa.gov/3d-resources/)** (NASA's own models) | US government works: "generally [are] not subject to copyright in the United States" ([guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/)); the [README](https://github.com/nasa/NASA-3D-Resources) says "free and without copyright". The insignia, logotype and seal are not public domain | Space vehicles and kit that stand on the ground (the owner's choice of 21 Nov 2026: no satellites, stations or telescopes): 16 models, from the Saturn V, the Apollo lunar module and the Shuttle to five spacesuits, a helmet, the Mars rover, helicopter and lander, Robonaut 2 and the Vehicle Assembly Building | "<Model> by NASA (public domain)", or "by NASA/<modeller>" where the page names one | **Ship per item** (owner, 18 Nov 2026), as `public-domain` with [its record](public-domain/nasa.md) | Credit NASA; never suggest NASA endorses StoryStage; paint out or leave out any model with a NASA insignia; only models whose page names NASA as the source. The build paints the meatball (and JPL's logo) out of six models' textures (`cover`), shown to the owner before and after; the Astronaut is left out, as its page credits DigitalSpace Corporation. Fetched from NASA's GitHub repository pinned to a commit, and decoded from Draco |
| **[Styloo: Animals Asset Pack](https://styloo.itch.io/animals)** | CC0 1.0: the page's asset licence is "Creative Commons Zero v1.0 Universal", and the author confirms it in the comments. Sold at a $3 minimum; the owner bought it on 18 Nov 2026 | Seven rigged animals: dog, cat, cow, giraffe, chicken, butterfly, ladybird | "<Animal> by styloo, Animals Asset Pack (CC0)" | **Ship** (owner, 18 Nov 2026) | The originals are kept, public and credited, in backstage-assets' `originals/styloo/` (the owner's choice), with the pack's page and each file's SHA-256 |
| **[Seed-san](https://github.com/vrm-c/vrm-specification/tree/master/samples/Seed-san)** (VRM Consortium's VRM 1.0 sample, by VirtualCast, Inc.) | [VRM Public License 1.0](https://vrm.dev/licenses/1.0/). Its own settings, read from the file on 19 Nov 2026: redistribution allowed, modification and redistribution allowed, commercial use by corporations, avatar use by everyone, credit required | A humanoid with all five expressions (happy, angry, sad, relaxed, surprised), for the stage's `show expression` (S3's ask) | "Seed-san by VirtualCast, Inc. (VRM Public License 1.0)" | **Ship** (owner, 19 Nov 2026) | Shipped as its VRM file; the build changes nothing in it while its pictures fit the budget (they do), and if it ever shrinks them the credit says ", changed for StoryStage", as the licence asks. Never suggest VirtualCast endorses StoryStage. 45,058 triangles, over the cast budget of 20,000: the owner sees it in the review before it ships |
| **[Vuena: Free Low-Poly Animals](https://github.com/Vuena/free-low-poly-animals-cc0)** (by Popyca) | CC0 1.0: the repository's `LICENSE` and the dedication that came in the itch.io zip | Three rigged toy-style animals: cat, fox, owl | "<Animal> by Popyca (Vuena), Free Low-Poly Animals (CC0)" | **Ship** (owner, 18 Nov 2026, after a close look) | Fetched from the repository, pinned to a3944e5. Its maker says he built them with his own Blender scripts, written with an AI assistant, and that the meshes aren't generated. His paid 70-animal pack forbids redistribution, so only these three free ones qualify |
| **[Gobkit: free animal packs](https://gobkit.com/freebies)** (Gobkit / Alsomind Tech Co., Ltd.) | CC0 1.0: each pack's own `LICENSE.txt` | 30 chunky low-poly animals from three packs, with their own idle and walk (or fly) clips. The 8 flyers have joints (wings and body, and knees for the 6 that walk; backstage-assets#48); the other 22 are prop only | "<Animal> by Gobkit, <pack> (CC0)" | **Ship** (owner, 20 Nov 2026, after a close look) | The originals are kept in backstage-assets' `originals/gobkit/` with each file's SHA-256. Gobkit sells AI generation; its files carry its marketing in their glTF `extras`, Vol. 5's calling the models hand-authored while promoting AI tools. The build strips every model's `extras` (`stripExtras`), so none of it ships. Never suggest Gobkit endorses StoryStage |
| **Mixamo** | Adobe's terms forbid redistributing the raw files, and need an Adobe account | Nothing | — | **Don't ship** | Learners may import their own Mixamo files (3.11). The skeleton mapper reads Mixamo names (spec 17, section 2a) |
| **General Sketchfab** | Varies per model, including non-commercial | Nothing in the shipped catalogue, except the storybook characters the owner chose per item (14 Nov 2026) | "<Model> by <author>, CC BY <version>, via Sketchfab; rigged and reduced for StoryStage, changed for StoryStage" | **Don't ship**, except **per item** as chosen by the owner | Only CC0 or CC BY 3.0 or 4.0, on the item's own page. Four ship: Little Red Riding Hood (leafar112) and her Grandmother (Imagine), both CC BY 4.0 and rigged by us; and, the owner's picks of 29 Nov 2026, two dragons, European Dragon by Regina Cachoa and Dragon Idle by kand8998, both CC BY 4.0. Red Riding Hood's page asks that she not be used for AI, so she is never fed to generative AI services. **24 rigged animals** ship too (the owner's choices of 18 and 19 Nov 2026, from two reviewed builds), all CC BY 4.0 on their own pages, from 21 files: kept, public and credited, in backstage-assets' `originals/sketchfab-animals/` with each page, maker and SHA-256 (the horse with its brown coat put in as its texture). The sheep's credit also names the model it animates. The fantasy butterfly (no cut-out for its wings) and the spider were left out. **24 more history models** ship too, CC BY 4.0: reconstructions and a few museum scans the museums licensed CC BY (the Fitzwilliam's shabti, the Allard Pierson's amphora) (the owner's choice of 21 Nov 2026, from a sheet of the shortlist and then of the build): Stonehenge, roundhouses, Roman and Egyptian temples, the pyramids and the Sphinx, an obelisk, longships, a longhouse, coffins, helmets and a rune stone (no swords or shields, the owner's choice of 21 Nov 2026), all CC BY 4.0 on their own pages, credited "<title> by <maker>, CC BY 4.0, via Sketchfab, changed for StoryStage", kept with the history scans in `originals/sketchfab-history/`. Otherwise, as for Mixamo: learner imports only, with the licence recorded (3.12) |

## 1b. Sound sources (the sound shelf)

The sound shelf (spec 17, section 2b; decision 0076) ships music and sound effects the same way models ship: each sound has a licence, a credit line and its own page, and is checked item by item. A shelf sound may be CC0, CC BY 4.0 or 3.0, or public domain with its record (`SHELF_SOUND_LICENCES`). Nothing goes on the shelf before the owner has listened to it and picked it, and there are no weapon or war sounds (owner, 21 Nov 2026).

| Source | Licence (as checked) | What we'd take | Credit line in the manifest | Verdict | Conditions |
|---|---|---|---|---|---|
| **[Kenney](https://kenney.nl/support)** audio packs: Digital Audio, Impact Sounds, Interface Sounds, Music Jingles, RPG Audio, Sci-fi Sounds, UI Audio, Voiceover Pack | CC0: each pack's own `License.txt`, read 22 Nov 2026 | 140 effects, jingles and counting voices (the owner's choice of 29 Nov 2026, from S4's proposal of 645) | "<Sound> by Kenney (CC0)" | **Ship per item** | kenney.nl refuses scripted downloads, so the owner downloaded the packs by hand (22 Nov 2026). The picked files are kept in backstage-assets' `originals/kenney-audio/` with each pack's `License.txt` and each file's SHA-256. No knife, war or fighting sounds, and no lasers, zaps, explosions or punches. Don't use the Kenney logo |
| **[Freesound](https://freesound.org/help/faq/#licenses)** | Per sound: CC0, CC BY, CC BY-NC or Sampling+, shown on each sound's own page | CC0 only: 24 animal, weather and everyday sounds (downloaded 22 Nov 2026), and the ones the owner keeps of 134 more for the Backstage's animals and props (29 Nov 2026), and five magic effects (23 Dec 2026) | "<Title> by <uploader> (CC0), via Freesound" | **Ship per item**: CC0 only | Each sound's own page read for its licence, and read again just before download, in the owner's Chrome, signed in by the owner. robots.txt closes search and the API to robots, so sounds are found through web search and their own pages. The originals are kept in backstage-assets' `originals/freesound/` (WAV and AIFF as lossless FLAC), each with its page, uploader and the SHA-256 of the file as downloaded. Freesound's terms forbid commercial use of the site without its agreement: StoryStage is non-commercial, so this is revisited if that changes |
| **[Kevin MacLeod](https://incompetech.com/music/royalty-free/faq.html)** (incompetech.com) | CC BY 4.0 for every piece, as the site's FAQ and each piece's page say | 14 pieces (the owner's choice of 29 Nov 2026) | "<Title> Kevin MacLeod (incompetech.com) Licensed under Creative Commons: By Attribution 4.0", the line he asks for, and changed for StoryStage | **Ship per item** | Whole pieces, never cut. Fetched from incompetech.com (robots.txt allows it) pinned by SHA-256. The build re-encodes them at 160 kbps, so the credit says they're changed |
| **[Musopen](https://musopen.org)** recordings (the 2012 Kickstarter project, via the Internet Archive's Musopen DVD) | Public domain: "This work has been released into the public domain by its author, Musopen. This applies worldwide.", on each recording's Wikimedia Commons page | 16 movements by 12 composers (the owner's choices of 22 and 29 Nov 2026) | "<Piece> by <composer>, recording by Musopen, public domain" | **Ship per item**, as `public-domain` with [its record](public-domain/musopen.md) | A piece ships only if its own Commons page shows the same recording as public domain (owner, 22 Nov 2026): all 16 were confirmed on 29 Nov 2026. Musopen asks that its recordings not be sold directly: StoryStage never sells them |
| **[Wikimedia Commons](https://commons.wikimedia.org/wiki/Category:Audio_files_of_traditional_music)** recordings of traditional music | Per file: public domain (a record published before 1926 of traditional music, or a US government recording), or CC BY 4.0 (the Korea Copyright Commission's folk recordings) | 11 recordings from Egypt, Argentina, Malaysia, Korea, Hawaii, Ireland, Cuba and Trinidad (the owner's choice of 29 Nov 2026) | Public domain: "<Title> by <performer> (<year>), public domain, via Wikimedia Commons". CC BY: "<Title>, Korea Copyright Commission, CC BY 4.0, via Wikimedia Commons", and changed for StoryStage | **Ship per item**: public domain with [its record](public-domain/recordings.md), or CC BY 4.0 | Never ShareAlike. Nothing sacred or ceremonial. Each file's page read for its licence and date. A record dated "between 1920 and 1930" waits for a confirmed date before 1926, or the owner's decision: the owner dated *Libertad* about 1925 (29 Nov 2026). Fetched from `upload.wikimedia.org` pinned by SHA-256 |
| **[IMSLP](https://imslp.org/wiki/IMSLP:Licensing_Information)** recordings of music by women composers | Per recording: CC0 (Chris Breemer's piano recordings; Lucas-coelho's synthesized ones) or CC BY 3.0 (Takashi Sato's *Automne*) | 7 recordings of Fanny Hensel, Mel Bonis, Lili Boulanger and Cécile Chaminade (the owner's choice of 29 Nov 2026) | CC0: "<Piece> by <composer>, played by <performer> (CC0), via IMSLP". CC BY: "<Piece> by <composer>, played by <performer>, CC BY 3.0, via IMSLP", and changed for StoryStage | **Ship per item**: CC0 or CC BY 3.0 or 4.0 | Never ShareAlike or non-commercial. robots.txt closes IMSLP's file links to robots, so the owner downloads each by hand; the files are kept in backstage-assets' `originals/imslp/` with each recording's page and SHA-256 |
| **[Free Music Archive](https://freemusicarchive.org)** | Per track, on its own page: much is NC or ND | 2 tracks by Tadz, CC0 (the owner's choice of 29 Nov 2026) | "<Title> by <artist> (CC0), via Free Music Archive" | **Ship per item**: CC0 or CC BY only | Downloads need an account, so the owner downloads each by hand; the files are kept in backstage-assets' `originals/fma/` with each track's page and SHA-256. Listen to every track with words first |
| **Pixabay Music, Global Jukebox, Smithsonian Folkways, UCSB cylinders, British Library Sounds, Jamendo, ccMixter** | Pixabay forbids passing tracks on as a library; the rest are non-commercial, paid or ShareAlike | Nothing | — | **Don't ship** | Looked at on 29 Nov 2026 (`sound-shelf/music-sources.md` in the owner's folder) |

## 2. Rules for every shipped item

These apply to every row WP3b adds to `backstage.json`. They extend what `validateManifest` checks today (a licence, a credit and a source for every item; no "not sure" in a shipped item).

1. **Allowed licences for shipped items:** `CC0-1.0`, `CC-BY-3.0`, `CC-BY-4.0`, `permission` with its record in `docs/legal/`, `public-domain` with its record in `docs/legal/public-domain/` (manifest 2.2.0; the owner's choice of 18 Nov 2026, for NASA's own models), or `VRM-PL-1.0` for a VRM file whose own licence settings allow it (manifest 2.3.0; the owner's choice of 19 Nov 2026, for Seed-san). Never `CC-BY-SA-4.0`, `CC-BY-NC-4.0`, `not-sure`, or anything not on the list. (`own-work` is for learners' imports.) A follow-up contract change in WP3c makes `validateManifest` refuse SA and NC in shipped items too.
2. **A credit line for every item, CC0 included,** in the forms in section 1, so the About screen and film credits (WP11.4) name every maker. The build adds ", changed for StoryStage" to a CC BY glTF model's credit, because it changes every one it ships (owner, 8 Nov 2026; spec 17, section 3a).
3. **A source URL for every item,** pointing at the item's own page, not the source's home page, with the date it was retrieved.
4. **One record per item,** never per pack. A pack's licence is checked against each item's own licence file or page as it is added.
5. **Nothing from a "Don't ship" or "Not yet" row,** until the condition in section 1 is met and this audit is updated.

## 3. The owner's part

Answered on 25 Oct 2026:

- **Open Source Avatars:** ship any CC0 collection in the registry, not only the 100Avatars series, with each avatar checked first (section 1).
- **Quaternius:** ask for written permission. Until it comes, Quaternius stays out. The owner holds the draft request (drafts of outgoing emails aren't kept in this repository).
- **CMU:** S4 drafted the request; the owner sent it on 25 Oct 2026 (`docs/legal/correspondence.md`). It attached `cmu-models.csv` (the 340 Alice models it asks about) and `cmu-sims2-models-left-out.csv` (the 95 Sims 2 models), generated from the same data as appendix A. It also asked whether CMU objects to StoryStage 2's Alice-style tile editor, and to calling it "Alice-style".
- **Sign-off:** the owner reviews this audit in its pull request; merging it records the sign-off (WP3 done-when).

Since then:

- **12 Nov:** Kenney left out (section 1).
- **14 Nov:** the storybook cast without a commission, from KayKit's parts and two Sketchfab finds (section 1).
- **15 Nov:** Blender Studio's Autumn ships; Spring doesn't.
- **16 Nov:** headwear and hearing aids made in the MakeHuman pipeline. The owner's cultural reviews (17.8): Anansi stays, and the hijab, patka, turban and kippah ship.
- **21 Nov:** plants and habitats: 33 Poly Haven models and 28 of KayKit's Forest Nature Pack ship (section 1).
- **21 Nov:** history: 48 Sketchfab models, 24 CC0 museum scans and 24 CC BY models, the owner having left out three swords and a shield, downloaded in the owner's Chrome (section 1).
- **21 Nov:** space: the Sun, the Moon and the planets from Solar System Scope's textures (CC BY 4.0), 16 of NASA's own models with their insignia painted out, and seven Poly Haven moon rocks ship (section 1).
- **22 Nov:** all of Alice's own models (340, in 910 variants; none of The Sims 2's art) may be used for testing, **subject to CMU's permission before any distribution**. They are converted privately and opened as model packs with licence "not sure", each saying so. They stay out of both public repositories, releases, the websites and the shipped Backstage until CMU agrees in writing.
- **29 Nov:** the storybook's last gaps filled by the owner's picks: a turnip (Poly by Google, CC BY 3.0) and the Gingerbread Man (Polygonal Mind, CC0) via Poly Pizza, and two dragons from Sketchfab (CC BY 4.0). Holmes and Watson renamed "The detective" and "The doctor" after the UK IPO register check (`storybook-characters.md`, section 5).
- **23 Dec:** cliffs, a cave, crystals, islands and icebergs, chosen and downloaded by the owner: 29 models from 13 files, by Avramania (CC0), RBG_illustrations and Maritime Opossum (CC BY 4.0) on Sketchfab, and by Google, Danni Bittman and SimplePolygon (CC BY 3.0) via Poly Pizza. Each file's page, maker and licence are in backstage-assets' `originals/`. The cave entrance's page says it began as an AI-generated shape its maker then worked on; its cliffs may have too. The owner was told before downloading. Its licence is CC0 either way. Eight more props and set pieces are made by StoryStage's own build (CC0).
- **23 Dec:** the Sorcerer's robe and hat, by MaciekG (CC BY 4.0), and five magic effects from Freesound (CC0): the owner chose and downloaded them.
- **24 Dec:** 63 models for things Alice's worlds have and Backstage doesn't, each chosen by the owner from a contact sheet, so that an imported world's Sims 2 models can be swapped for our own (0095). Nothing of The Sims 2's is in them, and none was made from its pictures. 22 are Kenney's (CC0), whose row was "Not used" until now; eight came through Poly Pizza; eight are from Sketchfab or made from a model there (CC BY 4.0), by calebcram, Lewis_007, Adventure Dude, Logan S., ridevel, LordSamueliSolo, turtlemode, Leonardo Camilo Ribeiro and Mandrake; and the rest are S4's own (CC0), made in Blender. Each file's page, maker and licence are in backstage-assets' `originals/`. The TV remote found on Sketchfab was non-commercial, so S4 made one instead.
- **24 Dec:** 14 more for the same purpose, all CC0 and chosen the same way: two chairs and an armchair by KayKit, ten Poly Haven models, and a pirate, who is Ravi, one of our own MakeHuman people, dressed by S4 and carrying no weapon. The build paints a real cassette brand and a maker's badge out of the boombox, and an emblem out of the laboratory bench's microscope. Three toddlers, Ada, Otis and Finn, are made with MakeHuman like everyone else (CC0).

Still to do:

- **CMU:** the letter was sent on 25 Oct; CMU replied on 27 Oct and is consulting legal counsel. Add its answer to `docs/legal/`, then update the verdict on Alice's gallery (WP17.1).
- **Quaternius:** the letter is drafted, not yet sent (`correspondence.md`). Quaternius stays out until it answers.

## 4. What ships

What the shipped Backstage holds, source by source. Signing off this audit signs off these too: every item has an allowed licence, a credit line, its own page and the date it was retrieved (section 2), which the generator checks.

<!-- shipped -->

Generated from `backstage.json` at storystage/backstage-assets 0b705d6 (the commit `backstage.lock.json` pins) by `tools/backstage-sources/src/audit-cli.ts`, which also checks every item against section 2. Each item's own licence, credit line, page and date are in `backstage.json`.

| Source | Licence | Models | For example |
|---|---|---|---|
| Backdrops' grounds, from ambientCG and Poly Haven textures | CC0-1.0 | 31 | Bricks 105 from ambientCG.com (CC0) |
| Blender Studio | CC-BY-4.0 | 1 | Autumn (CC) Blender Foundation \| studio.blender.org; reduced, changed for StoryStage |
| Gobkit's free animal packs | CC0-1.0 | 30 | Bat by Gobkit, Free Animal Pack (CC0) |
| KayKit | CC0-1.0 | 10 | Barbarian by Kay Lousberg, KayKit (CC0) |
| KayKit Forest Nature Pack | CC0-1.0 | 28 | Tree Bare 1 A by Kay Lousberg, KayKit Forest Nature Pack (CC0) |
| Made by StoryStage's own build | CC0-1.0 | 12 | Firelight made for StoryStage (CC0) |
| MakeHuman people | CC-BY-4.0 | 1 | Sorcerer, made with MakeHuman; wizard robe and wizard hat by MaciekG (CC BY 4.0), via MakeHuman Community, changed for StoryStage |
| MakeHuman people | CC0-1.0 | 42 | Alfie, made with MakeHuman (CC0) |
| NASA's own models (public domain) | public-domain | 16 | Gemini spacesuit by NASA/Michael D. Carbajal (public domain) |
| Open Source Avatars | CC0-1.0 | 95 | Agnes by Polygonal Mind, 100Avatars (CC0) |
| Poly by Google's models, via Poly Pizza | CC-BY-3.0 | 81 | Astronaut by Google, CC BY 3.0, via Poly Pizza, changed for StoryStage |
| Poly Haven models | CC0-1.0 | 40 | Anthurium Botany 01 by Rob Tuytel and Rico Cilliers, Poly Haven (CC0) |
| Poly Pizza | CC-BY-3.0 | 66 | Apple by jeremy, CC BY 3.0, via Poly Pizza, changed for StoryStage |
| Poly Pizza | CC0-1.0 | 19 | Gingerbread by Polygonal Mind (CC0), via Poly Pizza; rigged for StoryStage |
| Scottish Maritime Museum (on Sketchfab) | CC0-1.0 | 8 | Locomotive Headlamp, Scottish Maritime Museum (CC0) |
| Sketchfab history models: museum scans and reconstructions | CC-BY-4.0 | 26 | Amphora - Egyptian duty roster by Allard Pierson, CC BY 4.0, via Sketchfab, changed for StoryStage |
| Sketchfab history models: museum scans and reconstructions | CC0-1.0 | 24 | Acheulean Hand Axe (518a2) by RLA Archaeology (CC0), via Sketchfab |
| Sketchfab, per item | CC-BY-4.0 | 38 | Old Village Granny by Imagine, CC BY 4.0, via Sketchfab; rigged and reduced, changed for StoryStage |
| Sketchfab, per item | CC0-1.0 | 6 | Cave - Low Poly Medieval by Avramania (CC0), via Sketchfab |
| Smithsonian Open Access | CC0-1.0 | 7 | Abraham Lincoln's Patent Model, Smithsonian National Museum of American History (CC0) |
| Storybook cast, KayKit models and characters made from their parts | CC0-1.0 | 12 | Anansi, made from Barbarian by Kay Lousberg, KayKit (CC0) |
| Styloo, Animals Asset Pack | CC0-1.0 | 7 | Butterfly by styloo, Animals Asset Pack (CC0) |
| The Sun, the Moon and the planets, from Solar System Scope's textures | CC-BY-4.0 | 10 | Earth from a texture by Solar System Scope, CC BY 4.0, changed for StoryStage |
| VRM Consortium (Seed-san) | VRM-PL-1.0 | 1 | Seed-san by VirtualCast, Inc. (VRM Public License 1.0), changed for StoryStage |
| Vuena, Free Low-Poly Animals | CC0-1.0 | 3 | Owl by Popyca (Vuena), Free Low-Poly Animals (CC0) |
| **All** | | **614** | |

<!-- /shipped -->

## Appendix A: Alice's gallery

All 435 models in Alice 3.9's installed gallery: **340 Alice models**, which wait for CMU, and **95 drawn wholly from The Sims 2's art**, which never ship. Generated in two steps:

1. `java/ConvertAliceModels.java --list` (in `tools/convert-alice-models`) reads every model's texture variants from Alice's own jars and marks those Alice tags `SIMS2`.
2. `node tools/convert-alice-models/src/list-gallery-cli.ts <storystage1> --jars <its report> --write docs/legal/licence-audit.md` writes this table, naming the models from StoryStage 1's `GalleryNames.properties`.

An earlier draft read the variants only from StoryStage 1's source. That source has 340 of the models, so the draft missed that the other 95 are Sims 2 art.

**Who made the 340.** Alice's own files name a maker for each model but one. CMU's reply on which models it made can be checked against this list (read on 24 Dec 2026 from the models Alice 3.9.1 exports):

| Maker, as Alice names them | Models |
|---|---|
| Laura Paoletti | 164 |
| Matt Kline | 68 |
| Pei Hong Tan | 48 |
| Matt Gillmeister | 15 |
| Gregory Mirles | 11 |
| Ethan Gagorik | 10 |
| Greg Mirles | 10 |
| John DeRiggi | 5 |
| Sahana Vijai | 4 |
| Mathew Kline | 2 |
| Megan Johns | 1 |
| Yi-Yi | 1 |
| Nobody named (`Quadruped/Tiger`) | 1 |

Some may be one person under two spellings (Greg and Gregory Mirles, Matt and Mathew Kline). `ALICE_MAKERS` (`packages/backstage/src/alice-gallery.ts`) holds the names for the Alice Player import (decision 0095).

- **Key** is provisional (`<class folder>/<name>`). The manifest id adds the gallery's theme folder (`Quadruped/Cat/AbyssinianCat`) when the converter reads the gallery tree (3.2).
- **Home section** follows the rules in workplan WP3: Alice's props are split between Props and Set item by item, with the owner reviewing borderline items (3.10).

<!-- alice-gallery -->

| # | Key | Name in Alice | Class | Home section | Variants | Ship? |
|---|---|---|---|---|---|---|
| 1 | `Aircraft/Biplane` | Biplane | Transport | props | 5 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 2 | `Aircraft/HangGlider` | HangGlider | Transport | props | 1 (1 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 3 | `Aircraft/Helicopter` | Helicopter | Transport | props | 2 (2 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 4 | `Aircraft/HotAirBalloon` | HotAirBalloon | Transport | props | 1 (1 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 5 | `Aircraft/SpaceShip` | SpaceShip | Transport | props | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 6 | `Aircraft/UFO` | UFO | Transport | props | 1 (1 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 7 | `Automobile/Ambulance` | Ambulance | Transport | props | 1 (1 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 8 | `Automobile/BoxTruck` | BoxTruck | Transport | props | 3 (3 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 9 | `Automobile/Bus` | Bus | Transport | props | 2 (2 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 10 | `Automobile/FireEngine` | FireEngine | Transport | props | 1 (1 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 11 | `Automobile/Hatchback` | Hatchback | Transport | props | 2 (2 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 12 | `Automobile/Humvee` | Humvee | Transport | props | 1 (1 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 13 | `Automobile/Limousine` | Limousine | Transport | props | 1 (1 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 14 | `Automobile/PickupTruck` | PickupTruck | Transport | props | 2 (2 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 15 | `Automobile/PoliceCar` | PoliceCar | Transport | props | 1 (1 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 16 | `Automobile/Sedan` | Sedan | Transport | props | 1 (1 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 17 | `Automobile/SportsCar` | SportsCar | Transport | props | 3 (3 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 18 | `Automobile/Taxi` | Taxi | Transport | props | 1 (1 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 19 | `Automobile/Towncar` | Towncar | Transport | props | 1 (1 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 20 | `Automobile/Van` | Van | Transport | props | 2 (2 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 21 | `Biped/Alice` | Alice | Biped | cast | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 22 | `Biped/Alien` | Alien | Biped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 23 | `Biped/Bat` | Bat | Biped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 24 | `Biped/BigBadWolf` | BigBadWolf | Biped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 25 | `Biped/BlackCat` | BlackCat | Biped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 26 | `Biped/Bunny` | Bunny | Biped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 27 | `Biped/CheshireCat` | CheshireCat | Biped | cast | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 28 | `Biped/Curupira` | Curupira | Biped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 29 | `Biped/Freya` | Freya | Biped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 30 | `Biped/Ghost` | Ghost | Biped | cast | 3 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 31 | `Biped/GoldenMonkey` | GoldenMonkey | Biped | cast | 4 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 32 | `Biped/Hare` | Hare | Biped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 33 | `Biped/IceSkater` | IceSkater | Biped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 34 | `Biped/Loki` | Loki | Biped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 35 | `Biped/MadHatter` | MadHatter | Biped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 36 | `Biped/Mandril` | Mandril | Biped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 37 | `Biped/Mapinguari` | Mapinguari | Biped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 38 | `Biped/MarchHare` | MarchHare | Biped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 39 | `Biped/MonkeyKing` | MonkeyKing | Biped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 40 | `Biped/Odin` | Odin | Biped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 41 | `Biped/Ogre` | Ogre | Biped | cast | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 42 | `Biped/Panda` | Panda | Biped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 43 | `Biped/Pig` | Pig | Biped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 44 | `Biped/Pixie` | Pixie | Biped | cast | 3 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 45 | `Biped/PlayingCard` | PlayingCard | Biped | cast | 11 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 46 | `Biped/PumpkinHead` | PumpkinHead | Biped | cast | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 47 | `Biped/QueenOfHearts` | QueenOfHearts | Biped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 48 | `Biped/Rakshasa` | Rakshasa | Biped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 49 | `Biped/Skadi` | Skadi | Biped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 50 | `Biped/Skeleton` | Skeleton | Biped | cast | 3 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 51 | `Biped/SnowMan` | SnowMan | Biped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 52 | `Biped/SnowWoman` | SnowWoman | Biped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 53 | `Biped/StuffedTiger` | StuffedTiger | Biped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 54 | `Biped/Thor` | Thor | Biped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 55 | `Biped/Tortoise` | Tortoise | Biped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 56 | `Biped/Troll` | Troll | Biped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 57 | `Biped/Utahraptor` | Utahraptor | Biped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 58 | `Biped/Valkyrie` | Valkyrie | Biped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 59 | `Biped/WhiteRabbit` | WhiteRabbit | Biped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 60 | `Biped/Witch` | Witch | Biped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 61 | `Biped/Yeti` | Yeti | Biped | cast | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 62 | `Biped/YetiBaby` | YetiBaby | Biped | cast | 3 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 63 | `Fish/Arapaima` | Arapaima | Swimmer | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 64 | `Fish/BlueTang` | BlueTang | Swimmer | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 65 | `Fish/Carp` | Carp | Swimmer | cast | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 66 | `Fish/ClownFish` | ClownFish | Swimmer | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 67 | `Fish/PajamaFish` | PajamaFish | Swimmer | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 68 | `Fish/Piranha` | Piranha | Swimmer | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 69 | `Fish/Shark` | Shark | Swimmer | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 70 | `Flyer/Bluebird` | Bluebird | Flyer | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 71 | `Flyer/Chicken` | Chicken | Flyer | cast | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 72 | `Flyer/Eagle` | Eagle | Flyer | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 73 | `Flyer/Falcon` | Falcon | Flyer | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 74 | `Flyer/Flamingo` | Flamingo | Flyer | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 75 | `Flyer/Ostrich` | Ostrich | Flyer | cast | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 76 | `Flyer/OstrichBaby` | OstrichBaby | Flyer | cast | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 77 | `Flyer/Owl` | Owl | Flyer | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 78 | `Flyer/Peacock` | Peacock | Flyer | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 79 | `Flyer/Penguin` | Penguin | Flyer | cast | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 80 | `Flyer/Phoenix` | Phoenix | Flyer | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 81 | `Flyer/Raven` | Raven | Flyer | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 82 | `Flyer/Seagull` | Seagull | Flyer | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 83 | `Flyer/Toucan` | Toucan | Flyer | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 84 | `MarineMammal/Dolphin` | Dolphin | Swimmer | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 85 | `MarineMammal/Manatee` | Manatee | Swimmer | cast | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 86 | `MarineMammal/Orca` | Orca | Swimmer | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 87 | `MarineMammal/Walrus` | Walrus | Swimmer | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 88 | `MarineMammal/WalrusBaby` | WalrusBaby | Swimmer | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 89 | `Prop/AcaciaTree` | AcaciaTree | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 90 | `Prop/AdelaideBust` | AdelaideBust | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 91 | `Prop/AlienHelmet` | AlienHelmet | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 92 | `Prop/AncientTempleArch` | AncientTempleArch | Prop | props or set | 4 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 93 | `Prop/AncientTempleBlock` | AncientTempleBlock | Prop | props or set | 16 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 94 | `Prop/AncientTempleIvy` | AncientTempleIvy | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 95 | `Prop/AncientTemplePiece` | AncientTemplePiece | Prop | props or set | 28 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 96 | `Prop/AncientTemplePillar` | AncientTemplePillar | Prop | props or set | 4 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 97 | `Prop/AncientTempleTile` | AncientTempleTile | Prop | props or set | 4 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 98 | `Prop/AncientTempleTreeStump` | AncientTempleTreeStump | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 99 | `Prop/AncientTempleWall` | AncientTempleWall | Prop | props or set | 4 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 100 | `Prop/AncientTempleWell` | AncientTempleWell | Prop | props or set | 4 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 101 | `Prop/Arm` | Arm | Prop | props or set | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 102 | `Prop/Armoire` | Armoire | Prop | props or set | 23 (23 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 103 | `Prop/Arrow` | Arrow | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 104 | `Prop/Arrows` | Arrows | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 105 | `Prop/Bamboo` | Bamboo | Prop | props or set | 10 (2 Sims 2) | Never ship the Sims 2 variants (THICKET_DARK_GREEN, THICKET_LIGHT_GREEN; WP17.7). Others: Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 106 | `Prop/Banana` | Banana | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 107 | `Prop/BananaTree` | BananaTree | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 108 | `Prop/BaobabTree` | BaobabTree | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 109 | `Prop/BathSink` | BathSink | Prop | props or set | 4 (4 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 110 | `Prop/Bathtub` | Bathtub | Prop | props or set | 19 (19 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 111 | `Prop/BayLaurelTree` | BayLaurelTree | Prop | props or set | 2 (2 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 112 | `Prop/BedDouble` | BedDouble | Prop | props or set | 61 (61 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 113 | `Prop/BedSingle` | BedSingle | Prop | props or set | 33 (33 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 114 | `Prop/Bell` | Bell | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 115 | `Prop/BiotechStation` | BiotechStation | Prop | props or set | 1 (1 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 116 | `Prop/BirchTree` | BirchTree | Prop | props or set | 2 (2 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 117 | `Prop/BonePile` | BonePile | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 118 | `Prop/BonsaiTree` | BonsaiTree | Prop | props or set | 2 (2 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 119 | `Prop/Bookcase` | Bookcase | Prop | props or set | 18 (18 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 120 | `Prop/Boulder` | Boulder | Prop | props or set | 15 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 121 | `Prop/Bow` | Bow | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 122 | `Prop/BowlingPin` | BowlingPin | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 123 | `Prop/Box` | Box | Prop | props or set | 1 (1 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 124 | `Prop/Bridge` | Bridge | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 125 | `Prop/Bush` | Bush | Prop | props or set | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 126 | `Prop/Cake` | Cake | Prop | props or set | 2 (2 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 127 | `Prop/CandyFactory` | CandyFactory | Prop | props or set | 3 (3 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 128 | `Prop/CanyonSpires` | CanyonSpires | Prop | props or set | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 129 | `Prop/CastleGate` | CastleGate | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 130 | `Prop/CastleTowerBase` | CastleTowerBase | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 131 | `Prop/CastleTowerMiddle` | CastleTowerMiddle | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 132 | `Prop/CastleTowerTop` | CastleTowerTop | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 133 | `Prop/CastleWall` | CastleWall | Prop | props or set | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 134 | `Prop/Cattails` | Cattails | Prop | props or set | 3 (3 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 135 | `Prop/Cauldron` | Cauldron | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 136 | `Prop/CauldronLid` | CauldronLid | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 137 | `Prop/Cave` | Cave | Prop | props or set | 9 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 138 | `Prop/CedarPole` | CedarPole | Prop | props or set | 3 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 139 | `Prop/CedarTree` | CedarTree | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 140 | `Prop/CedarTreeLog` | CedarTreeLog | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 141 | `Prop/CedarTreeStump` | CedarTreeStump | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 142 | `Prop/CenturyPlant` | CenturyPlant | Prop | props or set | 1 (1 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 143 | `Prop/Chair` | Chair | Prop | props or set | 73 (73 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 144 | `Prop/CircusBleachers` | CircusBleachers | Prop | props or set | 4 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 145 | `Prop/CircusGround` | CircusGround | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 146 | `Prop/CircusPost` | CircusPost | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 147 | `Prop/CircusPoster` | CircusPoster | Prop | props or set | 4 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 148 | `Prop/CircusRing` | CircusRing | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 149 | `Prop/CircusTent` | CircusTent | Prop | props or set | 15 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 150 | `Prop/CircusTrampoline` | CircusTrampoline | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 151 | `Prop/CircusTrapeze` | CircusTrapeze | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 152 | `Prop/CircusWagon` | CircusWagon | Prop | props or set | 3 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 153 | `Prop/CliffWall` | CliffWall | Prop | props or set | 4 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 154 | `Prop/ClothingRack` | ClothingRack | Prop | props or set | 14 (14 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 155 | `Prop/Cloud` | Cloud | Prop | props or set | 5 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 156 | `Prop/Coal` | Coal | Prop | props or set | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 157 | `Prop/CoatRack` | CoatRack | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 158 | `Prop/Coconut` | Coconut | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 159 | `Prop/CoconutPalm` | CoconutPalm | Prop | props or set | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 160 | `Prop/CoffeeMaker` | CoffeeMaker | Prop | props or set | 1 (1 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 161 | `Prop/CoffeeTable` | CoffeeTable | Prop | props or set | 61 (61 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 162 | `Prop/CoinPile` | CoinPile | Prop | props or set | 3 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 163 | `Prop/CoinStack` | CoinStack | Prop | props or set | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 164 | `Prop/ColaBottle` | ColaBottle | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 165 | `Prop/Computer` | Computer | Prop | props or set | 3 (3 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 166 | `Prop/ConiferTree` | ConiferTree | Prop | props or set | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 167 | `Prop/CoralShelf` | CoralShelf | Prop | props or set | 6 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 168 | `Prop/Crib` | Crib | Prop | props or set | 6 (6 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 169 | `Prop/CypressTree` | CypressTree | Prop | props or set | 1 (1 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 170 | `Prop/DaffodilVase` | DaffodilVase | Prop | props or set | 1 (1 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 171 | `Prop/Desk` | Desk | Prop | props or set | 15 (15 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 172 | `Prop/Diamond` | Diamond | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 173 | `Prop/DiningTable` | DiningTable | Prop | props or set | 26 (26 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 174 | `Prop/Dishwasher` | Dishwasher | Prop | props or set | 4 (4 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 175 | `Prop/Docks` | Docks | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 176 | `Prop/Dollhouse` | Dollhouse | Prop | props or set | 1 (1 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 177 | `Prop/Dresser` | Dresser | Prop | props or set | 17 (17 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 178 | `Prop/Easel` | Easel | Prop | props or set | 1 (1 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 179 | `Prop/ElephantStable` | ElephantStable | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 180 | `Prop/Emerald` | Emerald | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 181 | `Prop/EndTable` | EndTable | Prop | props or set | 64 (64 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 182 | `Prop/EspressoMachine` | EspressoMachine | Prop | props or set | 1 (1 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 183 | `Prop/EstherBust` | EstherBust | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 184 | `Prop/Femur` | Femur | Prop | props or set | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 185 | `Prop/Fern` | Fern | Prop | props or set | 2 (2 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 186 | `Prop/Ficus` | Ficus | Prop | props or set | 2 (2 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 187 | `Prop/FigTree` | FigTree | Prop | props or set | 1 (1 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 188 | `Prop/Fireplace` | Fireplace | Prop | props or set | 14 (14 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 189 | `Prop/FirTreeMountain` | FirTreeMountain | Prop | props or set | 8 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 190 | `Prop/FirTreeTrunk` | FirTreeTrunk | Prop | props or set | 8 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 191 | `Prop/FishingBasket` | FishingBasket | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 192 | `Prop/FishingBasketLid` | FishingBasketLid | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 193 | `Prop/FishingBoatCanopy` | FishingBoatCanopy | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 194 | `Prop/FishingLantern` | FishingLantern | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 195 | `Prop/FishingLanternPole` | FishingLanternPole | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 196 | `Prop/FishingNet` | FishingNet | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 197 | `Prop/FishingPole` | FishingPole | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 198 | `Prop/Flames` | Flames | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 199 | `Prop/FlatRocks` | FlatRocks | Prop | props or set | 3 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 200 | `Prop/FoodProcessor` | FoodProcessor | Prop | props or set | 2 (2 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 201 | `Prop/Foot` | Foot | Prop | props or set | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 202 | `Prop/GardenGnome` | GardenGnome | Prop | props or set | 4 (4 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 203 | `Prop/GideonBust` | GideonBust | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 204 | `Prop/Gong` | Gong | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 205 | `Prop/GongMallet` | GongMallet | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 206 | `Prop/GopherHole` | GopherHole | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 207 | `Prop/GrandfatherClock` | GrandfatherClock | Prop | props or set | 1 (1 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 208 | `Prop/Grill` | Grill | Prop | props or set | 10 (10 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 209 | `Prop/Hand` | Hand | Prop | props or set | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 210 | `Prop/HatOfSkeleton` | HatOfSkeleton | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 211 | `Prop/HauntedHouse` | HauntedHouse | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 212 | `Prop/HeadOfPumpkin` | HeadOfPumpkin | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 213 | `Prop/Hedge` | Hedge | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 214 | `Prop/HibiscusTree` | HibiscusTree | Prop | props or set | 3 (3 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 215 | `Prop/Hogan` | Hogan | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 216 | `Prop/HookAndBobber` | HookAndBobber | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 217 | `Prop/HotTub` | HotTub | Prop | props or set | 4 (4 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 218 | `Prop/Iceberg` | Iceberg | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 219 | `Prop/IceBlock` | IceBlock | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 220 | `Prop/IceBlockHalf` | IceBlockHalf | Prop | props or set | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 221 | `Prop/IceFloe` | IceFloe | Prop | props or set | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 222 | `Prop/IceMountain` | IceMountain | Prop | props or set | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 223 | `Prop/IceRamp` | IceRamp | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 224 | `Prop/IceSkate` | IceSkate | Prop | props or set | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 225 | `Prop/Island` | Island | Prop | props or set | 3 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 226 | `Prop/JadeHouseplant` | JadeHouseplant | Prop | props or set | 1 (1 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 227 | `Prop/JapaneseCypress` | JapaneseCypress | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 228 | `Prop/JapaneseMapleTree` | JapaneseMapleTree | Prop | props or set | 2 (2 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 229 | `Prop/JoshuaTree` | JoshuaTree | Prop | props or set | 1 (1 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 230 | `Prop/JungleHill` | JungleHill | Prop | props or set | 4 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 231 | `Prop/JungleLog` | JungleLog | Prop | props or set | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 232 | `Prop/JunglePlant` | JunglePlant | Prop | props or set | 4 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 233 | `Prop/JungleTree` | JungleTree | Prop | props or set | 4 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 234 | `Prop/KitchenCounter` | KitchenCounter | Prop | props or set | 34 (34 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 235 | `Prop/KitchenCounterCorner` | KitchenCounterCorner | Prop | props or set | 34 (34 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 236 | `Prop/Kite` | Kite | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 237 | `Prop/KiteSpool` | KiteSpool | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 238 | `Prop/Lamp` | Lamp | Prop | props or set | 56 (56 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 239 | `Prop/LeatherBook` | LeatherBook | Prop | props or set | 38 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 240 | `Prop/Leg` | Leg | Prop | props or set | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 241 | `Prop/Lightning` | Lightning | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 242 | `Prop/LilyPads` | LilyPads | Prop | props or set | 15 (15 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 243 | `Prop/Logs` | Logs | Prop | props or set | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 244 | `Prop/LogWall` | LogWall | Prop | props or set | 3 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 245 | `Prop/Loveseat` | Loveseat | Prop | props or set | 44 (44 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 246 | `Prop/MagicSpoon` | MagicSpoon | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 247 | `Prop/MagicStaff` | MagicStaff | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 248 | `Prop/MagicStone` | MagicStone | Prop | props or set | 3 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 249 | `Prop/MagicWand` | MagicWand | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 250 | `Prop/Mango` | Mango | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 251 | `Prop/MangoTree` | MangoTree | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 252 | `Prop/MarsOutpostBunker` | MarsOutpostBunker | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 253 | `Prop/MarsOutpostCompound` | MarsOutpostCompound | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 254 | `Prop/MarsOutpostComputer` | MarsOutpostComputer | Prop | props or set | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 255 | `Prop/MarsOutpostFloor` | MarsOutpostFloor | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 256 | `Prop/MarsOutpostSatellite` | MarsOutpostSatellite | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 257 | `Prop/MarsOutpostStage` | MarsOutpostStage | Prop | props or set | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 258 | `Prop/MarsOutpostStairs` | MarsOutpostStairs | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 259 | `Prop/MarsOutpostWall` | MarsOutpostWall | Prop | props or set | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 260 | `Prop/Mausoleum` | Mausoleum | Prop | props or set | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 261 | `Prop/MausoleumPieces` | MausoleumPieces | Prop | props or set | 3 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 262 | `Prop/Microwave` | Microwave | Prop | props or set | 1 (1 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 263 | `Prop/Mjolnir` | Mjolnir | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 264 | `Prop/MoonFace` | MoonFace | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 265 | `Prop/Mushroom` | Mushroom | Prop | props or set | 4 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 266 | `Prop/NavajoBlanket` | NavajoBlanket | Prop | props or set | 4 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 267 | `Prop/NicholasBust` | NicholasBust | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 268 | `Prop/NordicHouse` | NordicHouse | Prop | props or set | 3 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 269 | `Prop/NordicOutpost` | NordicOutpost | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 270 | `Prop/Oar` | Oar | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 271 | `Prop/OldShipWheel` | OldShipWheel | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 272 | `Prop/Orchid` | Orchid | Prop | props or set | 1 (1 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 273 | `Prop/OvenMitts` | OvenMitts | Prop | props or set | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 274 | `Prop/PaintBrush` | PaintBrush | Prop | props or set | 1 (1 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 275 | `Prop/PaintingCanvas` | PaintingCanvas | Prop | props or set | 12 (12 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 276 | `Prop/PaintPalette` | PaintPalette | Prop | props or set | 1 (1 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 277 | `Prop/PalmTree` | PalmTree | Prop | props or set | 1 (1 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 278 | `Prop/PaperLantern` | PaperLantern | Prop | props or set | 4 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 279 | `Prop/PeabodyGarage` | PeabodyGarage | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 280 | `Prop/PeridexionTree` | PeridexionTree | Prop | props or set | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 281 | `Prop/Philodendron` | Philodendron | Prop | props or set | 1 (1 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 282 | `Prop/Pillow` | Pillow | Prop | props or set | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 283 | `Prop/PillowSitting` | PillowSitting | Prop | props or set | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 284 | `Prop/PinballMachine` | PinballMachine | Prop | props or set | 2 (2 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 285 | `Prop/PineTree` | PineTree | Prop | props or set | 1 (1 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 286 | `Prop/PlankHouse` | PlankHouse | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 287 | `Prop/Plateau` | Plateau | Prop | props or set | 6 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 288 | `Prop/PocketWatch` | PocketWatch | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 289 | `Prop/Pond` | Pond | Prop | props or set | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 290 | `Prop/Potion` | Potion | Prop | props or set | 16 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 291 | `Prop/PrayerFlags` | PrayerFlags | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 292 | `Prop/PricklyPearCactus` | PricklyPearCactus | Prop | props or set | 5 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 293 | `Prop/Pumpkin` | Pumpkin | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 294 | `Prop/Quilt` | Quilt | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 295 | `Prop/Quiver` | Quiver | Prop | props or set | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 296 | `Prop/RailroadTrack` | RailroadTrack | Prop | props or set | 5 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 297 | `Prop/RattlerCottage` | RattlerCottage | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 298 | `Prop/RedRover` | RedRover | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 299 | `Prop/Refrigerator` | Refrigerator | Prop | props or set | 14 (14 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 300 | `Prop/RibCage` | RibCage | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 301 | `Prop/RingmasterCoat` | RingmasterCoat | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 302 | `Prop/RiverPiece` | RiverPiece | Prop | props or set | 24 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 303 | `Prop/RiverRock` | RiverRock | Prop | props or set | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 304 | `Prop/RockyOutcrop` | RockyOutcrop | Prop | props or set | 3 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 305 | `Prop/Rose` | Rose | Prop | props or set | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 306 | `Prop/RoyalHotel` | RoyalHotel | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 307 | `Prop/Ruby` | Ruby | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 308 | `Prop/SaguaroCactus` | SaguaroCactus | Prop | props or set | 1 (1 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 309 | `Prop/Sandcastle` | Sandcastle | Prop | props or set | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 310 | `Prop/Saucer` | Saucer | Prop | props or set | 6 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 311 | `Prop/SavanaGrass` | SavanaGrass | Prop | props or set | 10 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 312 | `Prop/ScubaHelmet` | ScubaHelmet | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 313 | `Prop/Seashell` | Seashell | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 314 | `Prop/SeaSponge` | SeaSponge | Prop | props or set | 4 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 315 | `Prop/Seaweed` | Seaweed | Prop | props or set | 3 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 316 | `Prop/Shovel` | Shovel | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 317 | `Prop/Shower` | Shower | Prop | props or set | 1 (1 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 318 | `Prop/ShowerBath` | ShowerBath | Prop | props or set | 7 (7 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 319 | `Prop/Shrine` | Shrine | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 320 | `Prop/ShrineLantern` | ShrineLantern | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 321 | `Prop/Ski` | Ski | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 322 | `Prop/Skull` | Skull | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 323 | `Prop/Sled` | Sled | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 324 | `Prop/SnailHouse` | SnailHouse | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 325 | `Prop/Snowboard` | Snowboard | Prop | props or set | 4 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 326 | `Prop/SoccerBall` | SoccerBall | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 327 | `Prop/SoccerGoal` | SoccerGoal | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 328 | `Prop/Sofa` | Sofa | Prop | props or set | 48 (48 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 329 | `Prop/SpaceStation` | SpaceStation | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 330 | `Prop/Spear` | Spear | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 331 | `Prop/SpellBook` | SpellBook | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 332 | `Prop/SpiralShell` | SpiralShell | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 333 | `Prop/Staff` | Staff | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 334 | `Prop/StaircaseDown` | StaircaseDown | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 335 | `Prop/StaircaseUp` | StaircaseUp | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 336 | `Prop/Starfish` | Starfish | Prop | props or set | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 337 | `Prop/Stereo` | Stereo | Prop | props or set | 4 (4 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 338 | `Prop/StoneBridge` | StoneBridge | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 339 | `Prop/Stove` | Stove | Prop | props or set | 8 (8 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 340 | `Prop/Suitcase` | Suitcase | Prop | props or set | 1 (1 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 341 | `Prop/SunFace` | SunFace | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 342 | `Prop/SunflowerHouseplant` | SunflowerHouseplant | Prop | props or set | 1 (1 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 343 | `Prop/Teacup` | Teacup | Prop | props or set | 6 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 344 | `Prop/Teapot` | Teapot | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 345 | `Prop/TeaTable` | TeaTable | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 346 | `Prop/TeaTray` | TeaTray | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 347 | `Prop/Television` | Television | Prop | props or set | 3 (3 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 348 | `Prop/TelevisionRemote` | TelevisionRemote | Prop | props or set | 1 (1 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 349 | `Prop/Tent` | Tent | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 350 | `Prop/TermiteMound` | TermiteMound | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 351 | `Prop/Terrain` | Terrain | Prop | props or set | 120 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 352 | `Prop/ThistlePatch` | ThistlePatch | Prop | props or set | 1 (1 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 353 | `Prop/Toilet` | Toilet | Prop | props or set | 10 (10 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 354 | `Prop/Track` | Track | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 355 | `Prop/TrackFinish` | TrackFinish | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 356 | `Prop/TrackHurdle` | TrackHurdle | Prop | props or set | 3 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 357 | `Prop/TrainStation` | TrainStation | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 358 | `Prop/Trashcan` | Trashcan | Prop | props or set | 1 (1 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 359 | `Prop/TrashPile` | TrashPile | Prop | props or set | 11 (11 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 360 | `Prop/TreasureChest` | TreasureChest | Prop | props or set | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 361 | `Prop/Treehouse` | Treehouse | Prop | props or set | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 362 | `Prop/TreeTrunk` | TreeTrunk | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 363 | `Prop/Trestle` | Trestle | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 364 | `Prop/TrestleTriangle` | TrestleTriangle | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 365 | `Prop/Tumbleweed` | Tumbleweed | Prop | props or set | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 366 | `Prop/Tunnel` | Tunnel | Prop | props or set | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 367 | `Prop/UpperArm` | UpperArm | Prop | props or set | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 368 | `Prop/Volleyball` | Volleyball | Prop | props or set | 1 (1 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 369 | `Prop/WackAMole` | WackAMole | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 370 | `Prop/WackAMoleHammer` | WackAMoleHammer | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 371 | `Prop/WagonBed` | WagonBed | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 372 | `Prop/WagonDesk` | WagonDesk | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 373 | `Prop/WateringHole` | WateringHole | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 374 | `Prop/WaterTank` | WaterTank | Prop | props or set | 8 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 375 | `Prop/WaterTankPillar` | WaterTankPillar | Prop | props or set | 4 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 376 | `Prop/WaterTankShrine` | WaterTankShrine | Prop | props or set | 4 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 377 | `Prop/WaterTankTower` | WaterTankTower | Prop | props or set | 4 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 378 | `Prop/WaterTankWall` | WaterTankWall | Prop | props or set | 8 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 379 | `Prop/WaterTankWell` | WaterTankWell | Prop | props or set | 8 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 380 | `Prop/WaterTower` | WaterTower | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 381 | `Prop/WillowTree` | WillowTree | Prop | props or set | 3 (3 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 382 | `Prop/WonderlandBush` | WonderlandBush | Prop | props or set | 4 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 383 | `Prop/WonderlandTree` | WonderlandTree | Prop | props or set | 3 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 384 | `Prop/WychElm` | WychElm | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 385 | `Prop/ZumaRock` | ZumaRock | Prop | props or set | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 386 | `Quadruped/AbyssinianCat` | AbyssinianCat | Quadruped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 387 | `Quadruped/AlienRobot` | AlienRobot | Quadruped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 388 | `Quadruped/Bear` | Bear | Quadruped | cast | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 389 | `Quadruped/BearCub` | BearCub | Quadruped | cast | 3 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 390 | `Quadruped/BillyGoat` | BillyGoat | Quadruped | cast | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 391 | `Quadruped/Bison` | Bison | Quadruped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 392 | `Quadruped/Caiman` | Caiman | Quadruped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 393 | `Quadruped/Camel` | Camel | Quadruped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 394 | `Quadruped/Cow` | Cow | Quadruped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 395 | `Quadruped/Coyote` | Coyote | Quadruped | cast | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 396 | `Quadruped/Dalmatian` | Dalmatian | Quadruped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 397 | `Quadruped/DesertTortoise` | DesertTortoise | Quadruped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 398 | `Quadruped/Dragon` | Dragon | Quadruped | cast | 10 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 399 | `Quadruped/DragonBaby` | DragonBaby | Quadruped | cast | 10 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 400 | `Quadruped/Elephant` | Elephant | Quadruped | cast | 4 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 401 | `Quadruped/Elk` | Elk | Quadruped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 402 | `Quadruped/Fox` | Fox | Quadruped | cast | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 403 | `Quadruped/Gopher` | Gopher | Quadruped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 404 | `Quadruped/Hippo` | Hippo | Quadruped | cast | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 405 | `Quadruped/HornedLizard` | HornedLizard | Quadruped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 406 | `Quadruped/Horse` | Horse | Quadruped | cast | 4 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 407 | `Quadruped/Hyena` | Hyena | Quadruped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 408 | `Quadruped/Jaguar` | Jaguar | Quadruped | cast | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 409 | `Quadruped/Lioness` | Lioness | Quadruped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 410 | `Quadruped/ManxCat` | ManxCat | Quadruped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 411 | `Quadruped/Moose` | Moose | Quadruped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 412 | `Quadruped/Peccary` | Peccary | Quadruped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 413 | `Quadruped/Poodle` | Poodle | Quadruped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 414 | `Quadruped/Rhino` | Rhino | Quadruped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 415 | `Quadruped/RiverOtter` | RiverOtter | Quadruped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 416 | `Quadruped/ScottyDog` | ScottyDog | Quadruped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 417 | `Quadruped/ShortHairCat` | ShortHairCat | Quadruped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 418 | `Quadruped/Skunk` | Skunk | Quadruped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 419 | `Quadruped/Squirrel` | Squirrel | Quadruped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 420 | `Quadruped/StuffedZombieKitten` | StuffedZombieKitten | Quadruped | cast | 15 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 421 | `Quadruped/Tiger` | Tiger | Quadruped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 422 | `Quadruped/Wolf` | Wolf | Quadruped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 423 | `Quadruped/Yak` | Yak | Quadruped | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 424 | `Quadruped/Yali` | Yali | Quadruped | cast | 2 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 425 | `Slitherer/HermitSnail` | HermitSnail | Slitherer | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 426 | `Slitherer/LongNeckSnail` | LongNeckSnail | Slitherer | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 427 | `Slitherer/Nagi` | Nagi | Slitherer | cast | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 428 | `Train/TrainCar` | TrainCar | Transport | props | 4 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 429 | `Train/TrainCarFlat` | TrainCarFlat | Transport | props | 4 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 430 | `Train/TrainEngine` | TrainEngine | Transport | props | 4 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 431 | `Watercraft/FishingBoat` | FishingBoat | Transport | props | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 432 | `Watercraft/PirateShip` | PirateShip | Transport | props | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 433 | `Watercraft/Sailboat` | Sailboat | Transport | props | 1 (1 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |
| 434 | `Watercraft/Submarine` | Submarine | Transport | props | 1 | Not yet: convert for testing only; ship only if CMU confirms (WP17.1) |
| 435 | `Watercraft/WoodenBoat` | WoodenBoat | Transport | props | 1 (1 Sims 2) | Never ship: drawn from The Sims 2's art (WP17.7) |

<!-- /alice-gallery -->
