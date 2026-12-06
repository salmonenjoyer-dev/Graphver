import { useState } from 'react';
import type { DiagramAccessibility } from '../lib/types';

interface Props {
  description: string;
  descriptionSource: DiagramAccessibility['descriptionSource'];
  source: string;
  /** The read-only share starts with the description open; the studio leaves it closed. */
  defaultOpen?: boolean;
}

/**
 * The long text alternative and the source travel with the drawing, not inside
 * an aria-describedby attribute: structured content is flattened through ARIA,
 * so assistive technology and sighted keyboard users get the same disclosure.
 */
export function DiagramDescription({ description, descriptionSource, source, defaultOpen = false }: Props) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <details className="diagram-alt" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="diagram-alt-summary">
        <span className="diagram-alt-caret" aria-hidden="true" />
        Description and source
      </summary>
      <div className="diagram-alt-body">
        <p className="diagram-alt-desc">{description}</p>
        <p className="diagram-alt-origin">
          {descriptionSource === 'author' ? 'From the diagram author' : 'Graphver summary of the drawing'}
        </p>
        <pre className="diagram-alt-source" tabIndex={0} aria-label="Diagram source">
          <code>{source}</code>
        </pre>
      </div>
    </details>
  );
}
