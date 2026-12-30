/** A Babylon.js engine with no graphics, for unit tests. Real pixels are tested in `e2e/`. */
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import type { InternalTexture } from '@babylonjs/core/Materials/Textures/internalTexture.js';
import { Logger } from '@babylonjs/core/Misc/logger.js';

/** Blank pixels, the right size, wherever the stage reads some back. */
class HeadlessEngine extends NullEngine {
  override readPixels(_x: number, _y: number, width: number, height: number) {
    return Promise.resolve<ArrayBufferView>(new Uint8Array(width * height * 4));
  }

  override _readTexturePixels(_texture: InternalTexture, width: number, height: number) {
    return Promise.resolve<ArrayBufferView>(new Uint8Array(width * height * 4));
  }

  /** Babylon.js never counts a picture made of pixels as ready here, and the scene would wait. */
  override createRawTexture(
    ...picture: Parameters<NullEngine['createRawTexture']>
  ): InternalTexture {
    const texture = super.createRawTexture(...picture);
    texture.isReady = true;
    return texture;
  }
}

export const headlessEngine = () =>
  new HeadlessEngine({
    renderWidth: 640,
    renderHeight: 360,
    textureSize: 256,
    deterministicLockstep: false,
    lockstepMaxSteps: 1,
  });

/** Stops Babylon.js writing its version and its warnings, for a tool whose output people read. */
export const quietEngine = () => {
  Logger.LogLevels = Logger.NoneLogLevel;
};

/** Which expressions a model's face can show, read from its file, for a list of Backstage's cast. */
export { facesOf } from './faces.ts';
