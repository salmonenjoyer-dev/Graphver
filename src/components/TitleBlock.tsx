import type { FormatId, RenderedDiagram } from '../lib/types';
import { FORMATS } from '../lib/formats';
import type { RenderError } from '../lib/engines';

interface Props {
  docName: string | null;
  format: FormatId;
  rendered: RenderedDiagram | null;
  rendering: boolean;
  error: RenderError | null;
  blocked: boolean;
  serverHost: string | null;
  current: boolean;
}

function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

/**
 * The Content cell is a true count or an em dash. Several formats report no
 * shapes (sequence diagrams, mind maps), and inventing a number there would be
 * worse than admitting the count is unknown.
 */
function contentLabel(format: FormatId, rendered: RenderedDiagram | null): string {
  if (!rendered) return '—';
  const { nodes, edges } = rendered;
  if (nodes === 0 && edges === 0) return '—';

  const derived = FORMATS[format]?.derived;
  if (derived === 'erd') {
    const tables = plural(nodes, 'table', 'tables');
    return edges > 0 ? `${tables}, ${plural(edges, 'relation', 'relations')}` : tables;
  }
  if (derived === 'class') {
    const classes = plural(nodes, 'class', 'classes');
    return edges > 0 ? `${classes}, ${plural(edges, 'relation', 'relations')}` : classes;
  }
  if (derived === 'tree') return plural(nodes, 'node', 'nodes');
  if (derived === 'mindmap') return plural(nodes, 'topic', 'topics');

  const shapes = nodes > 0 ? plural(nodes, 'shape', 'shapes') : '';
  const links = edges > 0 ? plural(edges, 'link', 'links') : '';
  return [shapes, links].filter(Boolean).join(', ');
}

function renderLabel(
  rendered: RenderedDiagram | null,
  rendering: boolean,
  error: RenderError | null,
  blocked: boolean,
  serverHost: string | null,
  current: boolean,
): string {
  if (blocked) return 'not sent';
  if (error) return 'not drawn';
  if (rendering) return 'drawing…';
  if (!rendered) return '—';
  // A retained drawing from another server (or before a format change) must not
  // be signed with the new server's host and the old render's latency.
  if (!current) return '—';
  const provenance = rendered.engine === 'server' ? (serverHost ?? 'server') : 'Local';
  return `${provenance}, ${rendered.ms} ms`;
}

export function TitleBlock({ docName, format, rendered, rendering, error, blocked, serverHost, current }: Props) {
  const engine = rendered?.engine ?? 'local';
  return (
    <footer className="titleblock" aria-label="Drawing title block">
      <div className="tb-cell tb-title">
        <span className="tb-key">Drawing</span>
        <span className="tb-title-name">{docName?.trim() || 'Untitled drawing'}</span>
      </div>
      <div className="tb-cell">
        <span className="tb-key">Format</span>
        <span className="tb-val">{FORMATS[format].label}</span>
      </div>
      <div className="tb-cell tb-content">
        <span className="tb-key">Content</span>
        <span className="tb-val">{contentLabel(format, rendered)}</span>
      </div>
      <div className="tb-cell tb-render">
        <span className="tb-key">Render</span>
        <span className="tb-val">
          {rendered && current && !error && !blocked && (
            <i className="tb-dot" data-engine={engine} aria-hidden="true" />
          )}
          {renderLabel(rendered, rendering, error, blocked, serverHost, current)}
        </span>
      </div>
    </footer>
  );
}
