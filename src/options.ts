/** What people chose in Options, kept in this browser for their next visit. Only switches they have touched are saved. */
const KEY = 'overhead.options';
export function choices(): Record<string, boolean> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as unknown;
    return Object.fromEntries(Object.entries(v ?? {}).filter(([, on]) => typeof on === 'boolean'));
  } catch {
    return {}; // nothing readable, or storage is blocked
  }
}
export function keep(id: string, on: boolean): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...choices(), [id]: on }));
  } catch {
    /* storage is full or blocked, so the choice lasts until the page closes */
  }
}
