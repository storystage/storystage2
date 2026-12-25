import { Document, WebIO } from '@gltf-transform/core';
import { describe, expect, it } from 'vitest';
import { turnGlb } from './turn.ts';

describe('turnGlb', () => {
  it('turns what faces -X, as the converted posters do, to face the front', async () => {
    const doc = new Document();
    doc.createBuffer();
    // Something in front of the picture: 1 m to -X, 2 m up.
    const node = doc.createNode('ahead').setTranslation([-1, 2, 0]);
    doc.createScene().addChild(node);
    const out = await new WebIO().readBinary(await turnGlb(await new WebIO().writeBinary(doc), 90));
    const [scene] = out.getRoot().listScenes();
    expect(scene!.listChildren().map((n) => n.getName())).toEqual(['storystage-turn']);
    const at = out
      .getRoot()
      .listNodes()
      .find((n) => n.getName() === 'ahead')!
      .getWorldTranslation();
    expect(at.map((v) => Math.round(v * 1000) / 1000 + 0)).toEqual([0, 2, 1]);
  });
});
