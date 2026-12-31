export type Canvas2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Somewhere to draw pixels for a texture. A headless stage has none. */
export function canvas2d(width: number, height: number): Canvas2D | null {
  const settings: CanvasRenderingContext2DSettings = { willReadFrequently: true };
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas.getContext('2d', settings) as Canvas2D | null;
  }
  return typeof OffscreenCanvas === 'undefined'
    ? null
    : new OffscreenCanvas(width, height).getContext('2d', settings);
}
