import { useEffect, useState } from 'react';
import { Close } from './icons';

interface Props {
  open: boolean;
  theme: 'dark' | 'light';
  plantumlServer: string;
  onTheme: (theme: 'dark' | 'light') => void;
  onPlantumlServer: (value: string) => void;
  onClose: () => void;
}

const SHORTCUTS: Array<[string, string]> = [
  ['Ctrl / Cmd + Enter', 'Draw again now'],
  ['Ctrl / Cmd + S', 'Save to this browser'],
  ['Ctrl / Cmd + Shift + C', 'Copy share link'],
  ['Ctrl / Cmd + B', 'Show or hide the side panel'],
  ['Ctrl / Cmd + 0', 'Fit the drawing to the sheet'],
  ['Ctrl / Cmd + Plus / Minus', 'Zoom the drawing'],
];

export function SettingsDialog({ open, theme, plantumlServer, onTheme, onPlantumlServer, onClose }: Props) {
  const [server, setServer] = useState(plantumlServer);

  useEffect(() => {
    if (open) setServer(plantumlServer);
  }, [open, plantumlServer]);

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
    <div className="scrim" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <div className="dialog-head">
          <h2 id="settings-title">Settings</h2>
          <span className="spacer" />
          <button type="button" className="btn icon ghost" onClick={onClose} aria-label="Close">
            <Close />
          </button>
        </div>

        <div className="dialog-body">
          <div className="form-row">
            <div className="grow">
              <div className="title">Appearance</div>
              <div className="sub">The sheet stays paper-coloured in both.</div>
            </div>
            <div className="segmented" role="group" aria-label="Appearance">
              <button type="button" data-active={theme === 'dark'} onClick={() => onTheme('dark')}>
                Dark bench
              </button>
              <button type="button" data-active={theme === 'light'} onClick={() => onTheme('light')}>
                Light bench
              </button>
            </div>
          </div>

          <div className="form-row" style={{ alignItems: 'flex-start', flexDirection: 'column' }}>
            <div className="title">PlantUML service</div>
            <div className="sub">
              PlantUML has no browser build. Diagrams in that format are sent to this server and the drawing comes back as SVG.
              Mermaid, Graphviz, and every derived format are drawn locally.
            </div>
            <div className="field" style={{ width: '100%', marginTop: 8 }}>
              <input
                aria-label="PlantUML server URL"
                value={server}
                onChange={(event) => setServer(event.target.value)}
                onBlur={() => onPlantumlServer(server.trim() || 'https://www.plantuml.com/plantuml')}
                spellCheck={false}
              />
              <button type="button" className="btn" onClick={() => onPlantumlServer(server.trim() || 'https://www.plantuml.com/plantuml')}>
                Apply
              </button>
            </div>
            <div className="hint-line">
              Default is the public server at plantuml.com. Point this at your own instance if the source is confidential.
            </div>
          </div>

          <div className="form-row" style={{ alignItems: 'flex-start', flexDirection: 'column' }}>
            <div className="title">Keyboard</div>
            <div style={{ width: '100%', marginTop: 6 }}>
              {SHORTCUTS.map(([keys, action]) => (
                <div key={keys} style={{ display: 'flex', justifyContent: 'space-between', gap: 16, padding: '3px 0' }}>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-2)' }}>{keys}</span>
                  <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>{action}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="dialog-foot">
          <span className="hint-line" style={{ marginTop: 0 }}>
            Settings are stored in this browser only.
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
