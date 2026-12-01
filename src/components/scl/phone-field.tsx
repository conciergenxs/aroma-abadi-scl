import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search } from "lucide-react";

/**
 * A WhatsApp number, entered as a country and a local number.
 *
 * Typed into one free field, "+62 811 5500 0001" and "0811 5500 0001" and
 * "811 5500 0001" are the same account written three ways, and only one of
 * them matched. Splitting the dial code out of the field settles the country
 * before anyone types a digit, and the local part can then be normalised
 * against it.
 *
 * The caller still holds a single string. This component owns the split so
 * no form has to carry two pieces of state and remember to join them.
 */

export type DialCountry = {
  /** ISO 3166-1 alpha-2, which is also the fallback label where a platform
   *  has no flag glyph (Windows draws the two letters instead). */
  iso: string;
  name: string;
  /** With the plus, because that is how it is written and stored. */
  dial: string;
  flag: string;
};

/**
 * Alphabetical, so a country is where the alphabet says it is and the list
 * can be scanned rather than hunted. Indonesia is still what the field opens
 * on, which is a default, not a position in the list.
 *
 * The countries are the region the business actually reaches plus the
 * markets its brands ship from. A list nobody can find their country in is
 * worse than a plain text field, so the search covers the name, the code and
 * the ISO letters.
 */
export const DIAL_COUNTRIES: DialCountry[] = [
  { iso: "AR", name: "Argentina", dial: "+54", flag: "🇦🇷" },
  { iso: "AU", name: "Australia", dial: "+61", flag: "🇦🇺" },
  { iso: "BE", name: "Belgium", dial: "+32", flag: "🇧🇪" },
  { iso: "BR", name: "Brazil", dial: "+55", flag: "🇧🇷" },
  { iso: "BN", name: "Brunei", dial: "+673", flag: "🇧🇳" },
  { iso: "KH", name: "Cambodia", dial: "+855", flag: "🇰🇭" },
  { iso: "CA", name: "Canada", dial: "+1", flag: "🇨🇦" },
  { iso: "CN", name: "China", dial: "+86", flag: "🇨🇳" },
  { iso: "DK", name: "Denmark", dial: "+45", flag: "🇩🇰" },
  { iso: "EG", name: "Egypt", dial: "+20", flag: "🇪🇬" },
  { iso: "FR", name: "France", dial: "+33", flag: "🇫🇷" },
  { iso: "DE", name: "Germany", dial: "+49", flag: "🇩🇪" },
  { iso: "HK", name: "Hong Kong", dial: "+852", flag: "🇭🇰" },
  { iso: "IN", name: "India", dial: "+91", flag: "🇮🇳" },
  { iso: "ID", name: "Indonesia", dial: "+62", flag: "🇮🇩" },
  { iso: "IE", name: "Ireland", dial: "+353", flag: "🇮🇪" },
  { iso: "IT", name: "Italy", dial: "+39", flag: "🇮🇹" },
  { iso: "JP", name: "Japan", dial: "+81", flag: "🇯🇵" },
  { iso: "LA", name: "Laos", dial: "+856", flag: "🇱🇦" },
  { iso: "MY", name: "Malaysia", dial: "+60", flag: "🇲🇾" },
  { iso: "MX", name: "Mexico", dial: "+52", flag: "🇲🇽" },
  { iso: "MM", name: "Myanmar", dial: "+95", flag: "🇲🇲" },
  { iso: "NL", name: "Netherlands", dial: "+31", flag: "🇳🇱" },
  { iso: "NZ", name: "New Zealand", dial: "+64", flag: "🇳🇿" },
  { iso: "NG", name: "Nigeria", dial: "+234", flag: "🇳🇬" },
  { iso: "NO", name: "Norway", dial: "+47", flag: "🇳🇴" },
  { iso: "PH", name: "Philippines", dial: "+63", flag: "🇵🇭" },
  { iso: "PL", name: "Poland", dial: "+48", flag: "🇵🇱" },
  { iso: "PT", name: "Portugal", dial: "+351", flag: "🇵🇹" },
  { iso: "QA", name: "Qatar", dial: "+974", flag: "🇶🇦" },
  { iso: "RU", name: "Russia", dial: "+7", flag: "🇷🇺" },
  { iso: "SA", name: "Saudi Arabia", dial: "+966", flag: "🇸🇦" },
  { iso: "SG", name: "Singapore", dial: "+65", flag: "🇸🇬" },
  { iso: "ZA", name: "South Africa", dial: "+27", flag: "🇿🇦" },
  { iso: "KR", name: "South Korea", dial: "+82", flag: "🇰🇷" },
  { iso: "ES", name: "Spain", dial: "+34", flag: "🇪🇸" },
  { iso: "SE", name: "Sweden", dial: "+46", flag: "🇸🇪" },
  { iso: "CH", name: "Switzerland", dial: "+41", flag: "🇨🇭" },
  { iso: "TW", name: "Taiwan", dial: "+886", flag: "🇹🇼" },
  { iso: "TH", name: "Thailand", dial: "+66", flag: "🇹🇭" },
  { iso: "TL", name: "Timor-Leste", dial: "+670", flag: "🇹🇱" },
  { iso: "TR", name: "Türkiye", dial: "+90", flag: "🇹🇷" },
  { iso: "AE", name: "United Arab Emirates", dial: "+971", flag: "🇦🇪" },
  { iso: "GB", name: "United Kingdom", dial: "+44", flag: "🇬🇧" },
  { iso: "US", name: "United States", dial: "+1", flag: "🇺🇸" },
  { iso: "VN", name: "Vietnam", dial: "+84", flag: "🇻🇳" },
];

export const DEFAULT_DIAL_COUNTRY = DIAL_COUNTRIES.find((c) => c.iso === "ID") ?? DIAL_COUNTRIES[0];

/** Longest dial code first, so +62 never wins a number that starts +673. */
const BY_LENGTH = [...DIAL_COUNTRIES].sort((a, b) => b.dial.length - a.dial.length);

/** Split a stored number back into the country it belongs to and the rest. */
export function splitPhone(value: string): { country: DialCountry; local: string } {
  const trimmed = value.trim();
  if (trimmed.startsWith("+")) {
    const compact = trimmed.replace(/[^\d+]/g, "");
    const hit = BY_LENGTH.find((c) => compact.startsWith(c.dial));
    if (hit) {
      return { country: hit, local: formatLocal(compact.slice(hit.dial.length)) };
    }
  }
  return { country: DEFAULT_DIAL_COUNTRY, local: formatLocal(trimmed) };
}

/**
 * Digits only, and never the trunk "0".
 *
 * Writing a mobile number with a leading zero is the habit everywhere this
 * workspace operates, and beside a dial code it is wrong: +62 0811… is not
 * an account. Dropping it here is what lets someone type the number the way
 * they know it and still sign in.
 */
function formatLocal(raw: string): string {
  return raw.replace(/\D/g, "").replace(/^0+/, "");
}

/** The one string the rest of the app stores and matches on. */
export function joinPhone(country: DialCountry, local: string): string {
  return local ? `${country.dial} ${local}` : "";
}

export function PhoneField({
  value,
  onChange,
  id,
  placeholder = "811 5500 0001",
  autoComplete = "tel",
  disabled,
}: {
  /** The whole number, dial code included. */
  value: string;
  onChange: (next: string) => void;
  id?: string;
  placeholder?: string;
  autoComplete?: string;
  disabled?: boolean;
}) {
  const parsed = splitPhone(value);
  // The country is held here, not derived on every render: an empty field
  // has no dial code to read back, and a chosen country must survive the
  // number being cleared.
  const [country, setCountry] = useState<DialCountry>(parsed.country);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const wrapRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  useEffect(() => {
    if (!open) {
      setQuery("");
      return;
    }
    searchRef.current?.focus();
    // Open on the country that is set, not on the top of the alphabet.
    // Scrolling the container directly rather than calling scrollIntoView:
    // that walks every scrollable ancestor, and this list sits inside a
    // page that scrolls, so opening the picker would have dragged the form
    // out from under the person using it.
    const list = listRef.current;
    const row = activeRef.current;
    if (!list || !row) return;
    list.scrollTop = Math.max(0, row.offsetTop - (list.clientHeight - row.offsetHeight) / 2);
  }, [open]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return DIAL_COUNTRIES;
    const bare = q.replace(/^\+/, "");
    return DIAL_COUNTRIES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.iso.toLowerCase().includes(q) ||
        c.dial.replace("+", "").startsWith(bare),
    );
  }, [query]);

  const pick = (next: DialCountry) => {
    setCountry(next);
    setOpen(false);
    onChange(joinPhone(next, parsed.local));
  };

  return (
    <div ref={wrapRef} className="relative">
      {/* One bordered shell around both halves, so a country and a number
          read as one answer rather than two fields that happen to touch.
          The ring is on the shell for the same reason. */}
      <div
        className={`flex items-stretch rounded-md border border-border bg-card/60 transition focus-within:border-foreground/40 ${
          disabled ? "opacity-60" : ""
        }`}
      >
        <button
          type="button"
          disabled={disabled}
          onClick={() => setOpen((o) => !o)}
          aria-label={`Country code, currently ${country.name} ${country.dial}`}
          aria-expanded={open}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-l-md border-r border-border px-3 text-sm text-foreground hover:bg-card active:scale-[0.98] transition-[background-color,transform] duration-150 cursor-pointer disabled:cursor-not-allowed"
        >
          <span aria-hidden className="text-base leading-none">
            {country.flag}
          </span>
          <span className="tabular-nums">{country.dial}</span>
          <ChevronDown
            className={`h-3.5 w-3.5 text-muted-foreground transition-transform duration-150 ${
              open ? "rotate-180" : ""
            }`}
          />
        </button>
        <input
          id={id}
          type="tel"
          inputMode="tel"
          disabled={disabled}
          value={parsed.local}
          onChange={(e) => onChange(joinPhone(country, formatLocal(e.target.value)))}
          placeholder={placeholder}
          autoComplete={autoComplete}
          className="w-full min-w-0 rounded-r-md bg-transparent px-3 py-2.5 text-sm placeholder:text-muted-foreground/60 focus:outline-none"
        />
      </div>

      {open && (
        <div className="absolute left-0 right-0 top-full z-50 mt-1.5 overflow-hidden rounded-xl border border-border bg-popover shadow-xl animate-scale-in origin-top">
          <div className="flex items-center gap-2 border-b border-border px-3 py-2">
            <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <input
              ref={searchRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  // Closes the country list and nothing else. Without this
                  // the key carries on up to whatever is listening above —
                  // inside the invite modal that was the modal itself, so
                  // dismissing the list threw away the invitation with it.
                  e.stopPropagation();
                  setOpen(false);
                  return;
                }
                if (e.key === "Enter" && matches[0]) {
                  e.preventDefault();
                  pick(matches[0]);
                }
              }}
              placeholder="Search country or code"
              aria-label="Search country or code"
              className="w-full bg-transparent text-[13px] placeholder:text-muted-foreground/60 focus:outline-none"
            />
          </div>
          <div ref={listRef} className="max-h-60 overflow-y-auto py-1">
            {matches.map((c) => {
              const active = c.iso === country.iso;
              return (
                <button
                  key={c.iso}
                  ref={active ? activeRef : undefined}
                  type="button"
                  onClick={() => pick(c)}
                  className={`flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-[13px] transition-colors duration-150 cursor-pointer ${
                    active ? "bg-primary/10 text-foreground" : "hover:bg-muted"
                  }`}
                >
                  <span aria-hidden className="text-base leading-none">
                    {c.flag}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{c.name}</span>
                  <span className="shrink-0 text-[12px] tabular-nums text-muted-foreground">
                    {c.dial}
                  </span>
                </button>
              );
            })}
            {matches.length === 0 && (
              <p className="px-3 py-4 text-center text-[12px] text-muted-foreground">
                No country matches “{query}”.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
