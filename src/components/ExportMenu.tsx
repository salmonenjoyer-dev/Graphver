import { useEffect, useRef, useState } from 'react';
import { Caret, Copy, Download, ImageIcon } from './icons';

interface Props {
  disabled: boolean;
  onCopyImage: () => void;
  onExportSvg: () => void;
  onExportPng: () => void;
}

/** One place for every export: copy as PNG, download SVG, download PNG. */
export function ExportMenu({ disabled, onCopyImage, onExportSvg, onExportPng }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const firstItemRef = useRef<HTMLButtonElement>(null);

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

  const onMenuKey = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const items = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>('.export-item:not(:disabled)') ?? []);
      if (items.length === 0) return;
      const current = items.indexOf(document.activeElement as HTMLButtonElement);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      items[(current + step + items.length) % items.length].focus();
    }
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
        title="Export the drawing"
      >
        <Download />
        <span className="lbl">Export</span>
        <Caret className="caret" />
      </button>

      {open && (
        <div
          className="export-menu"
          id="export-menu"
          role="menu"
          aria-label="Export"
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
            disabled={disabled}
            title="Copy image"
            ref={firstItemRef}
            onClick={() => run(onCopyImage)}
          >
            <Copy />
            <span>Copy image</span>
            <span className="export-hint">PNG to clipboard</span>
          </button>
          <button type="button" role="menuitem" className="export-item" disabled={disabled} title="Download SVG" onClick={() => run(onExportSvg)}>
            <Download />
            <span>SVG</span>
            <span className="export-hint">vector file</span>
          </button>
          <button type="button" role="menuitem" className="export-item" disabled={disabled} title="Download PNG" onClick={() => run(onExportPng)}>
            <ImageIcon />
            <span>PNG</span>
            <span className="export-hint">pixel file</span>
          </button>
        </div>
      )}
    </div>
  );
}
