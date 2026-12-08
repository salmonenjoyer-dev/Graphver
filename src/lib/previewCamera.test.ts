import { describe, expect, it } from 'vitest';
import {
  actualSize,
  boundedCamera,
  cameraScale,
  clampPan,
  clampZoom,
  contentPoint,
  FIT_CAMERA,
  fitScale,
  panBy,
  stepZoom,
  wheelZoom,
  zoomAround,
  zoomLabel,
  ZOOM_MAX,
  ZOOM_MIN,
} from './previewCamera';

const viewport = { width: 600, height: 400 };
const bigContent = { width: 1200, height: 800 };
const smallContent = { width: 120, height: 80 };

describe('fit', () => {
  it('fills the viewport while keeping the aspect ratio', () => {
    expect(fitScale(viewport, bigContent)).toBe(0.5);
  });

  it('does not blow a tiny drawing up past 135%', () => {
    expect(fitScale(viewport, smallContent)).toBe(1.35);
  });

  it('falls back to 100% before the sheet has a size', () => {
    expect(fitScale({ width: 0, height: 0 }, bigContent)).toBe(1);
  });
});

describe('zoom steps', () => {
  it('clamps to the honest percentage range', () => {
    expect(clampZoom(0.01)).toBe(ZOOM_MIN);
    expect(clampZoom(99)).toBe(ZOOM_MAX);
    expect(clampZoom(1.23456)).toBe(1.235);
  });

  it('walks the preset ladder', () => {
    expect(stepZoom(1, 1)).toBe(1.25);
    expect(stepZoom(1.25, 1)).toBe(1.5);
    expect(stepZoom(1, -1)).toBe(0.75);
    expect(stepZoom(0.3, -1)).toBe(0.25);
    expect(stepZoom(3, 1)).toBe(4);
    expect(stepZoom(4, 1)).toBe(4);
  });

  it('reports Fit as a word, never as a percentage', () => {
    expect(zoomLabel(FIT_CAMERA)).toBe('Fit');
    expect(zoomLabel(actualSize())).toBe('100%');
    expect(zoomLabel({ mode: 'zoom', zoom: 1.25, panX: 0, panY: 0 })).toBe('125%');
  });
});

describe('pan bounds', () => {
  it('keeps a drawing that already fits centred', () => {
    expect(clampPan(400, 300, 1, viewport, smallContent)).toEqual({ panX: 0, panY: 0 });
  });

  it('lets a zoomed drawing move, but not leave the sheet', () => {
    const scale = cameraScale(actualSize(), viewport, bigContent);
    const far = clampPan(10_000, -10_000, scale, viewport, bigContent);
    expect(far.panX).toBeGreaterThan(0);
    expect(far.panY).toBeLessThan(0);
    // At least a corner of the drawing remains reachable.
    const contentRight = viewport.width / 2 + far.panX + (bigContent.width * scale) / 2;
    expect(contentRight).toBeGreaterThan(0);
  });

  it('forces a fitted camera onto the centre', () => {
    const bounded = boundedCamera(FIT_CAMERA, viewport, bigContent);
    expect(bounded.panX).toBe(0);
    expect(bounded.panY).toBe(0);
    expect(bounded.scale).toBe(0.5);
  });

  it('bends a zoom camera back inside the bounds', () => {
    const bounded = boundedCamera({ mode: 'zoom', zoom: 1, panX: 5000, panY: 0 }, viewport, bigContent);
    expect(bounded.panX).toBeLessThan(5000);
  });
});

describe('zoom at the pointer', () => {
  it('keeps the content point under the cursor', () => {
    const point = { x: 240, y: 180 };
    const camera = { mode: 'zoom', zoom: 1, panX: 0, panY: 0 } as const;
    const before = contentPoint(point, camera, viewport, bigContent);
    const zoomed = zoomAround(camera, viewport, bigContent, point, 2);
    const after = contentPoint(point, zoomed, viewport, bigContent);
    expect(after.x).toBeCloseTo(before.x, 3);
    expect(after.y).toBeCloseTo(before.y, 3);
  });

  it('reports the new scale', () => {
    const zoomed = zoomAround(FIT_CAMERA, viewport, bigContent, { x: 300, y: 200 }, 2);
    expect(zoomed).toMatchObject({ mode: 'zoom', zoom: 2 });
  });
});

describe('wheel and drag', () => {
  it('zooms in on a negative delta and out on a positive one', () => {
    const start = actualSize();
    const inward = wheelZoom(start, viewport, bigContent, { x: 300, y: 200 }, -100);
    const outward = wheelZoom(start, viewport, bigContent, { x: 300, y: 200 }, 100);
    expect(inward.mode).toBe('zoom');
    expect(outward.mode).toBe('zoom');
    if (inward.mode === 'zoom' && outward.mode === 'zoom') {
      expect(inward.zoom).toBeGreaterThan(1);
      expect(outward.zoom).toBeLessThan(1);
    }
  });

  it('steps out of fit by holding the fit scale and panning', () => {
    const moved = panBy(FIT_CAMERA, viewport, bigContent, 60, 0);
    expect(moved.mode).toBe('zoom');
    if (moved.mode === 'zoom') expect(moved.zoom).toBeCloseTo(0.5, 6);
  });

  it('leaves a fitted drawing in place when dragged', () => {
    const moved = panBy(FIT_CAMERA, viewport, smallContent, 60, 40);
    if (moved.mode === 'zoom') {
      expect(moved.panX).toBe(0);
      expect(moved.panY).toBe(0);
    }
  });
});
