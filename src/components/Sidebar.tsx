import { useEffect, useRef, useState } from 'react';
import type { SavedDoc, FormatId } from '../lib/types';
import { FORMATS } from '../lib/formats';
import { Trash, Plus } from './icons';

interface Props {
  format: FormatId;
  tab: 'examples' | 'files';
  onTab: (tab: 'examples' | 'files') => void;
  onPickExample: (source: string, title: string, language?: string) => void;
  docs: SavedDoc[];
  activeDocId: string | null;
  onOpenDoc: (doc: SavedDoc) => void;
  onDeleteDoc: (id: string) => void;
  onSave: (name: string) => void;
  currentName: string;
}

function relative(ts: number): string {
  const minutes = Math.round((Date.now() - ts) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(ts).toLocaleDateString();
}

export function Sidebar({
  format,
  tab,
  onTab,
  onPickExample,
  docs,
  activeDocId,
  onOpenDoc,
  onDeleteDoc,
  onSave,
  currentName,
}: Props) {
  const [name, setName] = useState(currentName);
  const inputRef = useRef<HTMLInputElement>(null);
  const def = FORMATS[format];

  useEffect(() => {
    setName(currentName);
  }, [currentName, activeDocId]);

  return (
    <aside className="sidebar" aria-label="Examples and saved diagrams">
      <div className="tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'examples'} className="tab" data-active={tab === 'examples'} onClick={() => onTab('examples')}>
          Examples
        </button>
        <button type="button" role="tab" aria-selected={tab === 'files'} className="tab" data-active={tab === 'files'} onClick={() => onTab('files')}>
          Saved
        </button>
      </div>

      <div className="sidebar-body">
        {tab === 'examples' ? (
          <div className="side-section">
            <div className="side-heading">
              <span>{def.label} examples</span>
              <span>{def.examples.length}</span>
            </div>
            {def.examples.map((example) => (
              <button key={example.title} type="button" className="example" onClick={() => onPickExample(example.source, example.title, example.language)}>
                <span className="title">{example.title}</span>
                <span className="blurb">{example.blurb}</span>
              </button>
            ))}
            <div className="empty-note">{def.hint}</div>
          </div>
        ) : (
          <div className="side-section">
            <div className="side-heading">
              <span>Saved in this browser</span>
              <span>{docs.length}</span>
            </div>
            {docs.length === 0 && (
              <div className="empty-note">
                Nothing saved yet. Diagrams you save stay in this browser; nothing is uploaded.
              </div>
            )}
            {docs.map((doc) => (
              <div key={doc.id} className="doc" data-active={doc.id === activeDocId}>
                <button type="button" className="doc-main" onClick={() => onOpenDoc(doc)}>
                  <span className="doc-name">{doc.name}</span>
                  <span className="doc-meta">
                    {FORMATS[doc.format]?.label ?? doc.format} · {relative(doc.updatedAt)}
                  </span>
                </button>
                <button
                  type="button"
                  className="doc-remove"
                  aria-label={`Delete ${doc.name}`}
                  title={`Delete ${doc.name}`}
                  onClick={() => onDeleteDoc(doc.id)}
                >
                  <Trash />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="sidebar-foot">
        <div className="save-row">
          <input
            ref={inputRef}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Name this diagram"
            aria-label="Diagram name"
            onKeyDown={(event) => {
              if (event.key === 'Enter' && name.trim()) onSave(name.trim());
            }}
          />
          <button
            type="button"
            className="btn icon"
            title="Save diagram"
            aria-label="Save diagram"
            disabled={!name.trim()}
            onClick={() => name.trim() && onSave(name.trim())}
          >
            <Plus />
          </button>
        </div>
      </div>
    </aside>
  );
}
