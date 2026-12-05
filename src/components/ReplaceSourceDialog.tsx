import { useEffect, useRef } from 'react';
import { useDialogFocus } from '../lib/useDialogFocus';

interface Props {
  open: boolean;
  /** The example, saved drawing or link that would replace the bench. */
  target: string;
  /** What the bench is called right now, named in the prompt. */
  documentName: string;
  onSave: () => void;
  onDiscard: () => void;
  onCancel: () => void;
}

/**
 * The one prompt before a source-replacing action loses unsaved work. It is a
 * small dialog rather than a flow: save, discard or stay, and the safe choice
 * (cancel) takes focus.
 */
export function ReplaceSourceDialog({ open, target, documentName, onSave, onDiscard, onCancel }: Props) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocus(open, dialogRef);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      className="scrim"
      role="presentation"
      onMouseDown={(event) => event.target === event.currentTarget && onCancel()}
    >
      <div
        className="dialog compact"
        role="dialog"
        aria-modal="true"
        aria-labelledby="replace-title"
        aria-describedby="replace-copy"
        ref={dialogRef}
        tabIndex={-1}
      >
        <div className="dialog-head">
          <h2 id="replace-title">Replace unsaved work?</h2>
        </div>

        <div className="dialog-body">
          <p id="replace-copy">
            <strong>{documentName}</strong> has changes that are not saved in this browser. Opening {target} replaces
            them.
          </p>
          <p className="hint-line">Save keeps this version in the Library before the switch.</p>
        </div>

        <div className="dialog-foot">
          <span className="spacer" />
          <button type="button" className="btn ghost" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="btn" onClick={onDiscard}>
            Discard and open
          </button>
          <button type="button" className="btn primary" onClick={onSave}>
            Save and open
          </button>
        </div>
      </div>
    </div>
  );
}
