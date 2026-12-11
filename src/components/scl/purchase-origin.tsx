import { ARMA_CODE, STORE_CODES, purchaseCodeOf } from "./contact-profile";
import type { Contact } from "./mock-data";

/** Code back to the counter it stands for, so a tooltip can name the place
 *  rather than leaving the reader to learn ten codes by heart. */
const STORE_BY_CODE: Record<string, string> = Object.fromEntries(
  Object.entries(STORE_CODES).map(([store, code]) => [code, store]),
);

export function purchaseOriginTitle(code: string): string {
  if (code === ARMA_CODE) return "Bought through the ARMA chat. An online purchase.";
  const store = STORE_BY_CODE[code];
  return store
    ? `Rung up at ${store} (${code}). An in-store purchase.`
    : `Rung up at counter ${code}. An in-store purchase.`;
}

/**
 * Where a purchase came from, under the status it ended in.
 *
 * Offline orders are about to arrive from the counters' own tills, keyed by
 * the phone number the cashier asks for, so every row in these tables will
 * soon be one of two things: rung up at a counter, or placed through the
 * chat. The code says which. ARMA reads as a word against BOU01's shape, so
 * the two are told apart at a glance without a legend, and the tooltip
 * spells it out for anyone who has not learnt the codes yet.
 */
export function PurchaseOrigin({ contact, invoice }: { contact: Contact; invoice: string }) {
  const code = purchaseCodeOf(contact, invoice);
  return (
    <span
      title={purchaseOriginTitle(code)}
      className="mt-1 block text-[12px] font-medium tabular-nums leading-none text-muted-foreground"
    >
      {code}
    </span>
  );
}
