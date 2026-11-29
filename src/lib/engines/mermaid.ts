import mermaid from 'mermaid';

let counter = 0;
let configured = false;

/**
 * The sheet is neutral vellum (never cream), so exported SVGs carry no bench
 * tint. Node fills are white; ink and lines are the sheet's own neutral greys.
 */
const PAPER = {
  background: '#FAFAF4',
  primaryColor: '#FFFFFF',
  primaryTextColor: '#131917',
  primaryBorderColor: '#2B3733',
  secondaryColor: '#F1F1E8',
  tertiaryColor: '#FFFFFF',
  lineColor: '#5B6761',
  textColor: '#131917',
  mainBkg: '#FFFFFF',
  nodeBorder: '#2B3733',
  clusterBkg: '#F1F1E8',
  clusterBorder: '#D7D9CB',
  edgeLabelBackground: '#FAFAF4',
  titleColor: '#131917',
  actorBkg: '#FFFFFF',
  actorBorder: '#2B3733',
  actorTextColor: '#131917',
  signalColor: '#5B6761',
  signalTextColor: '#131917',
  labelBoxBkgColor: '#FFFFFF',
  labelBoxBorderColor: '#2B3733',
  labelTextColor: '#131917',
  loopTextColor: '#131917',
  noteBkgColor: '#F1F1E8',
  noteBorderColor: '#D7D9CB',
  noteTextColor: '#131917',
  cScale0: '#FFFFFF',
  cScale1: '#F1F1E8',
  cScale2: '#EAEBE0',
  cScale3: '#F5F5EC',
  cScale4: '#FFFFFF',
  cScale5: '#F1F1E8',
  cScale6: '#EAEBE0',
  cScale7: '#F5F5EC',
  cScaleLabel0: '#131917',
  cScaleLabel1: '#131917',
  cScaleLabel2: '#131917',
  cScaleLabel3: '#131917',
  cScaleLabel4: '#131917',
  cScaleLabel5: '#131917',
  cScaleLabel6: '#131917',
  cScaleLabel7: '#131917',
  fontFamily: '"Archivo Variable", ui-sans-serif, system-ui, sans-serif',
  fontSize: '14px',
};

function configure(): void {
  if (configured) return;
  mermaid.initialize({
    startOnLoad: false,
    suppressErrorRendering: true,
    theme: 'base',
    securityLevel: 'strict',
    themeVariables: PAPER as unknown as Record<string, string>,
    htmlLabels: false,
    flowchart: { curve: 'basis', padding: 14, nodeSpacing: 34, rankSpacing: 46, htmlLabels: false },
    sequence: { actorMargin: 46, boxMargin: 8, mirrorActors: false, useMaxWidth: true },
    er: { useMaxWidth: true },
    class: { useMaxWidth: true, htmlLabels: false },
  });
  configured = true;
}

export function extractLine(message: string): number | null {
  const match = message.match(/line\s+(\d+)/i);
  return match ? Number(match[1]) : null;
}

export async function renderMermaid(code: string): Promise<string> {
  configure();
  const id = `graphver-${(counter += 1)}`;
  try {
    const { svg } = await mermaid.render(id, code);
    return svg;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(message.replace(/^Error:\s*/, ''));
  }
}
