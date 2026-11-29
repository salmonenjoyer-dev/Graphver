import { useEffect, useRef } from 'react';
import { useDialogFocus } from '../lib/useDialogFocus';
import { Close, Share } from './icons';

interface Props {
  open: boolean;
  server: string;
  onApprove: () => void;
  onCancel: () => void;
}

export function RemoteRenderDialog({ open, server, onApprove, onCancel }: Props) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const host = (() => {
    try {
      return new URL(server).host;
    } catch {
      return server;
    }
  })();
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
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="remote-title"
        aria-describedby="remote-copy"
        ref={dialogRef}
        tabIndex={-1}
      >
        <div className="dialog-head">
          <h2 id="remote-title">Send this diagram to a PlantUML server?</h2>
          <span className="spacer" />
          <button type="button" className="btn icon ghost" onClick={onCancel} aria-label="Close">
            <Close />
          </button>
        </div>

        <div className="dialog-body">
          <p id="remote-copy">
            The full source of this diagram is sent to <strong>{host}</strong>, which returns an SVG drawing. Nothing
            leaves your browser until you approve this server.
          </p>
          <div className="field">
            <code style={{ wordBreak: 'break-all' }}>{server}</code>
          </div>
          <p className="hint-line" style={{ marginTop: 12 }}>
            Only approve a server you trust, especially for confidential diagrams. The public default at plantuml.com is
            a shared service. You can change the server in Settings.
          </p>
        </div>

        <div className="dialog-foot">
          <span className="hint-line" style={{ marginTop: 0 }}>
            Mermaid, Graphviz and all derived formats never leave this browser.
          </span>
          <span className="spacer" />
          <button type="button" className="btn" onClick={onCancel}>
            Not now
          </button>
          <button type="button" className="btn primary" onClick={onApprove}>
            <Share />
            Send diagram
          </button>
        </div>
      </div>
    </div>
  );
}
