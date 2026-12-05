import { useEffect, useRef, useState } from 'react';
import type { SavedDoc } from '../lib/types';
import { FORMATS } from '../lib/formats';
import { DOC_LIMIT } from '../lib/storage';
import { relativeTime } from '../lib/library';
import { useDialogFocus } from '../lib/useDialogFocus';

interface Props {
  open: boolean;
  /** The name of the drawing that does not fit yet. */
  pendingName: string;
  /** The drawings already saved, newest first; the last one is the oldest. */
  docs: SavedDoc[];
  onCancel: () => void;
  onConfirm: (removeId: string) => void;
}

/**
 * The Library never evicts silently. When a save would pass the documented
 * count, this prompt makes the user name the drawing that goes, and nothing is
 * written until they confirm.
 */
export function LibraryFullDialog({ open, pendingName, docs, onCancel, onConfirm }: Props) {
  const [chosenId, setChosenId] = useState<string | null>(null);
  const fallbackId = docs[docs.length - 1]?.id ?? null;
  const selectedId = docs.some((doc) => doc.id === chosenId) ? chosenId : fallbackId;
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocus(open, dialogRef);

  // A fresh save starts from the oldest drawing rather than the last choice.
  useEffect(() => {
    if (open) setChosenId(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  if (!open) return null;
  const selected = docs.find((doc) => doc.id === selectedId) ?? null;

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
        aria-labelledby="library-full-title"
        aria-describedby="library-full-copy"
        ref={dialogRef}
        tabIndex={-1}
      >
        <div className="dialog-head">
          <h2 id="library-full-title">The Library is full</h2>
        </div>

        <div className="dialog-body">
          <p id="library-full-copy">
            This browser keeps up to {DOC_LIMIT} drawings. Saving <strong>{pendingName}</strong> needs room, so one
            saved drawing has to be removed first.
          </p>
          <p>Nothing is removed until you choose. The removed drawing is not offered back.</p>

          <fieldset className="room-list">
            <legend className="field-label">Remove this drawing</legend>
            {docs.map((doc) => (
              <label key={doc.id} className="room-option" data-selected={doc.id === selectedId}>
                <input
                  type="radio"
                  name="library-remove"
                  value={doc.id}
                  checked={doc.id === selectedId}
                  onChange={() => setChosenId(doc.id)}
                />
                <span className="room-text">
                  <span className="room-title">{doc.name}</span>
                  <span className="room-meta">
                    {FORMATS[doc.format]?.label ?? doc.format} &nbsp; saved {relativeTime(doc.updatedAt)}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
        </div>

        <div className="dialog-foot">
          <span className="spacer" />
          <button type="button" className="btn ghost" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className="btn primary room-remove"
            disabled={!selected}
            onClick={() => selected && onConfirm(selected.id)}
          >
            <span className="room-remove-label">
              {selected ? `Remove "${selected.name}" and save` : 'Choose a drawing to remove'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
