import { useEffect, useRef, useState } from 'react';
import type { SavedDoc, FormatId } from '../lib/types';
import { FORMATS } from '../lib/formats';
import { rendererDisclosure, syntaxDoc } from '../lib/disclosure';
import { relativeTime } from '../lib/library';
import { DOC_LIMIT } from '../lib/storage';
import { useDialogFocus } from '../lib/useDialogFocus';
import { Close, Trash } from './icons';

interface Props {
  open: boolean;
  format: FormatId;
  /** Selected source language, so the `code` reference follows it. */
  codeLanguage?: string;
  /** Host that renders PlantUML, for the provenance line. */
  serverHost?: string | null;
  docs: SavedDoc[];
  activeDocId: string | null;
  currentName: string;
  /** The drawing deleted within the undo window, kept in memory until it closes. */
  undoDoc: SavedDoc | null;
  onPickExample: (source: string, title: string, language?: string) => void;
  onOpenDoc: (doc: SavedDoc) => void;
  onDeleteDoc: (id: string) => void;
  onUndoDelete: () => void;
  onSave: (name: string) => void;
  /** Download the whole library as one file. */
  onBackup: () => void;
  /** Read a chosen backup file; the studio decides what to do with it. */
  onRestoreFile: (file: File) => void;
  onClose: () => void;
}

/**
 * The Library opens over the bench instead of taking a column from it: saved
 * drawings first, then the current format's examples, one list, no tabs. It is
 * focus-trapped and restores focus to the rail button on close.
 */
export function LibraryPanel({
  open,
  format,
  codeLanguage,
  serverHost = null,
  docs,
  activeDocId,
  currentName,
  undoDoc,
  onPickExample,
  onOpenDoc,
  onDeleteDoc,
  onUndoDelete,
  onSave,
  onBackup,
  onRestoreFile,
  onClose,
}: Props) {
  const [name, setName] = useState(currentName);
  const panelRef = useRef<HTMLElement>(null);
  const def = FORMATS[format];
  const doc = syntaxDoc(format, codeLanguage);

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
          <p className="lib-storage">
            Up to {DOC_LIMIT} drawings. The browser can evict them to reclaim space, so keep a copy of anything you
            need.
          </p>
          {docs.length === 0 ? (
            <p className="lib-empty">
              Nothing saved yet. Saved drawings are not uploaded, and the browser can evict them.
            </p>
          ) : (
            docs.map((doc) => (
              <div key={doc.id} className="lib-item" data-kind="saved" data-active={doc.id === activeDocId}>
                <button type="button" className="lib-main" onClick={() => onOpenDoc(doc)}>
                  <span className="lib-title">{doc.name}</span>
                  <span className="lib-meta">
                    {FORMATS[doc.format]?.label ?? doc.format} &nbsp; saved {relativeTime(doc.updatedAt)}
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
          <p className="lib-hint">{def.hint}</p>
          <p className="lib-format-meta">
            <a className="lib-syntax" href={doc.href} target="_blank" rel="noreferrer noopener">
              {doc.label}
              <span className="sr-only"> (opens in a new tab)</span>
              <span className="lib-syntax-mark" aria-hidden="true">
                {' '}
                ↗
              </span>
            </a>
            <span className="lib-renderer">{rendererDisclosure(format, serverHost)}</span>
          </p>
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

          <p className="lib-note">
            Examples change with the format. Saved drawings are never uploaded; they live in this browser until you
            remove them or the browser evicts them.
          </p>
        </div>

        {undoDoc && (
          <div className="lib-undo" role="status">
            <span className="lib-undo-text">Deleted "{undoDoc.name}"</span>
            <button
              type="button"
              className="btn ghost lib-undo-btn"
              aria-label={`Undo deleting "${undoDoc.name}"`}
              title="Restore this drawing"
              onClick={onUndoDelete}
            >
              Undo
            </button>
          </div>
        )}

        <div className="lib-tools">
          <span className="lib-tools-label">Everything here lives in this browser</span>
          <span className="grow" />
          <button
            type="button"
            className="btn ghost lib-tool"
            onClick={onBackup}
            disabled={docs.length === 0}
            title="Download every saved drawing as one file"
          >
            Back up
          </button>
          <label className="btn ghost lib-tool" title="Restore drawings from a backup file">
            Restore
            <input
              type="file"
              accept="application/json,.json"
              className="sr-only"
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (file) onRestoreFile(file);
              }}
            />
          </label>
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
