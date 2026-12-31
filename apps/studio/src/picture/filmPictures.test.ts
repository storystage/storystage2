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
    expect(lostPicturesMessage(p, [lost(1, 'sign')], false)).toBe(
      'StoryStage can’t show the picture on the front of sign in scene 2, so you’ll see a plain colour there. ' +
        'The picture won’t be in the film after you next save it. To put it back, add it again.',
    );
  });

  it('names a shape without a side, and never says to add its picture again', () => {
    expect(lostPicturesMessage(p, [lost(1, 'ball', null)], false)).toBe(
      'StoryStage can’t show the picture on ball in scene 2, so you’ll see a plain colour there. ' +
        'The picture won’t be in the film after you next save it.',
    );
    const two = [lost(1, 'ball', null), lost(0, 'box', null)];
    expect(lostPicturesMessage(p, two, false)).toBe(
      'StoryStage can’t show the pictures on box in scene 1 and ball in scene 2, so you’ll see a plain colour there. ' +
        'The pictures won’t be in the film after you next save it.',
    );
  });

  it('says that only the billboards’ can be added again, when shapes have lost theirs too', () => {
    const both = [lost(1, 'ball', null), lost(1, 'sign')];
    expect(lostPicturesMessage(p, both, false)).toBe(
      'StoryStage can’t show the pictures on ball in scene 2 and the front of sign in scene 2, so you’ll see a plain colour there. ' +
        'The pictures won’t be in the film after you next save it. You can add the ones on billboards again.',
    );
  });

  it('says to add several billboards’ pictures again', () => {
    expect(lostPicturesMessage(p, [lost(1, 'sign'), lost(1, 'sign', 'back')], false)).toMatch(
      /To put them back, add them again\.$/,
    );
  });

  it('names each board and side, and says nothing of saving a film that can’t be saved', () => {
    const all = [lost(1, 'sign'), lost(1, 'sign', 'back'), lost(0, 'poster')];
    expect(lostPicturesMessage(p, all, true)).toBe(
      'StoryStage can’t show the pictures on the front of poster in scene 1, the front of sign in scene 2 and the back of sign in scene 2, ' +
        'so you’ll see a plain colour there.',
    );
  });
});
