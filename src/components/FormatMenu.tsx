import { useEffect, useRef, useState } from 'react';
import { FORMATS, FORMAT_ORDER } from '../lib/formats';
import type { FormatId } from '../lib/types';
import { Caret } from './icons';

interface Props {
  value: FormatId;
  onChange: (format: FormatId) => void;
}

const GROUP_ORDER = ['Diagrams', 'Data', 'Schemas', 'Code'] as const;

function engineBadge(id: FormatId): 'browser' | 'server' {
  return FORMATS[id].engine === 'plantuml' ? 'server' : 'browser';
}

/**
 * The format control lives in the source pane it governs. It opens a sheet with
 * all twelve formats in two columns, grouped, each with its engine badge; the
 * listbox keeps full keyboard semantics (arrows, Home/End, Escape).
 */
export function FormatMenu({ value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [focused, setFocused] = useState<FormatId>(value);
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef(new Map<FormatId, HTMLButtonElement>());

  const close = (restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    setFocused(value);
    optionRefs.current.get(value)?.focus();
    const onPointer = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    return () => document.removeEventListener('mousedown', onPointer);
  }, [open, value]);

  const groups = GROUP_ORDER.map((group) => ({
    group,
    ids: FORMAT_ORDER.filter((id) => FORMATS[id].group === group),
  })).filter((entry) => entry.ids.length > 0);

  const options = groups.flatMap((entry) => entry.ids);

  const onSheetKey = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
      return;
    }
    if (event.key === 'Tab') {
      event.preventDefault();
      close(true);
      return;
    }
    const index = options.indexOf(focused);
    const move = (next: number) => {
      event.preventDefault();
      const target = options[(next + options.length) % options.length];
      setFocused(target);
      optionRefs.current.get(target)?.focus();
    };
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') move(index + 1);
    else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') move(index - 1);
    else if (event.key === 'Home') move(0);
    else if (event.key === 'End') move(options.length - 1);
  };

  return (
    <div className="fmt-picker" ref={ref}>
      <button
        type="button"
        className="fmt-button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? 'format-sheet' : undefined}
        ref={triggerRef}
        onClick={() => setOpen((previous) => !previous)}
      >
        <span className="fmt-dot" aria-hidden="true" />
        {FORMATS[value].label}
        <Caret className="caret" />
      </button>

      {open && (
        <div
          className="format-sheet"
          id="format-sheet"
          role="listbox"
          aria-label="Input format"
          ref={sheetRef}
          onKeyDown={onSheetKey}
          onBlur={(event) => {
            if (!ref.current?.contains(event.relatedTarget as Node | null)) setOpen(false);
          }}
          tabIndex={-1}
        >
          {groups.map(({ group, ids }) => (
            <div className="fs-group" key={group}>
              <div className="fs-group-label" role="presentation">
                {group}
              </div>
              <div className="fs-group-items">
                {ids.map((id) => (
                  <button
                    key={id}
                    type="button"
                    role="option"
                    aria-selected={id === value}
                    className="menu-item"
                    data-active={id === value}
                    tabIndex={-1}
                    ref={(node) => {
                      if (node) optionRefs.current.set(id, node);
                      else optionRefs.current.delete(id);
                    }}
                    onFocus={() => setFocused(id)}
                    onClick={() => {
                      onChange(id);
                      close(true);
                    }}
                  >
                    <span className="label">{FORMATS[id].label}</span>
                    <span className="fs-badge" data-engine={engineBadge(id)}>
                      {engineBadge(id)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
