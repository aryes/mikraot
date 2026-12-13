/**
 * The way back to a duel (Arye, 2026-12-14): while this learner's round in a room is under way,
 * the browser keeps where it is, so a learner who left it (another page, or "לצאת מהחדר") gets a
 * button back on every page (src/scripts/duel-return.ts) and rejoins without being asked again
 * (src/components/duel/useDuel.ts). Forgotten once they have answered every question, or the room
 * is gone, or its time is over.
 */
import { DUEL_PARAM, ROOM_LIFETIME } from './duel';

const KEY = 'quiz-duel-return';
/** Told on the page when it changes there (the storage event tells only other tabs). */
export const DUEL_RETURN_EVENT = 'quiz-duel-return';

export interface DuelReturn {
  /** The quiz page's path, as location.pathname gives it (encoded). */
  path: string;
  room: string;
  /** The name the learner joined with. */
  name: string;
  /** When the room closes at the latest (ROOM_LIFETIME after the round's start). */
  until: number;
}

function isReturn(value: unknown): value is DuelReturn {
  if (!value || typeof value !== 'object') return false;
  const [path, room, name, until] = ['path', 'room', 'name', 'until'].map((key): unknown =>
    Reflect.get(value, key),
  );
  return (
    typeof path === 'string' &&
    // On this site: not "//host" or "/\\host", which browsers read as another site.
    /^\/(?![/\\])/.test(path) &&
    typeof room === 'string' &&
    /^[\w-]{22}$/.test(room) &&
    typeof name === 'string' &&
    typeof until === 'number'
  );
}

/** The duel to go back to, if one is under way (none where storage is blocked). */
export function duelReturn(now = Date.now()): DuelReturn | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return isReturn(value) && value.until > now ? value : null;
  } catch {
    return null;
  }
}

/** Tells this page's way back (src/scripts/duel-return.ts) to look again. */
export function duelReturnChanged(): void {
  document.dispatchEvent(new Event(DUEL_RETURN_EVENT));
}

/** Kept from the round's start (`startedAt`, the room's time). */
export function rememberDuel(path: string, room: string, name: string, startedAt: number): void {
  try {
    const value: DuelReturn = { path, room, name, until: startedAt + ROOM_LIFETIME };
    localStorage.setItem(KEY, JSON.stringify(value));
  } catch {
    // Storage blocked: no way back but the link.
  }
  duelReturnChanged();
}

/** Forgotten: that room's round is over for this learner (or the room is gone). */
export function forgetDuel(room?: string): void {
  try {
    if (room === undefined || duelReturn()?.room === room) localStorage.removeItem(KEY);
  } catch {
    // Nothing kept.
  }
  duelReturnChanged();
}

/** The address that goes back to it. */
export function duelReturnUrl(value: DuelReturn): string {
  return `${value.path}?${DUEL_PARAM}=${value.room}`;
}
