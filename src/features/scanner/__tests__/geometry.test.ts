import { cropRectForPhoto, frameRect, ocrTargetSize } from '../geometry';

describe('frameRect', () => {
  it('centres a landscape frame horizontally with the requested aspect', () => {
    const r = frameRect({ width: 400, height: 800 }, 'landscape', 1.6);
    expect(r.x).toBeCloseTo((400 - r.width) / 2);
    expect(r.width / r.height).toBeCloseTo(1.6);
    expect(r.width).toBeLessThan(400);
  });

  it('keeps a portrait frame inside the preview', () => {
    const r = frameRect({ width: 400, height: 800 }, 'portrait', 1.6);
    expect(r.height / r.width).toBeCloseTo(1.6);
    expect(r.height).toBeLessThanOrEqual(800 * 0.62 + 0.001);
    expect(r.x).toBeGreaterThanOrEqual(0);
  });
});

describe('cropRectForPhoto', () => {
  it('maps the frame through cover scaling (photo taller than preview)', () => {
    // Preview 400×800 shows a 3000×4000 photo scaled by max(0.1333, 0.2) = 0.2 → 600×800, offsetX = 100
    const crop = cropRectForPhoto({ width: 400, height: 800 }, { width: 3000, height: 4000 }, { x: 40, y: 300, width: 320, height: 200 }, 0);
    expect(crop).toEqual({ x: 700, y: 1500, width: 1600, height: 1000 });
  });

  it('adds a margin and clamps to the photo bounds', () => {
    const crop = cropRectForPhoto({ width: 400, height: 800 }, { width: 2000, height: 4000 }, { x: 0, y: 0, width: 400, height: 250 }, 0.1);
    expect(crop.x).toBe(0);
    expect(crop.y).toBe(0);
    expect(crop.x + crop.width).toBeLessThanOrEqual(2000);
    expect(crop.y + crop.height).toBeLessThanOrEqual(4000);
  });
});

describe('ocrTargetSize', () => {
  it('leaves small images alone', () => {
    expect(ocrTargetSize({ width: 1600, height: 1000 })).toBeNull();
  });
  it('caps the long edge and keeps the aspect ratio', () => {
    expect(ocrTargetSize({ width: 4000, height: 2500 })).toEqual({ width: 2048, height: 1280 });
  });
});
