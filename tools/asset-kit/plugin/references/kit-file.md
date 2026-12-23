# The pack's list

After a contact sheet, `pick` writes this file from what was ticked (`choose-assets`).

`pack` reads one JSON file. Write it beside the assets, in UTF-8. Paths are from the file's own folder. Leave out what isn't needed.

```json
{
  "topic": "The windy hill",
  "script": "The Lost Kite.docx",
  "models": [
    {
      "file": "photo of the dragon.jpg",
      "as": "cutout",
      "name": "Class dragon",
      "description": "a crayon drawing of a green dragon with a red fin",
      "themes": ["fantasy", "animals"],
      "licence": "own-work",
      "height": 1.2
    },
    {
      "file": "lighthouse.zip",
      "name": "Lighthouse",
      "kind": "set",
      "licence": "CC BY 4.0",
      "maker": "The maker's name, as on the page",
      "page": "https://the-item's-own-page",
      "height": 12,
      "turn": 180
    }
  ],
  "sounds": [
    {
      "file": "gulls.mp3",
      "name": "Gulls",
      "licence": "CC0",
      "page": "https://the-item's-own-page"
    }
  ]
}
```

- **file**: one model file, a folder or a zip of one model, or a PNG or JPEG picture, which becomes a flat model. For a model in several loose files, use `"files": ["a.gltf", "a.bin", "a.png"]`.
- **as**, **cut**, **crop**, **width**: for pictures only, as in the `prepare-pictures` skill. A picture's kind can be left out.
- **kind**: `person`, `fourLegs`, `flyer`, `swimmer`, `slitherer`, `prop`, `vehicle`, `set`.
- **licence**: `CC0`, `CC BY 4.0`, `CC BY 3.0`, `CC BY-SA`, `CC BY-NC`, `own-work`, `not-sure`. The CC ones need `page`; every CC BY one needs `maker`.
- A sound in OGG, FLAC or AIFF is converted whole if this computer has ffmpeg.
- **shared**: `true`, beside the topic, if the film will leave the school. Nothing is packed that would have to stay.
- **title**: what its maker calls it, if the teacher calls it something else. The credit uses it. `pick` fills it in.
- **height** (metres), **turn** and **tilt** (degrees) are optional.
- **script** may be .docx, .txt or .fountain.

`own-work` means the class or the teacher made it themselves, all of it. It isn't for something found.

The pack goes in a new folder, "<topic> for StoryStage", beside the list, unless `--out` names another:

- `<topic> models.storystage-models`, for **Open models…**
- `Sounds/`, with each file named as it's called in the film
- the script, as `.fountain`
- `What to do in StoryStage.html`, to follow or print

Beside it goes "<topic> (pictures to check)", for you to look at. It isn't part of the pack.
