import { useEffect, useRef, useState } from 'react';
import type { SavedDoc, FormatId } from '../lib/types';
import { FORMATS } from '../lib/formats';
import { useDialogFocus } from '../lib/useDialogFocus';
import { Close, Trash } from './icons';

interface Props {
  open: boolean;
  format: FormatId;
  docs: SavedDoc[];
  activeDocId: string | null;
  currentName: string;
  onPickExample: (source: string, title: string, language?: string) => void;
  onOpenDoc: (doc: SavedDoc) => void;
  onDeleteDoc: (id: string) => void;
  onSave: (name: string) => void;
  onClose: () => void;
}

function relative(ts: number): string {
  const minutes = Math.round((Date.now() - ts) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(ts).toLocaleDateString();
}

/**
 * The Library opens over the bench instead of taking a column from it: saved
 * drawings first, then the current format's examples, one list, no tabs. It is
 * focus-trapped and restores focus to the rail button on close.
 */
export function LibraryPanel({
  open,
  format,
  docs,
  activeDocId,
  currentName,
  onPickExample,
  onOpenDoc,
  onDeleteDoc,
  onSave,
  onClose,
}: Props) {
  const [name, setName] = useState(currentName);
  const panelRef = useRef<HTMLElement>(null);
  const def = FORMATS[format];

  useDialogFocus(open, panelRef);

  useEffect(() => {
    setName(currentName);
  }, [currentName, activeDocId, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <>
      <button type="button" className="library-scrim" aria-label="Close the library" tabIndex={-1} onClick={onClose} />
      <aside className="library" role="dialog" aria-modal="true" aria-label="Library" ref={panelRef} tabIndex={-1}>
        <div className="lib-head">
          <h2>Library</h2>
          <span className="grow" />
          <button type="button" className="icon ghost" onClick={onClose} aria-label="Close the library">
            <Close />
          </button>
        </div>

        <div className="lib-body">
          <div className="lib-label">Saved in this browser</div>
          {docs.length === 0 ? (
            <p className="lib-empty">Nothing saved yet. Diagrams you save stay in this browser; nothing is uploaded.</p>
          ) : (
            docs.map((doc) => (
              <div key={doc.id} className="lib-item" data-kind="saved" data-active={doc.id === activeDocId}>
                <button type="button" className="lib-main" onClick={() => onOpenDoc(doc)}>
                  <span className="lib-title">{doc.name}</span>
                  <span className="lib-meta">
                    {FORMATS[doc.format]?.label ?? doc.format} &nbsp; saved {relative(doc.updatedAt)}
                  </span>
                </button>
                <button
                  type="button"
                  className="lib-remove"
                  aria-label={`Delete ${doc.name}`}
                  title={`Delete ${doc.name}`}
                  onClick={() => onDeleteDoc(doc.id)}
                >
                  <Trash />
                </button>
              </div>
            ))
          )}

          <div className="lib-label">{def.label} examples</div>
          {def.examples.map((example) => (
            <button
              key={example.title}
              type="button"
              className="lib-item"
              data-kind="example"
              onClick={() => onPickExample(example.source, example.title, example.language)}
            >
              <span className="lib-main">
                <span className="lib-title">{example.title}</span>
                <span className="lib-blurb">{example.blurb}</span>
              </span>
            </button>
          ))}

          <p className="lib-note">Examples change with the format. Saved drawings stay in this browser; nothing is uploaded.</p>
        </div>

        <div className="lib-foot">
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Name this drawing"
            aria-label="Diagram name"
            onKeyDown={(event) => {
              if (event.key === 'Enter' && name.trim()) onSave(name.trim());
            }}
          />
          <button
            type="button"
            className="outline"
            aria-label="Save diagram"
            title="Save diagram"
            disabled={!name.trim()}
            onClick={() => name.trim() && onSave(name.trim())}
          >
            Save
          </button>
        </div>
      </aside>
    </>
  );
}
