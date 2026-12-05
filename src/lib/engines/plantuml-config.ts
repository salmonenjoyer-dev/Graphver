/**
 * PlantUML has no browser build, so its source goes to a server. These helpers
 * are kept apart from the renderer so the studio shell never imports the
 * renderer just to read or validate a server URL.
 */

export const DEFAULT_PLANTUML_SERVER = 'https://www.plantuml.com/plantuml';

/** Only HTTPS servers are accepted; diagram source may be confidential. */
export function normalizePlantumlServer(server: string): string | null {
  try {
    const url = new URL(server.trim());
    if (url.protocol !== 'https:' || !url.hostname) return null;
    return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
  } catch {
    return null;
  }
}
