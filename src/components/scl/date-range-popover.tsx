import { useEffect, useRef, useState } from "react";
import { Calendar, ChevronDown } from "lucide-react";
import type { DateRange } from "@/components/scl/overview-metrics";

/* Date window control, same shape as the one on Overview: presets first, a
 * custom from/to pair underneath, and both inputs clamped to the bounds the
 * caller passes so a filter can never reach outside the data it filters. */

const MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/** Works on the "YYYY-MM-DD" parts directly: `new Date(iso)` reads as UTC or
 * local depending on whether a time is present, which can shift the day. */
export function fmtShortDate(iso: string) {
  const [, m, d] = iso.split("-").map(Number);
  return `${String(d).padStart(2, "0")} ${MONTHS_SHORT[m - 1]}`;
}

/** A bound carries its year. The custom fields are the one place a year can
 * be wrong, so anything that states a limit has to name one. */
export function fmtDateWithYear(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return `${String(d).padStart(2, "0")} ${MONTHS_SHORT[m - 1]} ${y}`;
}

/**
 * A range with the year on both ends, always: "09 Nov 2026 – 12 Nov 2026".
 *
 * The year used to be stated once, at the end, and dropped from the start
 * whenever the two agreed. It reads tidier and it cost the reader a second
 * look: a bare "09 Nov" beside a dated "12 Nov 2026" makes you check which
 * year the first one meant before you can trust the span. Every date here
 * now says which year it is, at the owner's call.
 */
export function fmtDateRange(start: string, end: string): string {
  if (!start || start === end) return fmtDateWithYear(end || start);
  return `${fmtDateWithYear(start)} – ${fmtDateWithYear(end)}`;
}

export function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export type RangePreset = { label: string; range: DateRange };

/** The presets every lifetime-scoped filter starts from: the whole span first,
 * then the usual trailing windows, each clamped so it can't start before the
 * data does. */
export function lifetimePresets(bounds: DateRange): RangePreset[] {
  const clampStart = (iso: string) => (iso < bounds.start ? bounds.start : iso);
  return [
    { label: "Program Lifetime", range: bounds },
    {
      label: "Last 7 Days",
      range: { start: clampStart(addDaysIso(bounds.end, -6)), end: bounds.end },
    },
    {
      label: "Last 30 Days",
      range: { start: clampStart(addDaysIso(bounds.end, -29)), end: bounds.end },
    },
  ];
}

/**
 * A date field that can be typed into without the value it is bound to
 * fighting back, and that cannot leave the dates the data covers.
 *
 * A native date input fires a change for every digit of the year, so typing
 * "2025" walks through 0002, 0020 and 0202 first. A field that clamped on each
 * of those would rewrite itself to the earliest date in the data three times
 * and never let the fourth digit land — which is why typing here used to work
 * only sometimes. This one holds what is being typed, commits the moment it
 * falls inside the bounds, and on blur snaps anything still outside them to
 * the nearest date the data actually has.
 *
 * Clicking the date opens the calendar. The icon alone was too small a
 * target to be the only way in, and nobody looked for it.
 *
 * It opens on the first click only. Opening on every click was tried and
 * measured: with the picker up, Chrome routes the keys to the calendar, so
 * "01/06/2025" typed into a field came out as 01 Nov 2026. Once the field
 * has focus it is being typed in, and a further click just moves the caret.
 */
export function BoundedDateInput({
  value,
  min,
  max,
  label,
  onCommit,
  allowEmpty = false,
  className = "w-full",
}: {
  /** The committed date, or "" when nothing is chosen yet. */
  value: string;
  min: string;
  max: string;
  label: string;
  onCommit: (iso: string) => void;
  /** Clearing the field is a real answer — an open-ended filter. */
  allowEmpty?: boolean;
  className?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // Whether the field already had focus when a click started. A click that
  // arrives on an unfocused field is someone reaching for the date; a click
  // on a field they are already editing is someone moving the caret.
  const hadFocus = useRef(false);
  const clamp = (iso: string) => (iso < min ? min : iso > max ? max : iso);
  // Something outside the field moved the date — a preset, a Clear button,
  // the other end of the range. Whatever was half-typed here is answering a
  // question that has already been answered, so it goes.
  useEffect(() => {
    setDraft(null);
  }, [value]);
  // A half-typed year is a date the data does not have, and the figures on
  // the page still answer the last good one. Saying so beats a field that
  // quietly disagrees with every tile beside it.
  const willSnapTo = draft && draft !== clamp(draft) ? clamp(draft) : null;

  const settle = () => {
    const typed = draft;
    if (typed === null) return;
    setDraft(null);
    if (!typed) return;
    const next = clamp(typed);
    if (next !== value) onCommit(next);
  };

  return (
    <div className="space-y-1">
      <input
        ref={inputRef}
        type="date"
        value={draft ?? value}
        onMouseDown={() => {
          hadFocus.current = document.activeElement === inputRef.current;
        }}
        onClick={() => {
          // Clicking the date opens the calendar, which is what everyone
          // expects and what the icon alone was failing to offer.
          //
          // It is guarded rather than unconditional because an open picker
          // takes the keystrokes: when this fired on every click, a click
          // to reposition the caret mid-edit reopened the calendar and
          // "01/06/2025" came out as 01 Nov 2026. A field that already has
          // focus is being typed in, so it is left alone.
          if (hadFocus.current) return;
          inputRef.current?.showPicker?.();
        }}
        min={min}
        max={max}
        aria-label={label}
        aria-invalid={willSnapTo ? true : undefined}
        onChange={(e) => {
          const next = e.target.value;
          if (next === "") {
            // Half a date reads as "" too. badInput is what tells the two
            // apart: with segments partly filled we must not set state at
            // all, because re-rendering writes the bound value back over
            // what is being typed — which is why a field that started empty
            // could never be typed into.
            if (e.currentTarget.validity.badInput) return;
            setDraft(null);
            if (allowEmpty && value !== "") onCommit("");
            return;
          }
          if (next === clamp(next)) {
            setDraft(null);
            if (next !== value) onCommit(next);
            return;
          }
          setDraft(next);
        }}
        onBlur={settle}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          settle();
          e.currentTarget.blur();
        }}
        className={`h-8 rounded-md border bg-card px-2 text-[13px] text-foreground focus:outline-none focus:ring-1 cursor-text scl-date-input transition-colors duration-150 ${className} ${
          willSnapTo
            ? "border-amber-500/70 focus:ring-amber-500/40"
            : "border-border focus:ring-primary/40"
        }`}
      />
      {willSnapTo && (
        <p className="px-0.5 text-[12px] font-medium text-amber-700">
          Outside the data, so it snaps to {fmtDateWithYear(willSnapTo)}.
        </p>
      )}
    </div>
  );
}

export function DateRangePopover({
  range,
  bounds,
  presets,
  labelWithYear = false,
  selectedLabel,
  onChange,
}: {
  range: DateRange;
  /** Earliest and latest date the filter may reach. */
  bounds: DateRange;
  presets: RangePreset[];
  /**
   * Print the year on both ends, the way the Overview header does. A bare
   * "28 Oct – 26 Nov" is ambiguous in a ledger that spans years.
   */
  labelWithYear?: boolean;
  /** Which preset the caller last applied — presets can clamp to identical
   * ranges, so matching by value alone would mislabel them. */
  selectedLabel: string | null;
  onChange: (range: DateRange, presetLabel: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const label =
    selectedLabel ??
    (labelWithYear
      ? fmtDateRange(range.start, range.end)
      : `${fmtShortDate(range.start)} – ${fmtShortDate(range.end)}`);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-1.5 h-9 rounded-md border border-border bg-card/60 px-3 text-[13px] text-muted-foreground hover:text-foreground hover:bg-card transition-colors duration-150"
      >
        <Calendar className="h-3.5 w-3.5 shrink-0" />
        <span className={`${labelWithYear ? "max-w-[210px]" : "max-w-[160px]"} truncate`}>
          {label}
        </span>
        <ChevronDown
          className={`h-3 w-3 shrink-0 transition-transform duration-150 ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-1.5 z-50 w-64 rounded-xl border border-border bg-popover shadow-xl p-2 animate-scale-in origin-top-right">
          <div className="space-y-0.5">
            {presets.map((p) => {
              const active = selectedLabel === p.label;
              return (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    onChange(p.range, p.label);
                    setOpen(false);
                  }}
                  className={`w-full text-left h-8 px-3 rounded-md text-[13px] font-medium transition-colors duration-150 ${
                    active
                      ? "bg-primary/15 text-foreground"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted"
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
          <div className="my-2 border-t border-border" />
          <div className="px-1 pb-1 space-y-1.5">
            <div className="text-[12px] uppercase tracking-wider text-muted-foreground px-2">
              Custom Range
            </div>
            <BoundedDateInput
              value={range.start}
              min={bounds.start}
              max={range.end}
              label="From date"
              onCommit={(iso) => onChange({ start: iso, end: range.end }, null)}
            />
            <BoundedDateInput
              value={range.end}
              min={range.start}
              max={bounds.end}
              label="To date"
              onCommit={(iso) => onChange({ start: range.start, end: iso }, null)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
