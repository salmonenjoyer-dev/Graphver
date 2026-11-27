import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { sanitizeSvg } from '../lib/sanitize';

interface Props {
  svg: string;
  zoom: number;
}

function readViewBox(svg: string): { width: number; height: number } {
  const viewBox = svg.match(/viewBox="([-\d.]+)\s+([-\d.]+)\s+([\d.]+)\s+([\d.]+)"/i);
  if (viewBox) {
    const width = Number(viewBox[3]);
    const height = Number(viewBox[4]);
    if (width > 0 && height > 0) return { width, height };
  }
  const width = Number(svg.match(/<svg[^>]*\swidth="([\d.]+)/i)?.[1] ?? 0);
  const height = Number(svg.match(/<svg[^>]*\sheight="([\d.]+)/i)?.[1] ?? 0);
  if (width > 0 && height > 0) return { width, height };
  return { width: 900, height: 600 };
}

/**
 * Fit the drawing to the sheet. The SVG keeps its own aspect ratio; the frame is
 * sized in pixels so nothing stretches and nothing overflows the paper.
 */
/** Drop the root width/height/style so the frame decides the size. */
function displaySvg(svg: string): string {
  return svg.replace(/<svg([^>]*)>/i, (_match, attrs: string) => {
    const hasViewBox = /\sviewBox\s*=/i.test(attrs);
    const width = attrs.match(/\swidth="([\d.]+)"/i)?.[1];
    const height = attrs.match(/\sheight="([\d.]+)"/i)?.[1];
    const cleaned = attrs.replace(/\s(?:width|height|style)="[^"]*"/gi, '');
    // Sizing the shadow SVG to 100% needs a viewBox to scale into; lock in the
    // original pixel size before dropping width/height.
    const viewBox = !hasViewBox && width && height ? ` viewBox="0 0 ${width} ${height}"` : '';
    return `<svg${cleaned}${viewBox} preserveAspectRatio="xMidYMid meet">`;
  });
}

/**
 * Renderer output can contain a <style> block. Put the drawing in a shadow root
 * so those rules cannot restyle the editor or the rest of the page.
 */
const SHADOW_STYLE = `
:host { display: block; width: 100%; height: 100%; }
svg { display: block; width: 100%; height: 100%; }
`;

export function DiagramFrame({ svg, zoom }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const natural = useMemo(() => readViewBox(svg), [svg]);
  const markup = useMemo(() => sanitizeSvg(displaySvg(svg)), [svg]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const observer = new ResizeObserver((entries) => {
      const box = entries[0]?.contentRect;
      if (box) setSize({ width: box.width, height: box.height });
    });
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const shadow = frame.shadowRoot ?? frame.attachShadow({ mode: 'open' });
    shadow.innerHTML = `<style>${SHADOW_STYLE}</style>${markup}`;
    frame.dataset.rendered = 'true';
  }, [markup]);

  const fit = Math.min(
    size.width > 0 ? size.width / natural.width : 1,
    size.height > 0 ? size.height / natural.height : 1,
  );
  // Big diagrams shrink to fit the paper; small ones stop growing at 1.35x.
  const scale = Math.min(fit, 1.35) * zoom;

  return (
    <div className="diagram-frame-host" ref={hostRef}>
      <div
        className="diagram-frame"
        ref={frameRef}
        style={{ width: natural.width * scale, height: natural.height * scale }}
      />
    </div>
  );
}
