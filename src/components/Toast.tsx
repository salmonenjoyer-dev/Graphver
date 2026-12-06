interface Props {
  /** The transient confirmation or failure message. */
  message: string;
}

/**
 * Transient visual feedback. Render feedback owns the only polite live region,
 * so a toast is deliberately not a status and never competes with the sheet.
 */
export function Toast({ message }: Props) {
  return (
    <div className="toast">
      <span className="toast-lamp" aria-hidden="true" />
      {message}
    </div>
  );
}
