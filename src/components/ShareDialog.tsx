import { useEffect, useRef, useState } from 'react';
import { copyText } from '../lib/export';
import { buildEmbedCode } from '../lib/embed';
import { useDialogFocus } from '../lib/useDialogFocus';
import { Close, Copy, Check } from './icons';

interface Props {
  open: boolean;
  url: string | null;
  error: string | null;
  formatLabel: string;
  diagramName: string | null;
  onClose: () => void;
  onCopied: (message: string) => void;
}

export function ShareDialog({ open, url, error, formatLabel, diagramName, onClose, onCopied }: Props) {
  const [copied, setCopied] = useState<'link' | 'embed' | null>(null);
  const [copyFailed, setCopyFailed] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocus(open, dialogRef);

  useEffect(() => {
    if (!open) {
      setCopied(null);
      setCopyFailed(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const embed = url ? buildEmbedCode(url, { diagramName, formatLabel }) : '';

  const copyLink = async () => {
    if (!url) return;
    try {
      await copyText(url);
      setCopied('link');
      setCopyFailed(false);
      onCopied('Share link copied');
    } catch {
      setCopyFailed(true);
    }
  };

  const copyEmbed = async () => {
    if (!embed) return;
    try {
      await copyText(embed);
      setCopied('embed');
      setCopyFailed(false);
      onCopied('Embed code copied');
    } catch {
      setCopyFailed(true);
    }
  };

  const long = (url?.length ?? 0) > 7000;

  return (
    <div className="scrim" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-title"
        ref={dialogRef}
        tabIndex={-1}
      >
        <div className="dialog-head">
          <h2 id="share-title">Share this {formatLabel.toLowerCase()} diagram</h2>
          <span className="spacer" />
          <button type="button" className="btn icon ghost" onClick={onClose} aria-label="Close">
            <Close />
          </button>
        </div>

        <div className="dialog-body">
          <p>
            The whole diagram travels inside the link — there is no server copy and no account. Anyone with the link can read the
            source, so treat it like a gist.
          </p>

          <label className="field-label" htmlFor="share-link">
            Link
          </label>
          <div className="field">
            <input
              id="share-link"
              readOnly
              value={url ?? (error ? 'No link' : 'Building link…')}
              onFocus={(event) => event.currentTarget.select()}
            />
            <button type="button" className="btn" onClick={copyLink} disabled={!url}>
              {copied === 'link' ? <Check /> : <Copy />}
              Copy
            </button>
          </div>
          {error && (
            <div className="hint-line" role="alert">
              {error}
            </div>
          )}
          {long && (
            <div className="hint-line">
              This link is long ({(url?.length ?? 0).toLocaleString()} characters). Some chat apps truncate or reject long
              URLs; export an SVG or PNG when the receiving service cannot take the link.
            </div>
          )}

          <label className="field-label" htmlFor="share-embed">
            Embed
          </label>
          <div className="field">
            <textarea id="share-embed" readOnly value={embed} onFocus={(event) => event.currentTarget.select()} />
            <button type="button" className="btn" onClick={copyEmbed} disabled={!url}>
              {copied === 'embed' ? <Check /> : <Copy />}
              Copy
            </button>
          </div>
          <div className="hint-line">
            The embed opens the same link in the read-only view: no editor, no referrer. It stays in sync with the diagram,
            not with your edits.
          </div>
          {copyFailed && (
            <div className="hint-line" role="alert">
              The clipboard was blocked. Select the text above and copy it manually.
            </div>
          )}
        </div>

        <div className="dialog-foot">
          <span className="hint-line" style={{ marginTop: 0 }}>
            Nothing is stored until you save it in this browser.
          </span>
          <span className="spacer" />
          <button type="button" className="btn primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
