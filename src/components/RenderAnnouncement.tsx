interface Props {
  /** The sentence for the latest completed or failed render; null while silent. */
  message: string | null;
}

/**
 * The only live region render feedback may use. It is mounted for the life of
 * the app, polite and atomic, so a screen reader hears one whole sentence when
 * a render lands instead of a stream of transient status changes.
 */
export function RenderAnnouncement({ message }: Props) {
  return (
    <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">
      {message ?? ''}
    </span>
  );
}
