import { useEffect, useMemo, useRef, useState } from 'react';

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
    const cleaned = attrs.replace(/\s(?:width|height|style)="[^"]*"/gi, '');
    return `<svg${cleaned} preserveAspectRatio="xMidYMid meet">`;
  });
}

export function DiagramFrame({ svg, zoom }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const natural = useMemo(() => readViewBox(svg), [svg]);
  const markup = useMemo(() => displaySvg(svg), [svg]);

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

  const fit = Math.min(
    size.width > 0 ? size.width / natural.width : 1,
    size.height > 0 ? size.height / natural.height : 1,
  );
  // Big diagrams shrink to fit the paper; small ones stop growing at 1.35x.
  const scale = Math.min(Math.max(fit, 0.15), 1.35) * zoom;

  return (
    <div className="diagram-frame-host" ref={hostRef}>
      <div
        className="diagram-frame"
        style={{ width: natural.width * scale, height: natural.height * scale }}
        dangerouslySetInnerHTML={{ __html: markup }}
      />
    </div>
  );
}
