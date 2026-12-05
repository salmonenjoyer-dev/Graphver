function svgSize(svg: string): { width: number; height: number } {
  const widthAttr = svg.match(/<svg[^>]*\swidth="([\d.]+)(?:px|pt)?"/i);
  const heightAttr = svg.match(/<svg[^>]*\sheight="([\d.]+)(?:px|pt)?"/i);
  if (widthAttr && heightAttr) {
    return { width: Number(widthAttr[1]), height: Number(heightAttr[1]) };
  }
  const viewBox = svg.match(/viewBox="([-\d.]+)\s+([-\d.]+)\s+([\d.]+)\s+([\d.]+)"/i);
  if (viewBox) {
    return { width: Number(viewBox[3]), height: Number(viewBox[4]) };
  }
  return { width: 1200, height: 800 };
}

function readPixels(value: string | null): number | null {
  const match = value?.match(/^\s*([\d.]+)\s*(?:px|pt)?\s*$/i);
  const number = match ? Number(match[1]) : Number.NaN;
  return Number.isFinite(number) && number > 0 ? number : null;
}

/** Prepare the SVG for a file: keep its semantics, add explicit pixel size. */
export function normalizeSvg(svg: string): string {
  const { width, height } = svgSize(svg);
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const root = doc.documentElement;
  if (!root || root.tagName === 'parsererror') return svg;

  if (readPixels(root.getAttribute('width')) === null) root.setAttribute('width', String(Math.ceil(width)));
  if (readPixels(root.getAttribute('height')) === null) root.setAttribute('height', String(Math.ceil(height)));
  if (!root.getAttribute('xmlns')) root.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  return new XMLSerializer().serializeToString(root);
}

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function downloadSvg(svg: string, filename: string): void {
  triggerDownload(new Blob([normalizeSvg(svg)], { type: 'image/svg+xml;charset=utf-8' }), `${filename}.svg`);
}

export async function svgToPngBlob(svg: string, scale = 2): Promise<Blob> {
  const source = normalizeSvg(svg);
  const { width, height } = svgSize(source);
  const image = new Image();
  image.decoding = 'async';

  await new Promise<void>((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([source], { type: 'image/svg+xml;charset=utf-8' }));
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve();
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('The drawing could not be turned into an image.'));
    };
    image.src = url;
  });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser has no canvas support.');
  context.fillStyle = '#FAFAF4';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('The PNG could not be encoded.');
  return blob;
}

export async function downloadPng(svg: string, filename: string): Promise<void> {
  const blob = await svgToPngBlob(svg);
  triggerDownload(blob, `${filename}.png`);
}

export async function copyPng(svg: string): Promise<void> {
  if (!navigator.clipboard || typeof ClipboardItem === 'undefined') {
    throw new Error('This browser cannot copy images to the clipboard. Use PNG instead.');
  }
  // Pass the promise itself so clipboard.write is called within the user gesture.
  const png = svgToPngBlob(svg);
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
}

export async function copyText(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      /* permissions can deny the async clipboard; try the old command */
    }
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  const copied = document.execCommand('copy');
  area.remove();
  if (!copied) throw new Error('The browser blocked the clipboard.');
}
