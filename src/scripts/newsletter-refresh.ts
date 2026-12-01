/**
 * On the pages where the newsletter subscription changes (confirmed, unsubscribed: an element
 * marked `data-newsletter-changed`), a signed-in browser asks again whether its account's address
 * is on the list, so the footer shows the change (src/lib/newsletter-status.ts).
 */
import { refreshSubscription } from '../lib/newsletter-status';

export function refreshIfChanged(): void {
  if (document.querySelector('[data-newsletter-changed]')) {
    void refreshSubscription().catch(() => undefined);
  }
}
