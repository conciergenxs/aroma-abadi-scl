import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Search as SearchIcon } from "lucide-react";
import { FloatingMenu } from "./floating-menu";
import type { SclSelectOption } from "./scl-select";

/**
 * Checklist dropdown: several options can be ticked at once, and the list
 * pages rather than growing a long scroller.
 *
 * The trigger sizes to its own label instead of taking a fixed column width —
 * a long name like "Customer Service" wraps onto a second line and the control
 * stays only as wide as the words need.
 */
export function SclMultiSelect({
  values,
  options,
  onChange,
  allLabel,
  allWhenEvery = false,
  emptyLabel,
  pageSize = 8,
  searchable = false,
  searchPlaceholder = "Search…",
  ariaLabel,
  menuWidth,
  fullWidth = false,
}: {
  values: string[];
  options: SclSelectOption[];
  onChange: (values: string[]) => void;
  /** Shown on the trigger while nothing is ticked. */
  allLabel: string;
  /**
   * Treat "every option ticked" as the same unnarrowed state as "none
   * ticked", so the trigger reads allLabel either way.
   *
   * A filter that starts with every box ticked needs this: "6 selected" is
   * a true count and a useless label, because it is every row there is.
   */
  allWhenEvery?: boolean;
  /**
   * What the trigger says when nothing is ticked, for callers where empty
   * means empty rather than unfiltered. Defaults to allLabel, which is the
   * older behaviour and what every existing caller relies on.
   */
  emptyLabel?: string;
  pageSize?: number;
  searchable?: boolean;
  searchPlaceholder?: string;
  ariaLabel?: string;
  menuWidth?: number;
  /**
   * Fill the column instead of sizing to the label. Set it where the control
   * sits in a grid beside full-width selects, so the row reads as one set of
   * fields rather than a pill next to a field.
   */
  fullWidth?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const btnRef = useRef<HTMLButtonElement>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => o.label.toLowerCase().includes(q));
  }, [options, query]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  // A narrowed search can leave the viewer on a page that no longer exists.
  useEffect(() => {
    setPage(1);
  }, [query, options.length]);

  const toggle = (v: string) =>
    onChange(values.includes(v) ? values.filter((x) => x !== v) : [...values, v]);

  const picked = options.filter((o) => values.includes(o.value));
  const every = options.length > 0 && picked.length === options.length;
  const triggerLabel =
    picked.length === 0
      ? (emptyLabel ?? allLabel)
      : allWhenEvery && every
        ? allLabel
        : picked.length === 1
          ? picked[0].label
          : `${picked.length} selected`;
  // Ticking every box narrows nothing, so the trigger should not look
  // narrowed either.
  const narrowed = picked.length > 0 && !(allWhenEvery && every);

  return (
    <div className={fullWidth ? "relative w-full" : "relative"}>
      <button
        ref={btnRef}
        type="button"
        aria-label={ariaLabel}
        onClick={() => setOpen((o) => !o)}
        className={`min-h-9 items-center justify-between gap-2 rounded-md border bg-card/60 px-3 py-1.5 text-[13px] hover:bg-card focus:outline-none focus:border-primary/40 focus:ring-1 focus:ring-primary/30 transition-colors ${
          fullWidth ? "flex w-full" : "inline-flex max-w-[11rem]"
        } ${narrowed ? "border-primary/40 bg-primary/5" : "border-border"}`}
      >
        <span className="flex items-center gap-2 text-left">
          {picked.length === 1 && !every && picked[0].dot ? (
            <span className={`h-2 w-2 rounded-full shrink-0 ${picked[0].dot}`} />
          ) : null}
          <span
            className={`leading-snug ${narrowed ? "text-foreground" : "text-muted-foreground"}`}
          >
            {triggerLabel}
          </span>
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform duration-200 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      <FloatingMenu
        anchorRef={btnRef}
        open={open}
        onClose={() => {
          setOpen(false);
          setQuery("");
        }}
        width={menuWidth ?? (fullWidth ? (btnRef.current?.offsetWidth ?? undefined) : undefined)}
      >
        <div className="rounded-md border border-border bg-popover shadow-xl overflow-hidden animate-scale-in origin-top">
          {searchable && (
            <div className="relative border-b border-border">
              <SearchIcon className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full h-9 bg-transparent pl-8 pr-3 text-[12px] focus:outline-none"
              />
            </div>
          )}

          <div className="p-1">
            {paged.length === 0 && (
              <div className="px-3 py-6 text-center text-[12px] text-muted-foreground">
                No matches
              </div>
            )}
            {paged.map((o) => {
              const on = values.includes(o.value);
              return (
                <button
                  key={o.value}
                  type="button"
                  onClick={() => toggle(o.value)}
                  className="press w-full flex items-start gap-2 rounded px-2 py-1.5 text-left text-[12px] text-foreground/90 hover:bg-gray-50 transition-colors"
                >
                  <span
                    className={`mt-[1px] grid h-3.5 w-3.5 shrink-0 place-items-center rounded-[3px] border transition-colors ${
                      on
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-white"
                    }`}
                  >
                    {on && (
                      <svg
                        viewBox="0 0 10 8"
                        className="h-2 w-2 fill-none stroke-current stroke-[1.8]"
                      >
                        <path
                          d="M1 4.2 3.5 6.7 9 1.2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    )}
                  </span>
                  {o.icon ? (
                    <span className="mt-[1px] shrink-0">{o.icon}</span>
                  ) : o.dot ? (
                    <span className={`mt-[5px] h-2 w-2 shrink-0 rounded-full ${o.dot}`} />
                  ) : null}
                  {/* No flex-1: the label block is only as wide as its words, so a
                      long name wraps instead of stretching across the menu. */}
                  <span className="leading-snug break-words">{o.label}</span>
                </button>
              );
            })}
          </div>

          {/* Kept through a search even at one page, so the menu does not
              change height as the list narrows. Without a search box the
              list is fixed, so a permanent "1 / 1" between two dead arrows
              is furniture for a journey nobody can take. */}
          {(searchable || totalPages > 1) && (
            <div className="flex items-center justify-between gap-2 border-t border-border px-2 py-1.5 text-[11px] text-muted-foreground">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={safePage <= 1}
                aria-label="Previous page"
                className="press grid h-6 w-6 place-items-center rounded border border-border bg-card/40 enabled:hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <ChevronLeft className="h-3 w-3" />
              </button>
              <span className="tabular-nums">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage >= totalPages}
                aria-label="Next page"
                className="press grid h-6 w-6 place-items-center rounded border border-border bg-card/40 enabled:hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <ChevronRight className="h-3 w-3" />
              </button>
            </div>
          )}

          {/* With every box ticked by default, "Clear selection" alone is a
              one-way door: it empties the list and leaves no way back but
              six clicks. The row flips to Select All once anything is off. */}
          {allWhenEvery && !every ? (
            <button
              type="button"
              onClick={() => onChange(options.map((o) => o.value))}
              className="press w-full border-t border-border px-3 py-2 text-left text-[12px] text-muted-foreground hover:bg-gray-50 hover:text-foreground transition-colors"
            >
              Select All
            </button>
          ) : values.length > 0 ? (
            <button
              type="button"
              onClick={() => onChange([])}
              className="press w-full border-t border-border px-3 py-2 text-left text-[12px] text-muted-foreground hover:bg-gray-50 hover:text-foreground transition-colors"
            >
              Clear selection
            </button>
          ) : null}
        </div>
      </FloatingMenu>
    </div>
  );
}
