import { ARMA_CODE, STORE_CODES } from "./contact-profile";
import type { Transaction } from "./transactions-store";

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

/** What took the order, for the rows that have space to say it in full. The
 *  code names the till; this names the kind of till it is. */
export function purchaseChannelLabel(code: string): string {
  return code === ARMA_CODE ? "WhatsApp" : "Store";
}

/**
 * Where a purchase came from, under the status it ended in.
 *
 * Every row in these tables is one of two things: rung up at a counter, or
 * placed through the chat. The code says which. ARMA reads as a word against
 * BOU01's shape, so the two are told apart at a glance without a legend, and
 * the tooltip names the counter for anyone who has not learnt the codes yet.
 */
export function PurchaseOrigin({ tx }: { tx: Transaction }) {
  return (
    <span
      title={purchaseOriginTitle(tx.originCode)}
      className="mt-3 block text-[12px] font-medium tabular-nums leading-none text-muted-foreground"
    >
      {tx.originCode}
    </span>
  );
}
