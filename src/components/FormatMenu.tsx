import { useEffect, useRef, useState } from 'react';
import { FORMATS, FORMAT_ORDER } from '../lib/formats';
import type { FormatId } from '../lib/types';
import { Caret } from './icons';

interface Props {
  value: FormatId;
  onChange: (format: FormatId) => void;
}

export function FormatMenu({ value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const groups = new Map<string, FormatId[]>();
  for (const id of FORMAT_ORDER) {
    const group = FORMATS[id].group;
    const list = groups.get(group) ?? [];
    list.push(id);
    groups.set(group, list);
  }

  return (
    <div className="fmt-picker" ref={ref}>
      <button
        type="button"
        className="fmt-button"
        aria-haspopup="listbox"
        aria-expanded={open}
        ref={triggerRef}
        onClick={() => setOpen((previous) => !previous)}
      >
        <span className="dot" aria-hidden />
        {FORMATS[value].label}
        <Caret className="caret" />
      </button>

      {open && (
        <div className="menu" role="listbox" aria-label="Input format">
          {[...groups.entries()].map(([group, ids]) => (
            <div key={group}>
              <div className="menu-group">{group}</div>
              {ids.map((id) => (
                <button
                  key={id}
                  type="button"
                  role="option"
                  aria-selected={id === value}
                  className="menu-item"
                  data-active={id === value}
                  onClick={() => {
                    onChange(id);
                    setOpen(false);
                    triggerRef.current?.focus();
                  }}
                >
                  <span className="label">{FORMATS[id].label}</span>
                  <span className="hint">{FORMATS[id].hint}</span>
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
