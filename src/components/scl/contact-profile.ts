/**
 * Facts about a contact that are read off other records rather than typed
 * into the contact.
 *
 * The 07/12/2026 UAT asked for four of them on the contact profile: the
 * boutique the customer belongs to, the city and province their orders ship
 * to, and how long they have been a member. Three are derivable from data
 * the workspace already holds, so they are derived here instead of becoming
 * four more fields a person has to keep up to date by hand.
 */
import { fmtThousands } from "@/lib/fmt";
import type { Contact } from "./mock-data";
import type { Transaction } from "./transactions-store";

/**
 * The counters Aroma Abadi sells from.
 *
 * Mas El owns the real list and it had not landed when this was built, so
 * these are the department-store counters the brand actually trades in,
 * named the way staff name them. Replacing them is a one-line edit: nothing
 * else in the app spells a store out.
 */
export const STORES = [
  "Plaza Indonesia",
  "Grand Indonesia",
  "Pacific Place",
  "Senayan City",
  "Central Park",
  "Pondok Indah Mall",
  "Kota Kasablanka",
  "Paris Van Java",
  "Tunjungan Plaza",
  "Summarecon Serpong",
] as const;

export type StoreName = (typeof STORES)[number];

/**
 * The code a counter is known by on a receipt.
 *
 * Offline sales are about to come in from the stores themselves, and the
 * till identifies a counter by its code rather than by the mall it sits in.
 * A separate map rather than a rename of STORES: the audience builder's
 * Store checklist and the contacts table's Store column both read STORES,
 * and a filter whose options read BOU01 to BOU10 is harder to use, not
 * easier. The profile shows the code because that is what a receipt and the
 * incoming POS rows will say.
 */
export const STORE_CODES: Record<StoreName, string> = {
  "Plaza Indonesia": "BOU01",
  "Grand Indonesia": "BOU02",
  "Pacific Place": "BOU03",
  "Senayan City": "BOU04",
  "Central Park": "BOU05",
  "Pondok Indah Mall": "BOU06",
  "Kota Kasablanka": "BOU07",
  "Paris Van Java": "BOU08",
  "Tunjungan Plaza": "BOU09",
  "Summarecon Serpong": "BOU10",
};

/** What a purchase made straight from ARMA is marked with, since it was
 *  never rung up at a counter. */
export const ARMA_CODE = "ARMA";

/**
 * Where one purchase was rung up: a counter's code, or ARMA where the
 * customer bought through the chat rather than in a store.
 *
 * An order does not carry a store yet, so this is read from the invoice the
 * same way `storesOf` is read from the contact id: the same invoice always
 * gives the same answer, and the answer is always one of the counters that
 * customer's own chips name, so the profile cannot contradict itself.
 * It becomes a field on the order once the POS sends one.
 */
export function purchaseCodeOf(contact: Contact, invoice: string): string {
  return purchaseCodeForId(contact.id, invoice);
}

/**
 * The same answer from a contact id alone.
 *
 * An order carries its origin as a field, and the seed that writes that field
 * holds ids rather than whole contact records. Both routes read this one
 * function, so the counter an order names can never disagree with the
 * counters the customer's own profile lists.
 */
export function purchaseCodeForId(contactId: string, invoice: string): string {
  const h = hash(invoice);
  // Three orders in five came through the chat, the rest over a counter. The
  // chat leads because it is the channel this workspace runs, and because
  // only a chat order walks the fulfilment stages: a counter sale is
  // Purchased the moment it is paid for, so a counter-heavy mix would leave
  // five of the six delivery chips with almost nothing to label.
  if (h % 5 < 3) return ARMA_CODE;
  const mine = storesForId(contactId);
  return STORE_CODES[mine[h % mine.length]];
}

/**
 * Which province a delivery city sits in.
 *
 * Province is not recorded on an order — only the city is — so it is read
 * from the city rather than stored twice and allowed to disagree with
 * itself. A city nobody has mapped yet returns null and shows as unknown,
 * which is honest; guessing a province would put a wrong one on a profile.
 */
const CITY_PROVINCE: Record<string, string> = {
  Jakarta: "DKI Jakarta",
  "Jakarta Pusat": "DKI Jakarta",
  "Jakarta Selatan": "DKI Jakarta",
  "Jakarta Barat": "DKI Jakarta",
  "Jakarta Timur": "DKI Jakarta",
  "Jakarta Utara": "DKI Jakarta",
  Bandung: "Jawa Barat",
  Bekasi: "Jawa Barat",
  Depok: "Jawa Barat",
  Bogor: "Jawa Barat",
  Tangerang: "Banten",
  "Tangerang Selatan": "Banten",
  Serpong: "Banten",
  Surabaya: "Jawa Timur",
  Malang: "Jawa Timur",
  Semarang: "Jawa Tengah",
  Yogyakarta: "DI Yogyakarta",
  Denpasar: "Bali",
  Medan: "Sumatera Utara",
  Makassar: "Sulawesi Selatan",
};

export function provinceOf(city: string | null): string | null {
  if (!city) return null;
  return CITY_PROVINCE[city] ?? null;
}

/** Every city the workspace can currently name a province for. */
export const KNOWN_CITIES = Object.keys(CITY_PROVINCE);

/**
 * A stable number from a string, so a contact keeps the same boutique
 * between renders and between reloads. Not security, just repeatability.
 */
function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/**
 * The boutique a contact belongs to.
 *
 * Orders carry a delivery city but no store, so until the POS sends one
 * this is assigned from the contact's own id: the same customer always
 * lands on the same counter, which is what makes the filter behave like a
 * filter rather than a shuffle.
 */
export function storeOf(contact: Contact): StoreName {
  return STORES[hash(contact.id) % STORES.length];
}

/**
 * Every counter this customer has bought at. A customer is not tied to one
 * store — they buy at the mall they happen to be in — so this is a list, and
 * the first entry is the one `storeOf` names as their home counter. The
 * second is derived from the same id, so a given customer always shows the
 * same pair.
 */
export function storesOf(contact: Contact): StoreName[] {
  return storesForId(contact.id);
}

/** Same list, from the id alone, for callers that hold an order rather than
 *  a contact record. */
export function storesForId(contactId: string): StoreName[] {
  const h = hash(contactId);
  const home = STORES[h % STORES.length];
  // Roughly a third of customers shop at a second counter as well.
  if (h % 3 !== 0) return [home];
  const other = STORES[(h * 7 + 3) % STORES.length];
  return other === home ? [home] : [home, other];
}

/** Where this contact's orders go, taken from their most recent one. */
export function cityOf(contact: Contact, transactions: Transaction[]): string | null {
  let latest: Transaction | null = null;
  for (const t of transactions) {
    if (t.customerId !== contact.id) continue;
    if (!latest || t.date > latest.date) latest = t;
  }
  return latest?.city ?? null;
}

/** A member is new for their first week, counted from the first chat. */
export const NEW_MEMBER_DAYS = 7;

/** Whole days since the contact first chatted with ARMA. */
export function memberDays(contact: Contact, now: Date = new Date()): number | null {
  if (!contact.joinedAt) return null;
  const start = new Date(contact.joinedAt);
  if (Number.isNaN(start.getTime())) return null;
  const days = Math.floor((now.getTime() - start.getTime()) / 86_400_000);
  return days < 0 ? null : days;
}

export function isNewMember(contact: Contact, now: Date = new Date()): boolean {
  const d = memberDays(contact, now);
  return d !== null && d <= NEW_MEMBER_DAYS;
}

/**
 * How long someone has been a member, counted from their first chat with
 * ARMA — the moment the workspace first knew them, which for a WhatsApp
 * business is the same moment they became a customer.
 *
 * Shown as the join date followed by the running count: "03/07/2024 (887
 * days)". The date alone makes you do the arithmetic, and the count alone
 * loses when it started, so both are given and neither is guessed at. Past a
 * thousand the count is grouped — "3.333 days" — because an ungrouped
 * four-digit run is read wrong at a glance.
 */
export function memberAgeLabel(contact: Contact, now: Date = new Date()): string | null {
  const days = memberDays(contact, now);
  if (days === null || !contact.joinedAt) return null;
  const d = new Date(contact.joinedAt);
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}/${d.getFullYear()} (${fmtThousands(days)} ${days === 1 ? "day" : "days"})`;
}

/** The same tenure in whole months, for sorting and for segment rules. */
export function memberAgeMonths(contact: Contact, now: Date = new Date()): number | null {
  if (!contact.joinedAt) return null;
  const start = new Date(contact.joinedAt);
  if (Number.isNaN(start.getTime()) || start > now) return null;
  let months = (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth());
  if (now.getDate() < start.getDate()) months -= 1;
  return Math.max(0, months);
}
