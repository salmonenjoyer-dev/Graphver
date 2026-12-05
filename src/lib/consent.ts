import { normalizePlantumlServer } from './engines/plantuml-config';

const CONSENT_KEY = 'graphver.plantuml-consent.v1';

function readApproved(): string[] {
  try {
    const raw = localStorage.getItem(CONSENT_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string' && normalizePlantumlServer(item) === item);
  } catch {
    return [];
  }
}

/** PlantUML source leaves the browser only after the user approves that exact server. */
export function isPlantumlServerApproved(server: string): boolean {
  const normalized = normalizePlantumlServer(server);
  return normalized ? readApproved().includes(normalized) : false;
}

export function approvePlantumlServer(server: string): boolean {
  const normalized = normalizePlantumlServer(server);
  if (!normalized) return false;
  const approved = readApproved();
  if (approved.includes(normalized)) return true;
  try {
    localStorage.setItem(CONSENT_KEY, JSON.stringify([...approved, normalized]));
    return true;
  } catch {
    return false;
  }
}

export function revokePlantumlServer(server: string): void {
  const normalized = normalizePlantumlServer(server);
  if (!normalized) return;
  try {
    localStorage.setItem(CONSENT_KEY, JSON.stringify(readApproved().filter((item) => item !== normalized)));
  } catch {
    /* the approval list is a convenience; a failed revoke does not break the studio */
  }
}
