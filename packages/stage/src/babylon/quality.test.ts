import { SCENE_BUDGET } from '@storystage/backstage';
import { describe, expect, it } from 'vitest';
import { SETUP } from '../testing/conformance.ts';
import { headlessEngine } from './headless.ts';
import { QUALITY, inSafarisEngine, onIPadOrIPhone, pickRenderer } from './quality.ts';
import { BabylonStage } from './stage.ts';

describe('the renderer', () => {
  it('is WebGPU where the device has it, unless WebGL2 is asked for', () => {
    expect(pickRenderer('auto', true)).toBe('webgpu');
    expect(pickRenderer('auto', false)).toBe('webgl2');
    expect(pickRenderer('webgl2', true)).toBe('webgl2');
    expect(pickRenderer('webgpu', false)).toBe('webgl2');
  });

  it("is WebGL2 in Safari's engine, unless WebGPU is asked for by name", () => {
    expect(pickRenderer('auto', true, true)).toBe('webgl2');
    expect(pickRenderer('webgpu', true, true)).toBe('webgpu');
    expect(pickRenderer('webgl2', true, true)).toBe('webgl2');
  });

  const webkit = 'AppleWebKit/605.1.15 (KHTML, like Gecko)';
  const chrome = 'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36';
  const mac = 'Macintosh; Intel Mac OS X 10_15_7';
  const apple = 'Apple Computer, Inc.';
  const google = 'Google Inc.';
  it.each([
    ['Safari on a Mac', apple, `(${mac}) ${webkit} Version/27.3.1 Safari/605.1.15`, true],
    ["the Mac app's page", apple, `(${mac}) ${webkit}`, true],
    ['an iPad', apple, `(${mac}) ${webkit} Version/27.3.1 Safari/605.1.15`, true],
    ['an iPhone', apple, `(iPhone; CPU iPhone OS 18_7 like Mac OS X) ${webkit}`, true],
    ['Chrome on a Mac', google, `(${mac}) ${chrome}`, false],
    ['Edge on Windows', google, `(Windows NT 10.0; Win64; x64) ${chrome} Edg/159.0.0.0`, false],
    ['a Chromebook', google, `(X11; CrOS x86_64 14541.0.0) ${chrome}`, false],
  ])("tells Safari's engine by its maker, not its name: %s", (_, vendor, name, safari) => {
    const browser = { vendor, userAgent: `Mozilla/5.0 ${name}` };
    expect(inSafarisEngine(browser)).toBe(safari);
    expect(pickRenderer('auto', true, inSafarisEngine(browser))).toBe(safari ? 'webgl2' : 'webgpu');
  });

  it('knows an iPad or iPhone from a Mac, and from other touch screens', () => {
    const safari = 'AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.3.1 Safari/605.1.15';
    const mac = `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${safari}`;
    expect(onIPadOrIPhone({ userAgent: mac, maxTouchPoints: 5 })).toBe(true);
    expect(onIPadOrIPhone({ userAgent: mac, maxTouchPoints: 0 })).toBe(false);
    const mobile = `Mozilla/5.0 (iPad; CPU OS 18_7 like Mac OS X) ${safari}`;
    expect(onIPadOrIPhone({ userAgent: mobile, maxTouchPoints: 5 })).toBe(true);
    const phone = `Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) ${safari}`;
    expect(onIPadOrIPhone({ userAgent: phone, maxTouchPoints: 5 })).toBe(true);
    for (const other of ['X11; CrOS x86_64 14541.0.0', 'Windows NT 10.0; Win64; x64'])
      expect(onIPadOrIPhone({ userAgent: `Mozilla/5.0 (${other})`, maxTouchPoints: 10 })).toBe(
        false,
      );
  });
});

describe('quality', () => {
  it('draws smaller and rougher at low, for the reference devices', () => {
    expect(QUALITY.low.scale).toBeGreaterThan(1);
    expect(QUALITY.low.antialias).toBe(false);
    expect(QUALITY.standard).toEqual({ scale: 1, antialias: true });
  });

  it('is what the stage says it was made with', () => {
    const stage = new BabylonStage(headlessEngine(), { quality: 'low', renderer: 'webgl2' });
    expect(stage.quality).toBe('low');
    expect(stage.renderer).toBe('webgl2');
    expect(new BabylonStage(headlessEngine()).quality).toBe('standard');
  });
});

describe('measuring a scene', () => {
  it('counts the triangles drawn, against the scene budget', async () => {
    const stage = new BabylonStage(headlessEngine());
    await stage.load(SETUP);
    const before = stage.measure();
    expect(before.budget).toBe(SCENE_BUDGET.triangles);
    expect(before.triangles).toBeGreaterThan(0);
    expect(before.fits).toBe(true);
    // A stand-in's body and nose are two boxes of 12 triangles each.
    const more = {
      ...SETUP,
      objects: [...SETUP.objects, { ...SETUP.objects[0]!, id: 'cub' as never }],
    };
    await stage.load(more);
    expect(stage.measure().triangles - before.triangles).toBe(24);
  });

  it('needs a scene to measure', () => {
    expect(() => new BabylonStage(headlessEngine()).measure()).toThrow(/no scene/);
  });
});
