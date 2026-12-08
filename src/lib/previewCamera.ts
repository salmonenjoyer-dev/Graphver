/**
 * The drawing's camera: how much the sheet is magnified and where it sits.
 *
 * `fit` is a mode, not a number: the drawing fills the sheet as well as it can
 * and stays centred, and the sheet recomputes it when the pane resizes. Once a
 * reader zooms, the camera switches to an explicit percentage so the readout can
 * tell the truth: 100% is the SVG's own pixel size, not "whatever fit happened to
 * be". Pan is measured in screen pixels from the centre of the viewport, so it
 * never depends on the drawing's internal coordinate system.
 */

export interface ViewportSize {
  width: number;
  height: number;
}

export interface ContentSize {
  width: number;
  height: number;
}

export type PreviewCamera =
  | { mode: 'fit' }
  | { mode: 'zoom'; zoom: number; panX: number; panY: number };

export interface Point {
  x: number;
  y: number;
}

export const FIT_CAMERA: PreviewCamera = { mode: 'fit' };

export const ZOOM_MIN = 0.25;
export const ZOOM_MAX = 4;

/** The oldest behaviour worth keeping: a tiny drawing may grow a little to fit. */
export const FIT_GROWTH_MAX = 1.35;

/** Button steps snap to these, so the readout never says 173%. */
export const ZOOM_LADDER: readonly number[] = [0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3, 4];

/** How much of the drawing must stay on the sheet while panning. */
export const KEEP_VISIBLE = 72;

export function clampZoom(value: number): number {
  return clampZoomTo(value, ZOOM_MIN);
}

/**
 * The manual zoom floor for one drawing. Fit is allowed to be smaller than the
 * 25% button floor — a huge drawing has to fit — and leaving Fit must not jump.
 * So the explicit scale may bottom out at whichever is lower: the button floor or
 * the scale Fit currently shows.
 */
export function zoomFloor(viewport: ViewportSize, content: ContentSize): number {
  return Math.min(ZOOM_MIN, fitScale(viewport, content));
}

function clampZoomTo(value: number, floor: number): number {
  const clamped = Math.min(ZOOM_MAX, Math.max(floor, value));
  return Math.round(clamped * 1000) / 1000;
}

/** The raw ratio that fits the content inside the viewport, before the growth cap. */
export function fitRatio(viewport: ViewportSize, content: ContentSize): number {
  if (content.width <= 0 || content.height <= 0) return 1;
  if (viewport.width <= 0 || viewport.height <= 0) return 1;
  return Math.min(viewport.width / content.width, viewport.height / content.height);
}

/** The scale shown in `fit` mode: fit, but a tiny drawing stops at 135%. */
export function fitScale(viewport: ViewportSize, content: ContentSize): number {
  return Math.min(fitRatio(viewport, content), FIT_GROWTH_MAX);
}

/**
 * The scale the camera currently shows, in either mode.
 *
 * An explicit zoom is the reader's choice and is rendered as stored: a later
 * render that changes the drawing's size must not silently re-clamp it to the
 * new Fit floor (the floor is only a lower bound for zoom *operations*).
 */
export function cameraScale(camera: PreviewCamera, viewport: ViewportSize, content: ContentSize): number {
  if (camera.mode === 'fit') return fitScale(viewport, content);
  return Math.min(ZOOM_MAX, Math.max(0.001, camera.zoom));
}

/**
 * The next ladder rung above (`direction` 1) or below (`-1`) a scale. Returns
 * `null` when there is no rung in that direction — the caller should then stay in
 * Fit rather than clamp to the other end and move the wrong way.
 */
export function zoomStepTarget(currentScale: number, direction: 1 | -1): number | null {
  if (direction === 1) {
    const next = ZOOM_LADDER.find((value) => value > currentScale + 0.001);
    if (next !== undefined) return next;
    return currentScale >= ZOOM_MAX - 0.001 ? null : ZOOM_MAX;
  }
  const previous = [...ZOOM_LADDER].reverse().find((value) => value < currentScale - 0.001);
  return previous === undefined ? null : previous;
}

export function actualSize(): PreviewCamera {
  return { mode: 'zoom', zoom: 1, panX: 0, panY: 0 };
}

/**
 * Keep the drawing anchored to the sheet. Panning is bounded on each axis: the
 * drawing may be dragged until only `KEEP_VISIBLE` pixels of it remain on the
 * sheet, never fully out of view. An axis whose drawing already fits stays
 * centred — dragging a fitted drawing does nothing.
 */
export function clampPan(
  panX: number,
  panY: number,
  scale: number,
  viewport: ViewportSize,
  content: ContentSize,
): { panX: number; panY: number } {
  const bound = (pan: number, viewportSize: number, contentSize: number): number => {
    const shown = contentSize * scale;
    if (shown <= viewportSize) return 0;
    const limit = (shown + viewportSize) / 2 - Math.min(KEEP_VISIBLE, shown, viewportSize / 2);
    if (limit <= 0) return 0;
    return Math.min(limit, Math.max(-limit, pan));
  };
  return {
    panX: bound(panX, viewport.width, content.width),
    panY: bound(panY, viewport.height, content.height),
  };
}

/** A camera with its pan forced back inside the bounds, for this viewport. */
export function boundedCamera(
  camera: PreviewCamera,
  viewport: ViewportSize,
  content: ContentSize,
): { camera: PreviewCamera; scale: number; panX: number; panY: number } {
  const scale = cameraScale(camera, viewport, content);
  if (camera.mode === 'fit') return { camera, scale, panX: 0, panY: 0 };
  const pan = clampPan(camera.panX, camera.panY, scale, viewport, content);
  return { camera: { mode: 'zoom', zoom: camera.zoom, ...pan }, scale, panX: pan.panX, panY: pan.panY };
}

/** Where a screen point lands inside the drawing, in the drawing's own pixels. */
export function contentPoint(
  point: Point,
  camera: PreviewCamera,
  viewport: ViewportSize,
  content: ContentSize,
): Point {
  const scale = cameraScale(camera, viewport, content);
  const pan = boundedCamera(camera, viewport, content);
  return {
    x: (point.x - viewport.width / 2 - pan.panX) / scale,
    y: (point.y - viewport.height / 2 - pan.panY) / scale,
  };
}

/** A new camera zoomed to `nextScale` while the point under the cursor stays put. */
export function zoomAround(
  camera: PreviewCamera,
  viewport: ViewportSize,
  content: ContentSize,
  point: Point,
  nextScale: number,
): PreviewCamera {
  // A camera already below the current floor (its drawing used to be bigger)
  // keeps its scale: zooming in from there is continuous, not a jump upward.
  const floor = Math.min(zoomFloor(viewport, content), cameraScale(camera, viewport, content));
  const scale = clampZoomTo(nextScale, floor);
  const anchor = contentPoint(point, camera, viewport, content);
  const panX = point.x - viewport.width / 2 - anchor.x * scale;
  const panY = point.y - viewport.height / 2 - anchor.y * scale;
  const pan = clampPan(panX, panY, scale, viewport, content);
  return { mode: 'zoom', zoom: scale, ...pan };
}

/**
 * One wheel notch. A pointer event delivers one delta; a trackpad delivers many
 * small ones, so the step scales with the delta and stays smooth either way.
 */
export function wheelZoom(
  camera: PreviewCamera,
  viewport: ViewportSize,
  content: ContentSize,
  point: Point,
  deltaY: number,
  deltaMode = 0,
): PreviewCamera {
  const pixels = deltaY * (deltaMode === 1 ? 16 : deltaMode === 2 ? viewport.height : 1);
  if (!Number.isFinite(pixels) || pixels === 0) return camera;
  const current = cameraScale(camera, viewport, content);
  const step = Math.min(0.35, Math.abs(pixels) * 0.0025);
  const factor = pixels < 0 ? 1 + step : 1 / (1 + step);
  const target = current * factor;
  const floor = Math.min(zoomFloor(viewport, content), current);
  // Zooming out at the floor must not clamp up and magnify; stay exactly where
  // the reader is. Back at the exact Fit scale, show "Fit" again rather than a
  // percentage that means the same magnification.
  if (pixels > 0 && clampZoomTo(target, floor) >= current - 1e-6) {
    return Math.abs(current - fitScale(viewport, content)) <= 1e-6 ? FIT_CAMERA : camera;
  }
  return zoomAround(camera, viewport, content, point, target);
}

/** Move the camera by a screen-pixel delta, bounded as always. */
export function panBy(
  camera: PreviewCamera,
  viewport: ViewportSize,
  content: ContentSize,
  deltaX: number,
  deltaY: number,
): PreviewCamera {
  const scale = cameraScale(camera, viewport, content);
  // Start from the pan that is actually on screen: a stored value can sit
  // outside the bounds after the drawing changes size, and dragging must answer
  // from where the reader sees the drawing, not from the stale number.
  const shown = boundedCamera(camera, viewport, content);
  const pan = clampPan(shown.panX + deltaX, shown.panY + deltaY, scale, viewport, content);
  if (camera.mode === 'fit' && pan.panX === 0 && pan.panY === 0) return camera;
  return { mode: 'zoom', zoom: scale, ...pan };
}

/** The readout: `Fit` while fitted, otherwise the drawing's own percentage. */
export function zoomLabel(camera: PreviewCamera): string {
  return camera.mode === 'fit' ? 'Fit' : `${Math.round(camera.zoom * 100)}%`;
}

/** A stable count for tests and the screen-reader announcement. */
export function zoomPercent(camera: PreviewCamera): number | null {
  return camera.mode === 'fit' ? null : Math.round(camera.zoom * 100);
}
