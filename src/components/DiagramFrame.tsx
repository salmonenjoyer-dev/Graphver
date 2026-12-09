import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { sanitizeSvg } from '../lib/sanitize';
import {
  boundedCamera,
  cameraScale,
  FIT_CAMERA,
  panBy,
  zoomStepTarget,
  wheelZoom,
  zoomAround,
  type ContentSize,
  type PreviewCamera,
  type ViewportSize,
} from '../lib/previewCamera';
import { tagShapes } from '../lib/previewShapes';
import { clearFlow, markFlow } from '../lib/previewFlow';
import { readNodeSpots, type NodePosition, type NodeSpot } from '../lib/graphvizLayout';
import type { FormatId } from '../lib/types';

interface Props {
  svg: string;
  format: FormatId;
  camera: PreviewCamera;
  onCamera: (next: PreviewCamera) => void;
  /** Reports the scale actually shown, so the studio's step buttons know where they are. */
  onScale?: (scale: number) => void;
  /** Shape keys to ring. Empty in the read-only view. */
  selectedKeys?: readonly string[];
  /** Called with a shape key, or null when the sheet itself was clicked. */
  onPickShape?: (key: string | null) => void;
  /** First real gesture: hides the "scroll to zoom" hint for good. */
  onInteract?: () => void;
  /** Runs the flow animation along the connectors. */
  flowing?: boolean;
  /** Graphviz only: write the dragged node's place back into the source. */
  onPlaceNodes?: (positions: NodePosition[]) => boolean;
}

function readViewBox(svg: string): ContentSize {
  const viewBox = svg.match(/viewBox="([-\d.]+)\s+([-\d.]+)\s+([\d.]+)\s+([\d.]+)"/i);
  if (viewBox) {
    const width = Number(viewBox[3]);
    const height = Number(viewBox[4]);
    if (width > 0 && height > 0) return { width, height };
  }
  const width = Number(svg.match(/<svg[^>]*\swidth="([\d.]+)/i)?.[1] ?? 0);
  const height = Number(svg.match(/<svg[^>]*\sheight="([\d.]+)/i)?.[1] ?? 0);
  if (width > 0 && height > 0) return { width, height };
  return { width: 900, height: 600 };
}

/**
 * Drop the root width/height/style so the camera decides the size. The SVG keeps
 * its viewBox, so the drawing scales as vectors rather than as a picture.
 */
function displaySvg(svg: string): string {
  return svg.replace(/<svg([^>]*)>/i, (_match, attrs: string) => {
    const hasViewBox = /\sviewBox\s*=/i.test(attrs);
    const width = attrs.match(/\swidth="([\d.]+)"/i)?.[1];
    const height = attrs.match(/\sheight="([\d.]+)"/i)?.[1];
    const cleaned = attrs.replace(/\s(?:width|height|style)="[^"]*"/gi, '');
    const viewBox = !hasViewBox && width && height ? ` viewBox="0 0 ${width} ${height}"` : '';
    return `<svg${cleaned}${viewBox} preserveAspectRatio="xMidYMid meet">`;
  });
}

/**
 * Renderer output can contain a <style> block. Put the drawing in a shadow root
 * so those rules cannot restyle the editor or the rest of the page. The sheet's
 * brass ring variables are custom properties, which inherit through the root.
 */
const SHADOW_STYLE = `
:host { display: block; width: 100%; height: 100%; }
svg { display: block; width: 100%; height: 100%; user-select: none; -webkit-user-select: none; }
[data-gv-selectable] { cursor: pointer; }
[data-gv-selectable]:hover { outline: 1px solid var(--gv-ring-soft, rgba(133, 104, 48, 0.5)); outline-offset: 2px; }
[data-gv-selected] { outline: 2px solid var(--gv-ring, #b08d57); outline-offset: 2px; }
:host([data-placeable='true']) [data-gv-selectable] { cursor: grab; }
:host([data-dragging='true']) [data-gv-selectable] { cursor: grabbing; }
[data-gv-flow] {
  stroke: var(--gv-ring, #b08d57) !important;
  stroke-dasharray: 7 11 !important;
  animation: gv-flow-run 1.1s linear infinite;
}
@keyframes gv-flow-run { from { stroke-dashoffset: 0; } to { stroke-dashoffset: -36; } }
@media (prefers-reduced-motion: reduce) { [data-gv-flow] { animation: none; } }
`;

/** Ring the shapes with these keys, and clear any other ring. */
function paintSelection(shadow: ShadowRoot, keys: readonly string[]): void {
  const wanted = new Set(keys);
  for (const element of Array.from(shadow.querySelectorAll('[data-gv-key]'))) {
    const key = element.getAttribute('data-gv-key') ?? '';
    if (wanted.has(key)) element.setAttribute('data-gv-selected', 'true');
    else element.removeAttribute('data-gv-selected');
  }
}

const DRAG_THRESHOLD = 4;
const KEY_PAN = 56;
const KEY_PAN_FAST = 200;

/** The shape under a viewport point, if the drawing's shadow root can tell. */
function shapeAtPoint(shadow: ShadowRoot, clientX: number, clientY: number): string | null {
  const root = shadow as ShadowRoot & { elementFromPoint?: (x: number, y: number) => Element | null };
  const element = root.elementFromPoint?.(clientX, clientY) ?? null;
  const shape = element?.closest('[data-gv-key]') ?? null;
  return shape?.getAttribute('data-gv-key') ?? null;
}

export function DiagramFrame({
  svg,
  format,
  camera,
  onCamera,
  onScale,
  selectedKeys = [],
  onPickShape,
  onInteract,
  flowing = false,
  onPlaceNodes,
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  // The selection is repainted after every re-injection of the SVG; a ref keeps
  // the newest keys available to that layout effect without re-running it.
  const selectedKeysRef = useRef<readonly string[]>(selectedKeys);
  selectedKeysRef.current = selectedKeys;
  const canPick = Boolean(onPickShape);
  // Hand placement only makes sense for a renderer that reads coordinates from
  // the source. Graphviz is the one format whose language carries them.
  const canPlace = Boolean(onPlaceNodes) && format === 'graphviz';
  // While the moved drawing is on its way back, the DOM still holds the old
  // positions; a second drag started in that window would write them back.
  const placementPending = useRef(false);
  const [size, setSize] = useState<ViewportSize>({ width: 0, height: 0 });
  const [dragging, setDragging] = useState(false);
  const natural = useMemo(() => readViewBox(svg), [svg]);
  const markup = useMemo(() => sanitizeSvg(displaySvg(svg)), [svg]);

  // Gestures read the newest camera and size without re-binding every frame.
  const liveRef = useRef({ camera, size, natural, onCamera, onPickShape, onInteract, onPlaceNodes, canPlace });
  liveRef.current = { camera, size, natural, onCamera, onPickShape, onInteract, onPlaceNodes, canPlace };

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const observer = new ResizeObserver((entries) => {
      const box = entries[0]?.contentRect;
      if (box) setSize({ width: box.width, height: box.height });
    });
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const shadow = frame.shadowRoot ?? frame.attachShadow({ mode: 'open' });
    shadow.innerHTML = `<style>${SHADOW_STYLE}</style>${markup}`;
    placementPending.current = false;
    // Tag shapes only where a click has somewhere to go. The read-only share
    // view keeps a plain cursor: a pointer and a hover ring there would promise
    // an action that does not exist.
    if (canPick) tagShapes(shadow, format);
    // The fresh markup has no ring, so repaint the one the reader already had.
    paintSelection(shadow, selectedKeysRef.current);
    frame.dataset.placeable = canPlace ? 'true' : 'false';
    frame.dataset.rendered = 'true';
  }, [markup, format, canPick, canPlace]);

  useLayoutEffect(() => {
    const shadow = frameRef.current?.shadowRoot;
    if (!shadow) return;
    paintSelection(shadow, selectedKeys);
  }, [markup, selectedKeys, canPick]);

  useLayoutEffect(() => {
    const shadow = frameRef.current?.shadowRoot;
    if (!shadow) return;
    clearFlow(shadow);
    if (flowing) markFlow(shadow, format);
    // Re-mark after any rebuild of the shadow markup, including the ones that
    // only `canPick` or `canPlace` trigger: those rewrites drop the marks.
  }, [markup, format, flowing, canPick, canPlace]);

  const bounded = useMemo(() => boundedCamera(camera, size, natural), [camera, size, natural]);
  const { scale, panX, panY } = bounded;

  useEffect(() => {
    onScale?.(scale);
  }, [scale, onScale]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const shadow = () => frameRef.current?.shadowRoot ?? null;
    const bounds = () => host.getBoundingClientRect();
    const pointers = new Map<number, { x: number; y: number }>();
    interface Gesture {
      pointerId: number;
      startX: number;
      startY: number;
      lastX: number;
      lastY: number;
      moved: boolean;
      /** Graphviz node being dragged, when this gesture is a placement. */
      spot: NodeSpot | null;
      /** Every node's place when the gesture began, so the write is complete. */
      spots: NodeSpot[];
    }
    let drag: Gesture | null = null;
    let pinchDistance: number | null = null;

    const contentUnder = (clientX: number, clientY: number) => {
      const rect = bounds();
      return { x: clientX - rect.left, y: clientY - rect.top };
    };

    const nodeUnder = (event: PointerEvent): { spot: NodeSpot; spots: NodeSpot[] } | null => {
      const root = shadow();
      const live = liveRef.current;
      if (!root || !live.canPlace || placementPending.current) return null;
      const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
      const target =
        path.find(
          (candidate): candidate is Element =>
            candidate instanceof Element && candidate.hasAttribute('data-gv-key'),
        ) ?? null;
      if (!target) return null;
      const spots = readNodeSpots(root);
      const spot = spots.find((candidate) => candidate.element === target || candidate.element.contains(target)) ?? null;
      return spot ? { spot, spots } : null;
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size === 1) {
        const placement = nodeUnder(event);
        drag = {
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          lastX: event.clientX,
          lastY: event.clientY,
          moved: false,
          spot: placement?.spot ?? null,
          spots: placement?.spots ?? [],
        };
        pinchDistance = null;
        try {
          host.setPointerCapture(event.pointerId);
        } catch {
          // Capture is a nicety; pointer events still arrive on the host.
        }
      } else if (pointers.size === 2) {
        const [first, second] = [...pointers.values()];
        pinchDistance = Math.hypot(first.x - second.x, first.y - second.y);
        // A second finger turns the gesture into a pinch. A node that had begun
        // to follow the first one must go back: the pinch will not write it.
        if (drag?.spot) (drag.spot.element as Element & { style: CSSStyleDeclaration }).style.transform = '';
        setDragging(false);
        drag = null;
      }
    };

    const onPointerMove = (event: PointerEvent) => {
      if (!pointers.has(event.pointerId)) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      const live = liveRef.current;

      if (pinchDistance !== null && pointers.size >= 2) {
        const [first, second] = [...pointers.values()];
        const distance = Math.hypot(first.x - second.x, first.y - second.y);
        if (distance > 0 && pinchDistance > 0) {
          const point = contentUnder((first.x + second.x) / 2, (first.y + second.y) / 2);
          const current = cameraScale(live.camera, live.size, live.natural);
          live.onCamera(
            zoomAround(live.camera, live.size, live.natural, point, current * (distance / pinchDistance)),
          );
          live.onInteract?.();
          pinchDistance = distance;
        }
        return;
      }

      if (!drag) return;
      const dx = event.clientX - drag.lastX;
      const dy = event.clientY - drag.lastY;
      drag.lastX = event.clientX;
      drag.lastY = event.clientY;
      if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < DRAG_THRESHOLD) {
        return;
      }
      if (!drag.moved) {
        drag.moved = true;
        setDragging(true);
        live.onInteract?.();
      }
      event.preventDefault();

      if (drag.spot) {
        // The node follows the pointer in the drawing's own units, so it stays
        // under the cursor at any zoom. The source is untouched until the drop.
        const scale = cameraScale(live.camera, live.size, live.natural) || 1;
        const element = drag.spot.element as Element & { style: CSSStyleDeclaration };
        element.style.transform = `translate(${(event.clientX - drag.startX) / scale}px, ${
          (event.clientY - drag.startY) / scale
        }px)`;
        return;
      }
      live.onCamera(panBy(live.camera, live.size, live.natural, dx, dy));
    };

    const finishPointer = (event: PointerEvent, cancelled: boolean) => {
      const wasDrag = drag;
      const wasPinch = pinchDistance !== null;
      pointers.delete(event.pointerId);
      if (pointers.size < 2) pinchDistance = null;
      if (wasDrag) {
        if (wasDrag.moved) {
          setDragging(false);
          const live = liveRef.current;
          if (wasDrag.spot) {
            if (cancelled) {
              (wasDrag.spot.element as Element & { style: CSSStyleDeclaration }).style.transform = '';
            } else {
              const scale = cameraScale(live.camera, live.size, live.natural) || 1;
              const dx = (event.clientX - wasDrag.startX) / scale;
              const dy = (event.clientY - wasDrag.startY) / scale;
              const positions = wasDrag.spots.map((spot) =>
                spot === wasDrag.spot
                  ? { id: spot.id, x: spot.x + dx, y: spot.y - dy }
                  : { id: spot.id, x: spot.x, y: spot.y },
              );
              // Keep the moved drawing on screen until the render replaces it,
              // and refuse a second drag in that window: the DOM it would read
              // still describes the layout from before this drop. When the
              // source did not change (or could not be written), release the
              // node and the lock instead of waiting for a render that will
              // never come.
              if (live.onPlaceNodes?.(positions)) {
                placementPending.current = true;
              } else {
                (wasDrag.spot.element as Element & { style: CSSStyleDeclaration }).style.transform = '';
              }
            }
          }
        } else if (!cancelled && !wasPinch) {
          // Read the callback from live state: the prop is rebuilt whenever the
          // source's shape index changes, and this listener is bound only once.
          const live = liveRef.current;
          const root = shadow();
          const key = root ? shapeAtPoint(root, event.clientX, event.clientY) : null;
          live.onPickShape?.(key);
          live.onInteract?.();
        }
        drag = null;
      }
      try {
        host.releasePointerCapture(event.pointerId);
      } catch {
        // The pointer may already be gone; nothing to release.
      }
    };

    const onPointerUp = (event: PointerEvent) => finishPointer(event, false);
    const onPointerCancel = (event: PointerEvent) => finishPointer(event, true);

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const live = liveRef.current;
      const point = contentUnder(event.clientX, event.clientY);
      if (event.shiftKey && !event.ctrlKey) {
        const delta = event.deltaY || event.deltaX;
        live.onCamera(panBy(live.camera, live.size, live.natural, -delta * (event.deltaMode === 1 ? 16 : 1), 0));
      } else {
        live.onCamera(wheelZoom(live.camera, live.size, live.natural, point, event.deltaY, event.deltaMode));
      }
      live.onInteract?.();
    };

    const onDoubleClick = (event: MouseEvent) => {
      const live = liveRef.current;
      const root = shadow();
      // A double click on a shape is just a quicker pick; on the paper it resets.
      if (live.onPickShape && root && shapeAtPoint(root, event.clientX, event.clientY)) return;
      live.onCamera(FIT_CAMERA);
      live.onInteract?.();
    };

    const onKeyDown = (event: KeyboardEvent) => {
      const live = liveRef.current;
      const pan = event.shiftKey ? KEY_PAN_FAST : KEY_PAN;
      const step = (direction: 1 | -1) => {
        const current = cameraScale(live.camera, live.size, live.natural);
        const target = zoomStepTarget(current, direction);
        if (target === null) {
          // Nothing further in that direction; leave the camera alone.
        } else {
          const point = { x: live.size.width / 2, y: live.size.height / 2 };
          live.onCamera(zoomAround(live.camera, live.size, live.natural, point, target));
        }
        live.onInteract?.();
      };
      switch (event.key) {
        case 'ArrowLeft':
          event.preventDefault();
          live.onCamera(panBy(live.camera, live.size, live.natural, pan, 0));
          live.onInteract?.();
          break;
        case 'ArrowRight':
          event.preventDefault();
          live.onCamera(panBy(live.camera, live.size, live.natural, -pan, 0));
          live.onInteract?.();
          break;
        case 'ArrowUp':
          event.preventDefault();
          live.onCamera(panBy(live.camera, live.size, live.natural, 0, pan));
          live.onInteract?.();
          break;
        case 'ArrowDown':
          event.preventDefault();
          live.onCamera(panBy(live.camera, live.size, live.natural, 0, -pan));
          live.onInteract?.();
          break;
        case '+':
        case '=':
          event.preventDefault();
          step(1);
          break;
        case '-':
        case '_':
          event.preventDefault();
          step(-1);
          break;
        case '0':
        case 'Home':
          event.preventDefault();
          live.onCamera(FIT_CAMERA);
          live.onInteract?.();
          break;
        default:
          break;
      }
    };

    host.addEventListener('pointerdown', onPointerDown);
    host.addEventListener('pointermove', onPointerMove);
    host.addEventListener('pointerup', onPointerUp);
    host.addEventListener('pointercancel', onPointerCancel);
    host.addEventListener('wheel', onWheel, { passive: false });
    host.addEventListener('dblclick', onDoubleClick);
    host.addEventListener('keydown', onKeyDown);
    return () => {
      host.removeEventListener('pointerdown', onPointerDown);
      host.removeEventListener('pointermove', onPointerMove);
      host.removeEventListener('pointerup', onPointerUp);
      host.removeEventListener('pointercancel', onPointerCancel);
      host.removeEventListener('wheel', onWheel);
      host.removeEventListener('dblclick', onDoubleClick);
      host.removeEventListener('keydown', onKeyDown);
    };
    // Gestures are bound once and read live state; rebinding per render would
    // drop an in-flight drag on every camera tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      className="diagram-frame-host"
      ref={hostRef}
      tabIndex={0}
      role="group"
      aria-label={
        canPlace
          ? 'Drawing canvas. Scroll to zoom, drag a shape to place it, drag the paper to pan; arrow keys pan, plus and minus zoom, zero fits.'
          : 'Drawing canvas. Scroll to zoom, drag to pan; arrow keys pan, plus and minus zoom, zero fits.'
      }
      data-dragging={dragging ? 'true' : undefined}
    >
      {/* The camera magnifies by laying the drawing out at the scaled size, not by
          a CSS scale transform. A composited scale keeps the SVG rasterised at
          the size it had when the layer was built, so zooming in sharpens the
          frame around a soft picture of the drawing; a scaled layout re-rasterises
          the vectors at the resolution actually on screen. Pan stays a transform
          because translating a raster does not soften it. */}
      <div
        className="diagram-frame"
        ref={frameRef}
        data-dragging={dragging ? 'true' : undefined}
        style={{
          width: natural.width * scale,
          height: natural.height * scale,
          transform: `translate(-50%, -50%) translate(${panX}px, ${panY}px)`,
        }}
      />
    </div>
  );
}
