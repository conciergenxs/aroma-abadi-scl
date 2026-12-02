/**
 * The pager a sidebar list wears: how much of it you are looking at on the
 * left, the two steps through it on the right.
 *
 * One component rather than a copy per rail. Contacts had the only one, and
 * the Inbox's labels needed the same thing at a different page size, which
 * is exactly how two of these start agreeing on nothing.
 *
 * `pageSize` is the caller's because a rail's height is the caller's: the
 * Contacts rail stacks several lists and gives each five, the Inbox gives
 * its labels ten.
 */
export function SidebarPager({
  page,
  total,
  pageSize,
  onChange,
}: {
  /** 1-based. */
  page: number;
  total: number;
  pageSize: number;
  onChange: (page: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  return (
    <div className="flex items-center justify-between px-3 pt-2 text-[12px] text-muted-foreground">
      <span className="tabular-nums">
        {from}–{to} of {total}
      </span>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onChange(page - 1)}
          disabled={page <= 1}
          aria-label="Previous page"
          className="tap press h-6 w-6 grid place-items-center rounded border border-border hover:bg-gray-50 disabled:opacity-40 disabled:hover:bg-transparent transition-colors"
        >
          ‹
        </button>
        <button
          type="button"
          onClick={() => onChange(page + 1)}
          disabled={page >= pages}
          aria-label="Next page"
          className="tap press h-6 w-6 grid place-items-center rounded border border-border hover:bg-gray-50 disabled:opacity-40 disabled:hover:bg-transparent transition-colors"
        >
          ›
        </button>
      </div>
    </div>
  );
}

/** Keeps a page in range after the list behind it shrinks — deleting the
 *  last label on page 3 should land you on page 2, not on an empty rail. */
export function clampSidebarPage(page: number, total: number, pageSize: number): number {
  return Math.min(Math.max(1, page), Math.max(1, Math.ceil(total / pageSize)));
}
