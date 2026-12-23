---
name: find-assets
description: Finds openly licensed 3D models, pictures, music and sound effects that a school may use in StoryStage, and checks each licence. Use when someone asks to "find a free model of a...", "find copyright-free music", "where can I get a sound effect", "is this licence OK for StoryStage", "can we use this Sketchfab model", or "find Creative Commons" models, sounds or pictures for a StoryStage film.
---

# Find assets a school may use

## Before looking

1. Search Backstage: `node "${CLAUDE_PLUGIN_ROOT}/tools/storystage-assets.mjs" backstage "<plain words>"`. Offer what it has first.
2. Read `${CLAUDE_PLUGIN_ROOT}/references/rules.md` and `${CLAUDE_PLUGIN_ROOT}/references/sources.md`. The second says what each site's licence is, who may have an account, and how to filter.

## Looking

- Search the web for the thing, the site and the licence together: "low poly lighthouse CC0 glb", "site:sketchfab.com lighthouse CC BY". Prefer sources that are CC0 throughout.
- For a set of things that will be seen together, look for one maker or one pack. Models by five makers in five styles look like a jumble; one simple style looks designed.
- Prefer simple ("low poly") models. StoryStage reduces people and sets to 20,000 triangles and props to 8,000, and very detailed scans lose their detail or are refused.
- For people and animals that should walk, look for "rigged". See `prepare-models` for which skeletons walk. A person without one can be given one (`add-skeletons`), but it takes longer and may not work.
- Aim for two or three choices for each need. **What Backstage has counts.** If it covers a need with two or more, show those first, and look online only if the teacher wants more.
- For each one found online, note a link, who made it, its licence, and why it fits. If the film may leave school, look for CC0 and CC BY only, and offer a "Not sure" or NC one only when there's nothing else. The teacher then chooses from a contact sheet, not from the links: see `choose-assets`.

## Checking a licence

Open the item's **own page** and read the licence there. A search result, a list or Openverse's label is not enough. If the page can't be read, say so and ask the teacher to open it and tell you what it says. Never fill a gap with a likely answer.

| The page says                                                                                                 | Choose in StoryStage                                                | Needs                      |
| ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | -------------------------- |
| CC0, "public domain (CC0)"                                                                                    | CC0                                                                 | its page                   |
| CC BY 4.0 or 3.0                                                                                              | CC BY, with that version                                            | its page, the maker's name |
| CC BY-SA 4.0                                                                                                  | CC BY-SA                                                            | its page, the maker's name |
| CC BY-NC (4.0)                                                                                                | CC BY-NC: **film stays in school**                                  | its page, the maker's name |
| "Public domain", with no CC0                                                                                  | Not sure: **film stays in school**. StoryStage has no choice for it |                            |
| CC BY 2.0 or 2.5, or a site's own licence (Pixabay)                                                           | Not sure: **film stays in school**                                  |                            |
| ND (no derivatives), "editorial", "personal use", NoAI, Quaternius's QAL, all rights reserved, nothing at all | **Don't use it**                                                    |                            |

Write down for each: name, page address, maker, licence with its version, and today's date. The pack needs them. If a page names no maker, leave the maker out: only CC BY licences need one. A CC BY item with no maker can't be used.

## Downloading

Give the teacher a list of links, with exactly which button and format to choose: **glTF or GLB** for models, **MP3 or WAV** for sounds, **PNG or JPEG** for pictures. They download in their own browser, with their own account where one is needed, into their **Downloads** folder. Wait until they say they're done. Then show them the options side by side, with the `choose-assets` skill.

Don't download in bulk, get round a sign-in, a CAPTCHA or a block, or keep asking a site that has refused. If a site refuses, it's the teacher's turn or another source's.

Pupils shouldn't be sent to these sites. Several bar under-13s or under-18s, and most hold unfiltered material.
