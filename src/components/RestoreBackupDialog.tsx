import { useRef } from 'react';
import { useDialogFocus } from '../lib/useDialogFocus';
import { Close } from './icons';

interface Props {
  open: boolean;
  /** How many drawings the chosen file holds. */
  count: number;
  fileName: string;
  onMerge: () => void;
  onReplace: () => void;
  onClose: () => void;
}

/**
 * A backup can be folded into the library or used to replace it. Both are
 * destructive enough to name: merge keeps what is here, replace does not.
 */
export function RestoreBackupDialog({ open, count, fileName, onMerge, onReplace, onClose }: Props) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocus(open, dialogRef);

  if (!open) return null;

  return (
    <div
      className="scrim"
      role="presentation"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <div
        className="dialog compact"
        role="dialog"
        aria-modal="true"
        aria-labelledby="restore-title"
        ref={dialogRef}
        tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onClose();
        }}
      >
        <div className="dialog-head">
          <h2 id="restore-title">Restore this backup?</h2>
          <span className="spacer" />
          <button type="button" className="btn icon ghost" onClick={onClose} aria-label="Close">
            <Close />
          </button>
        </div>

        <div className="dialog-body">
          <p>
            <strong>{fileName}</strong> holds {count} {count === 1 ? 'drawing' : 'drawings'}.
          </p>
          <p className="hint-line">
            Merge keeps the drawings already saved here and adds what this file has. Replace throws away everything saved
            here first.
          </p>
        </div>

        <div className="dialog-foot">
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <span className="spacer" />
          <button type="button" className="btn" onClick={onMerge}>
            Merge
          </button>
          <button type="button" className="btn primary" onClick={onReplace}>
            Replace
          </button>
        </div>
      </div>
    </div>
  );
}
