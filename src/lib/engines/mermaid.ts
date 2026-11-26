import mermaid from 'mermaid';

let counter = 0;
let configured = false;

const PAPER = {
  background: '#faf7ef',
  primaryColor: '#f3ecdc',
  primaryTextColor: '#2a2620',
  primaryBorderColor: '#2a2620',
  secondaryColor: '#ece3cf',
  tertiaryColor: '#ffffff',
  lineColor: '#6f6754',
  textColor: '#2a2620',
  mainBkg: '#f3ecdc',
  nodeBorder: '#2a2620',
  clusterBkg: '#f7f2e6',
  clusterBorder: '#b9ae95',
  edgeLabelBackground: '#faf7ef',
  titleColor: '#2a2620',
  actorBkg: '#f3ecdc',
  actorBorder: '#2a2620',
  actorTextColor: '#2a2620',
  signalColor: '#2a2620',
  signalTextColor: '#2a2620',
  labelBoxBkgColor: '#f3ecdc',
  labelBoxBorderColor: '#2a2620',
  labelTextColor: '#2a2620',
  loopTextColor: '#2a2620',
  noteBkgColor: '#efe4c8',
  noteBorderColor: '#b9ae95',
  noteTextColor: '#2a2620',
  cScale0: '#f3ecdc',
  cScale1: '#efe4c8',
  cScale2: '#eadfc4',
  cScale3: '#e6d8bc',
  cScale4: '#f1e6cf',
  cScale5: '#ecdfc6',
  cScale6: '#e8dabe',
  cScale7: '#f0e5cd',
  cScaleLabel0: '#2a2620',
  cScaleLabel1: '#2a2620',
  cScaleLabel2: '#2a2620',
  cScaleLabel3: '#2a2620',
  cScaleLabel4: '#2a2620',
  cScaleLabel5: '#2a2620',
  cScaleLabel6: '#2a2620',
  cScaleLabel7: '#2a2620',
  fontFamily: '"Instrument Sans", ui-sans-serif, system-ui, sans-serif',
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
