interface Props {
  /** When the recovered edit was made, or null when there is nothing recovered. */
  recoveredAt: number | null;
  /** This browser refused the recovery write. */
  refused: boolean;
  /** Another tab stored a newer draft, so this tab's older edit was left out. */
  conflict: boolean;
}

/**
 * Recovery state belongs beside the bench, not in a toast: a refusal or a
 * recovered document has to stay readable for as long as it is true.
 */
export function RecoveryNotice({ recoveredAt, refused, conflict }: Props) {
  return (
    <div className="recovery">
      {refused && (
        <p className="recovery-note" data-kind="refused" role="alert">
          <span className="recovery-lamp" aria-hidden="true" />
          This browser refused to store the recovery draft. Your source stays in this tab, but it will not survive
          closing it.
        </p>
      )}
      {recoveredAt !== null && (
        <p className="recovery-note" data-kind="recovered" role="status">
          <span className="recovery-lamp" aria-hidden="true" />
          Recovered unsaved changes from {new Date(recoveredAt).toLocaleString()}. Save to keep them in this browser.
        </p>
      )}
      {conflict && (
        <p className="recovery-note" data-kind="conflict" role="alert">
          <span className="recovery-lamp" aria-hidden="true" />
          Another tab has a newer recovery draft, so this tab's older edit was not stored. Nothing typed here was
          lost; keep editing to make this tab the newest copy.
        </p>
      )}
    </div>
  );
}
