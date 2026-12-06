import { useEffect, useRef, useState } from 'react';
import { FORMATS, FORMAT_ORDER } from '../lib/formats';
import { nextEnabledIndex } from '../lib/menuKeyboard';
import { Caret, Copy, Download, ImageIcon, Panels } from './icons';

const SOURCE_FILE_ACCEPT = FORMAT_ORDER.flatMap((format) => FORMATS[format].extensions).join(',');

interface Props {
  disabled: boolean;
  /** The filename a source download will carry. */
  sourceName?: string;
  onCopyImage: () => void;
  onExportSvg: () => void;
  onExportPng: () => void;
  /** Omitted by the read-only share view, which has no bench to open into. */
  onOpenSource?: (file: File) => void;
  onDownloadSource?: () => void;
}

/**
 * One place for every file action: open a source, download the source, copy as
 * PNG, download SVG, download PNG. The source actions never depend on a render:
 * they work while the preview is empty, failing or still drawing.
 *
 * Focus model: the trigger owns focus while the menu is closed, focus roves
 * over the enabled items while it is open (each `tabIndex={-1}`), and every
 * dismissal returns focus to the trigger. Tab returns focus to the trigger and
 * then lets the browser continue the tab sequence, as the APG menu pattern
 * asks.
 *
 * Keys: Enter/Space activate the focused item, Up/Down move and wrap, Home/End
 * jump, Escape closes, Tab leaves. Type-ahead is not needed for five items.
 */
export function ExportMenu({
  disabled,
  sourceName,
  onCopyImage,
  onExportSvg,
  onExportPng,
  onOpenSource,
  onDownloadSource,
}: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const firstItemRef = useRef<HTMLButtonElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const close = (restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    if (firstItemRef.current && !firstItemRef.current.disabled) firstItemRef.current.focus();
    else menuRef.current?.focus();
    const onPointer = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    return () => document.removeEventListener('mousedown', onPointer);
  }, [open]);

  const menuItems = () => Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('.export-item') ?? []);

  const onMenuKey = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
      return;
    }
    if (event.key === 'Tab') {
      // Close first so the browser continues the tab sequence from the trigger.
      close(true);
      return;
    }

    const key = event.key;
    if (key !== 'ArrowDown' && key !== 'ArrowUp' && key !== 'Home' && key !== 'End') return;
    event.preventDefault();
    const items = menuItems();
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = nextEnabledIndex(
      items.map((item) => !item.disabled),
      current,
      key,
    );
    if (next !== null) items[next].focus();
  };

  const run = (action: () => void) => {
    close(true);
    action();
  };

  return (
    <div className="export-picker" ref={ref}>
      <button
        type="button"
        className="outline export-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? 'export-menu' : undefined}
        ref={triggerRef}
        onClick={() => setOpen((previous) => !previous)}
        title="Export the drawing, or open and save its source"
      >
        <Download />
        <span className="lbl">Export</span>
        <Caret className="caret" />
      </button>

      {onOpenSource && (
        <input
          ref={fileRef}
          type="file"
          accept={SOURCE_FILE_ACCEPT}
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            // Clear first so picking the same file twice still counts as a choice.
            event.target.value = '';
            if (file) onOpenSource(file);
          }}
        />
      )}

      {open && (
        <div
          className="export-menu"
          id="export-menu"
          role="menu"
          aria-label="Export and source files"
          ref={menuRef}
          tabIndex={-1}
          onKeyDown={onMenuKey}
          onBlur={(event) => {
            if (!ref.current?.contains(event.relatedTarget as Node | null)) setOpen(false);
          }}
        >
          <button
            type="button"
            role="menuitem"
            className="export-item"
            tabIndex={-1}
            disabled={disabled}
            title="Copy image"
            ref={firstItemRef}
            onClick={() => run(onCopyImage)}
          >
            <Copy />
            <span>Copy image</span>
            <span className="export-hint">PNG to clipboard</span>
          </button>
          <button type="button" role="menuitem" className="export-item" tabIndex={-1} disabled={disabled} title="Download SVG" onClick={() => run(onExportSvg)}>
            <Download />
            <span>SVG</span>
            <span className="export-hint">vector file</span>
          </button>
          <button type="button" role="menuitem" className="export-item" tabIndex={-1} disabled={disabled} title="Download PNG" onClick={() => run(onExportPng)}>
            <ImageIcon />
            <span>PNG</span>
            <span className="export-hint">pixel file</span>
          </button>
          {(onOpenSource || onDownloadSource) && <div className="export-sep" role="separator" />}
          {onOpenSource && (
            <button
              type="button"
              role="menuitem"
              className="export-item"
              tabIndex={-1}
              title="Open a source file from this computer"
              onClick={() => {
                close(true);
                fileRef.current?.click();
              }}
            >
              <Panels />
              <span>Open source…</span>
              <span className="export-hint">from disk</span>
            </button>
          )}
          {onDownloadSource && (
            <button
              type="button"
              role="menuitem"
              className="export-item"
              tabIndex={-1}
              title="Download the source file"
              onClick={() => run(onDownloadSource)}
            >
              <Download />
              <span>Download source</span>
              <span className="export-hint" title={sourceName}>
                {sourceName ?? 'source text'}
              </span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
