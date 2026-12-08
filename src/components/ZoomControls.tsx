import type { PreviewCamera } from '../lib/previewCamera';
import { zoomLabel } from '../lib/previewCamera';
import { Fit, Minus, Plus } from './icons';

interface Props {
  camera: PreviewCamera;
  onZoomStep: (direction: 1 | -1) => void;
  onActualSize: () => void;
  onFit: () => void;
}

/**
 * The zoom plate, shared by the studio and the read-only share view. The readout
 * is plain text, not a live region: it changes on every wheel notch and would
 * flood a screen reader. "Fit" is a mode; a percentage is the drawing's own
 * size, never a multiplier of whatever fit happened to be.
 */
export function ZoomControls({ camera, onZoomStep, onActualSize, onFit }: Props) {
  return (
    <div className="zoom" role="group" aria-label="Zoom">
      <button type="button" onClick={() => onZoomStep(-1)} aria-label="Zoom out" title="Zoom out (Ctrl/Cmd −)">
        <Minus />
      </button>
      <span className="zoom-readout">{zoomLabel(camera)}</span>
      <button type="button" onClick={() => onZoomStep(1)} aria-label="Zoom in" title="Zoom in (Ctrl/Cmd +)">
        <Plus />
      </button>
      <span className="zoom-rule" aria-hidden="true" />
      <button
        type="button"
        className="zoom-actual"
        onClick={onActualSize}
        aria-label="Actual size, 100 percent"
        title="Actual size — 100%"
      >
        100%
      </button>
      <button type="button" onClick={onFit} aria-label="Fit to sheet" title="Fit to sheet (0)">
        <Fit />
      </button>
    </div>
  );
}
