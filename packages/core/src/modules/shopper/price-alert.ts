// The push for a watched price that reached its target. It goes to the person
// who set the target, once each time the price drops to it: a price that stays
// under says nothing more, and one that rises and drops again is news again.
import { formatExactIn } from '../../money-formatter';
import { itemLink } from '../assistant/assistant-links';
import { hitTarget, isKeptFrom, type ShopperWant } from './shopper';

type Priced = Pick<ShopperWant, 'target_cents' | 'best_cents'>;

/**
 * What a price check means for the alert, from the item before it and after it:
 * 'send' on the drop to the target, 'reset' once a price they were told about
 * is above the target again, else null. A check that found no price changes
 * nothing, so a store that is down for a day never repeats an alert.
 */
export function targetAlert(before: Priced, after: Priced & Pick<ShopperWant, 'target_notified_cents'>): 'send' | 'reset' | null {
  if (after.best_cents == null || after.target_cents == null) return null;
  const told = after.target_notified_cents != null;
  if (!hitTarget(after)) return told ? 'reset' : null;
  return told || hitTarget({ target_cents: after.target_cents, best_cents: before.best_cents }) ? null : 'send';
}

/** Who hears about it: whoever set the target, unless the item is kept from them. */
export function targetAlertPerson(want: Pick<ShopperWant, 'target_set_by' | 'created_by' | 'hidden_from'>): string | null {
  const person = want.target_set_by ?? want.created_by;
  return person && !isKeptFrom(want, person) ? person : null;
}

/** On unless they turned it off; on for a settings row from before the switch. */
export function priceAlertsOn(settings: { price_alerts?: boolean | null } | null | undefined): boolean {
  return settings?.price_alerts !== false;
}

/** "Headphones are", "Robot vacuum is": the last word decides, and a model number or "Plus" is one thing. */
function verb(title: string): 'is' | 'are' {
  const last = title.trim().split(/\s+/).pop() ?? '';
  return /[a-z]s$/i.test(last) && !/(ss|us|is|os|as|lens|series)$/i.test(last) ? 'are' : 'is';
}

export function targetAlertText(want: Pick<ShopperWant, 'id' | 'title'> & Priced, currency: string): { title: string; body: string; url: string; tag: string } {
  const at = want.best_cents === want.target_cents;
  const target = formatExactIn(want.target_cents ?? 0, currency);
  return {
    title: `${want.title} ${verb(want.title)} ${formatExactIn(want.best_cents ?? 0, currency)}`,
    body: at ? `At your ${target} target` : `Under your ${target} target`,
    url: itemLink('watch', want.id),
    tag: `price-${want.id}`,
  };
}
