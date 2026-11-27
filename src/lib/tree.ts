export interface TreeNode {
  label: string;
  children: TreeNode[];
}

export const MAX_NODES = 240;
export const MAX_LABEL = 46;

export interface TreeBuild {
  root: TreeNode;
  notes: string[];
}

export function clip(text: string, max = MAX_LABEL): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function isContainer(value: unknown): value is unknown[] | Record<string, unknown> {
  return Array.isArray(value) || isPlainObject(value);
}

function scalar(value: unknown): string {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'string') return value === '' ? '""' : value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return String(value);
}

function summarize(value: unknown): string {
  if (Array.isArray(value)) return `[${value.length}]`;
  if (isPlainObject(value)) {
    const keys = Object.keys(value);
    return keys.length === 0 ? '{}' : `{${keys.length}}`;
  }
  return scalar(value);
}

function childLabel(key: string | number, child: unknown): string {
  return isContainer(child) ? `${key} ${summarize(child)}` : `${key}: ${scalar(child)}`;
}

/**
 * A shared node budget. The truncation note is added once, on the first node
 * that does not fit, so converters can reuse it without duplicating warnings.
 */
export function createNodeBudget(notes: string[]): () => boolean {
  let count = 0;
  let reported = false;
  return () => {
    if (count >= MAX_NODES) {
      if (!reported) {
        notes.push(`Tree stopped at ${MAX_NODES} nodes; the rest of the document is not drawn.`);
        reported = true;
      }
      return false;
    }
    count += 1;
    return true;
  };
}

/** Turn a parsed document into a label tree, counting nodes as it goes. */
export function valueToTree(value: unknown, rootLabel: string, notes: string[]): TreeNode {
  const budget = createNodeBudget(notes);
  let depthReported = false;

  const walk = (node: unknown, label: string, depth: number): TreeNode | null => {
    if (!budget()) return null;
    if (depth > 24) {
      if (!depthReported) {
        notes.push('Tree stopped at depth 24; deeper values are not drawn.');
        depthReported = true;
      }
      return null;
    }

    if (Array.isArray(node)) {
      const children: TreeNode[] = [];
      node.forEach((item, index) => {
        const built = walk(item, childLabel(index, item), depth + 1);
        if (built) children.push(built);
      });
      return { label: clip(label), children };
    }

    if (isPlainObject(node)) {
      const children: TreeNode[] = [];
      for (const [key, child] of Object.entries(node)) {
        const built = walk(child, childLabel(key, child), depth + 1);
        if (built) children.push(built);
      }
      return { label: clip(label), children };
    }

    return { label: clip(label), children: [] };
  };

  const root = { label: clip(rootLabel), children: [] as TreeNode[] };
  if (isPlainObject(value)) {
    for (const [key, child] of Object.entries(value)) {
      const built = walk(child, childLabel(key, child), 1);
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
  return label.replace(/"/g, '#quot;');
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

export { scalar };
