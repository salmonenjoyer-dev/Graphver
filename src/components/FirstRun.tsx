import { Close } from './icons';

interface Props {
  onStartExample: () => void;
  onBrowseExamples: () => void;
  onDismiss: () => void;
}

/**
 * First-run guidance lives above the bench as one more notice, not as a tour:
 * the editor and the drawing stay usable while it is shown, and Dismiss is the
 * only way it disappears. It is remembered locally by the caller; nothing here
 * talks to storage and nothing is sent anywhere.
 */
export function FirstRun({ onStartExample, onBrowseExamples, onDismiss }: Props) {
  return (
    <section className="firstrun" aria-labelledby="firstrun-title" data-first-run>
      <span className="firstrun-lamp" aria-hidden="true" />
      <div className="firstrun-copy">
        <h2 className="firstrun-title" id="firstrun-title">
          Make your first drawing
        </h2>
        <ol className="firstrun-tasks">
          <li>
            <strong>Edit a labelled node.</strong>{' '}
            <span className="firstrun-task-detail">Change the words inside [brackets] in the source.</span>
          </li>
          <li>
            <strong>Break it, then fix it.</strong>{' '}
            <span className="firstrun-task-detail">
              Delete a bracket; the error card names the line, and Go to line takes you there.
            </span>
          </li>
          <li>
            <strong>Share or export.</strong>{' '}
            <span className="firstrun-task-detail">Share makes a link; Export saves an SVG or PNG.</span>
          </li>
        </ol>
      </div>
      <div className="firstrun-actions">
        <button type="button" className="outline" onClick={onStartExample}>
          Open a labelled example
        </button>
        <button type="button" className="ghost" onClick={onBrowseExamples}>
          Browse examples
        </button>
        <button
          type="button"
          className="ghost firstrun-dismiss"
          onClick={onDismiss}
          aria-label="Dismiss first-run guidance"
          title="Dismiss first-run guidance"
        >
          <Close />
          <span className="lbl">Dismiss</span>
        </button>
      </div>
    </section>
  );
}
