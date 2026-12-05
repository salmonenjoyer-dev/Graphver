import { useEffect, useRef, useState } from 'react';
import { FORMATS, FORMAT_ORDER } from '../lib/formats';
import {
  isNavigationKey,
  nextEnabledIndex,
  nextTypeAheadState,
  typeAheadIndex,
  type TypeAheadState,
} from '../lib/menuKeyboard';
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
 * all twelve formats in two columns, grouped, each with its engine badge.
 *
 * Focus model: the trigger owns focus until the sheet opens, then focus roves
 * across the options (each `tabIndex={-1}`), and every dismissal returns focus
 * to the trigger. Tab is the exception; it returns focus to the trigger and
 * then lets the browser continue to the next control, which is what the APG
 * listbox pattern asks for.
 *
 * Keys: Enter/Space choose the focused format, Up/Down (and Left/Right in the
 * two-column grid) move and wrap, Home/End jump, Escape closes, Tab leaves.
 * Printable characters type-ahead by label; repeated initials cycle matches.
 */
export function FormatMenu({ value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [focused, setFocused] = useState<FormatId>(value);
  const typeAhead = useRef<TypeAheadState | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef(new Map<FormatId, HTMLButtonElement>());

  const close = (restoreFocus: boolean) => {
    typeAhead.current = null;
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    setFocused(value);
    typeAhead.current = null;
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

  /** The option the user is on right now, not the selected format. */
  const focusedIndex = () => {
    const inDom = options.findIndex((id) => optionRefs.current.get(id) === document.activeElement);
    return inDom === -1 ? options.indexOf(focused) : inDom;
  };

  const focusOption = (id: FormatId) => {
    setFocused(id);
    optionRefs.current.get(id)?.focus();
  };

  const choose = (id: FormatId) => {
    onChange(id);
    close(true);
  };

  const onSheetKey = (event: React.KeyboardEvent<HTMLDivElement>) => {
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

    const index = focusedIndex();
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (index !== -1) choose(options[index]);
      return;
    }
    if (isNavigationKey(event.key)) {
      event.preventDefault();
      const next = nextEnabledIndex(options.map(() => true), index, event.key);
      if (next !== null) focusOption(options[next]);
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    const search = nextTypeAheadState(typeAhead.current, event.key, Date.now());
    if (!search) return;
    typeAhead.current = search;
    event.preventDefault();
    const next = typeAheadIndex(options.map((id) => FORMATS[id].label), search.query, index);
    if (next !== null) focusOption(options[next]);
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
          onKeyDown={onSheetKey}
          onBlur={(event) => {
            if (!ref.current?.contains(event.relatedTarget as Node | null)) setOpen(false);
          }}
          tabIndex={-1}
        >
          {groups.map(({ group, ids }) => (
            <div className="fs-group" key={group} role="group" aria-labelledby={`format-group-${group}`}>
              <div className="fs-group-label" id={`format-group-${group}`}>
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
                    onClick={() => choose(id)}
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
