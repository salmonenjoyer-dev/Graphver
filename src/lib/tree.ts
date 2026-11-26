export interface TreeNode {
  label: string;
  children: TreeNode[];
}

const MAX_NODES = 240;
const MAX_LABEL = 46;

export interface TreeBuild {
  root: TreeNode;
  notes: string[];
}

function clip(text: string, max = MAX_LABEL): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

function scalar(value: unknown): string {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'string') return value === '' ? '""' : value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return String(value);
}

function summarize(value: unknown): string {
  if (Array.isArray(value)) return `[${value.length}]`;
  if (value && typeof value === 'object') {
    const keys = Object.keys(value as Record<string, unknown>);
    return keys.length === 0 ? '{}' : `{${keys.length}}`;
  }
  return scalar(value);
}

/** Turn a parsed document into a label tree, counting nodes as it goes. */
export function valueToTree(value: unknown, rootLabel: string, notes: string[]): TreeNode {
  let count = 0;
  const budget = () => {
    if (count >= MAX_NODES) {
      notes.push(`Tree stopped at ${MAX_NODES} nodes; the rest of the document is not drawn.`);
      return false;
    }
    count += 1;
    return true;
  };

  const walk = (node: unknown, label: string, depth: number): TreeNode | null => {
    if (!budget()) return null;
    if (depth > 24) return null;

    if (Array.isArray(node)) {
      const children: TreeNode[] = [];
      node.forEach((item, index) => {
        const isContainer = item !== null && typeof item === 'object';
        const childLabel = isContainer ? `${index} ${summarize(item)}` : `${index}: ${scalar(item)}`;
        const child = walk(item, childLabel, depth + 1);
        if (child) children.push(child);
      });
      return { label: clip(label), children };
    }

    if (node && typeof node === 'object') {
      const entries = Object.entries(node as Record<string, unknown>);
      const children: TreeNode[] = [];
      for (const [key, child] of entries) {
        const isContainer = child !== null && typeof child === 'object';
        const childLabel = isContainer ? `${key} ${summarize(child)}` : `${key}: ${scalar(child)}`;
        const built = walk(child, childLabel, depth + 1);
        if (built) children.push(built);
      }
      return { label: clip(label), children };
    }

    return { label: clip(label), children: [] };
  };

  const root = { label: clip(rootLabel), children: [] as TreeNode[] };
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      const isContainer = child !== null && typeof child === 'object';
      const childLabel = isContainer ? `${key} ${summarize(child)}` : `${key}: ${scalar(child)}`;
      const built = walk(child, childLabel, 1);
      if (built) root.children.push(built);
    }
  } else {
    const label = Array.isArray(value) ? `value ${summarize(value)}` : `value: ${scalar(value)}`;
    const built = walk(value, label, 1);
    if (built) root.children.push(built);
  }
  return root;
}

function escapeLabel(label: string): string {
  return label.replace(/"/g, "'");
}

/** Render a label tree as a Mermaid flowchart. */
export function treeToMermaid(root: TreeNode): string {
  const lines: string[] = ['flowchart TD'];
  let index = 0;
  const ids: string[] = [];

  const visit = (node: TreeNode, parentId: string | null): string => {
    const id = `n${index++}`;
    const label = escapeLabel(node.label);
    const shape = node.children.length > 0 ? `[["${label}"]]` : `["${label}"]`;
    lines.push(`  ${id}${shape}`);
    if (parentId) lines.push(`  ${parentId} --> ${id}`);
    ids.push(id);
    for (const child of node.children) visit(child, id);
    return id;
  };

  visit(root, null);
  return lines.join('\n');
}

export { clip, scalar };
