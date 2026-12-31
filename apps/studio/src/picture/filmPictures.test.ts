import { exampleProduction, type FilmPicture, type LostPicture } from '@storystage/production';
import { describe, expect, it } from 'vitest';
import { FilmPictures, packingPictures } from './filmPictures.ts';
import { lostPicturesMessage } from './lostPictures.ts';

const picture = (id: string): FilmPicture => ({
  id,
  file: `${id}.png`,
  label: 'A picture',
  width: 4,
  height: 3,
  bytes: 1,
  licence: 'own-work',
  credit: 'Picture, made by the film’s maker',
});
const path = (id: string) => `pictures/${id}.png`;

describe('FilmPictures', () => {
  it('keeps a picture that was taken off, so Undo has its bytes after a save', async () => {
    const pictures = new FilmPictures();
    pictures.reset(new Map([[path('pa'), new Uint8Array([1])]]));
    pictures.add(picture('pb'), new Uint8Array([2]));
    let given: ReadonlyMap<string, Uint8Array> | undefined;
    const pack = packingPictures(async (production, files) => {
      given = files.pictures;
      return { production, files, missing: [] };
    }, pictures);
    await pack(exampleProduction(), { audio: new Map(), models: new Map() });
    expect([...given!.keys()]).toEqual([path('pa'), path('pb')]);
    expect(pictures.bytes(picture('pa'))).toEqual(new Uint8Array([1]));
  });

  it('starts each film with only its own pictures', () => {
    const pictures = new FilmPictures();
    pictures.add(picture('pa'), new Uint8Array([1]));
    pictures.reset(undefined);
    expect(pictures.bytes(picture('pa'))).toBeNull();
    expect(pictures.all().size).toBe(0);
  });
});

describe('a film whose pictures can’t be opened', () => {
  const CHANGEABLE = { readOnly: false, canAdd: true };
  const p = exampleProduction();
  const lost = (
    scene: number,
    object: string,
    side: LostPicture['side'] = 'front',
  ): LostPicture => ({
    scene: p.scenes[scene]!.id,
    object,
    side,
    label: 'A picture',
    why: 'is missing',
  });

  it('names the board, and says the picture goes at the next save', () => {
    expect(lostPicturesMessage(p, [lost(1, 'sign')], CHANGEABLE)).toBe(
      'StoryStage can’t show the picture on the front of sign in scene 2, so you’ll see a plain colour there. ' +
        'The picture won’t be in the film after you next save it. To put it back, add it again.',
    );
  });

  it('names a shape without a side', () => {
    expect(lostPicturesMessage(p, [lost(1, 'ball', null)], CHANGEABLE)).toBe(
      'StoryStage can’t show the picture on ball in scene 2, so you’ll see a plain colour there. ' +
        'The picture won’t be in the film after you next save it. To put it back, add it again.',
    );
    const two = [lost(1, 'ball', null), lost(0, 'box', null)];
    expect(lostPicturesMessage(p, two, CHANGEABLE)).toBe(
      'StoryStage can’t show the pictures on box in scene 1 and ball in scene 2, so you’ll see a plain colour there. ' +
        'The pictures won’t be in the film after you next save it. To put them back, add them again.',
    );
  });

  it('never says to add one again where adding pictures is switched off', () => {
    expect(lostPicturesMessage(p, [lost(1, 'sign')], { readOnly: false, canAdd: false })).toMatch(
      /The picture won’t be in the film after you next save it\.$/,
    );
    const two = [lost(1, 'sign'), lost(0, 'box', null)];
    expect(lostPicturesMessage(p, two, { readOnly: false, canAdd: false })).toMatch(
      /The pictures won’t be in the film after you next save it\.$/,
    );
  });

  it('says to add several billboards’ pictures again', () => {
    expect(lostPicturesMessage(p, [lost(1, 'sign'), lost(1, 'sign', 'back')], CHANGEABLE)).toMatch(
      /To put them back, add them again\.$/,
    );
  });

  it('names each board and side, and says nothing of saving a film that can’t be saved', () => {
    const all = [lost(1, 'sign'), lost(1, 'sign', 'back'), lost(0, 'poster')];
    expect(lostPicturesMessage(p, all, { readOnly: true, canAdd: true })).toBe(
      'StoryStage can’t show the pictures on the front of poster in scene 1, the front of sign in scene 2 and the back of sign in scene 2, ' +
        'so you’ll see a plain colour there.',
    );
  });
});
