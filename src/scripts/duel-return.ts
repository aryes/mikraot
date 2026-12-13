/**
 * Shows the way back to a duel left under way (src/components/layout/DuelReturn.astro), on every
 * page but the room's own while the learner is in it (its address names the room); again whenever
 * it changes, on this page (DUEL_RETURN_EVENT: the quiz left the room, or the round ended) or in
 * another tab (storage).
 */
import { DUEL_PARAM } from '../lib/duel';
import { DUEL_RETURN_EVENT, duelReturn, duelReturnUrl, forgetDuel } from '../lib/duel-return';

const box = document.querySelector<HTMLElement>('[data-duel-return]');
const link = box?.querySelector<HTMLAnchorElement>('[data-duel-return-link]');
const forget = box?.querySelector<HTMLButtonElement>('[data-duel-return-forget]');

function show(): void {
  if (!box || !link) return;
  const back = duelReturn();
  const here = new URL(location.href).searchParams.get(DUEL_PARAM);
  const inRoom = back !== null && location.pathname === back.path && here === back.room;
  box.hidden = back === null || inRoom;
  if (back) link.href = duelReturnUrl(back);
}

forget?.addEventListener('click', () => forgetDuel());
document.addEventListener(DUEL_RETURN_EVENT, show);
addEventListener('storage', show);
// Back by the browser's back button, from its cache: the address or the round may have changed.
addEventListener('pageshow', show);
show();
