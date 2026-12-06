import Link from "next/link";
import { Icon } from "./Icon";
import { cx } from "@/lib/format";

export function Pagination({
  page,
  pageSize,
  total,
  basePath,
  params,
}: {
  page: number;
  pageSize: number;
  total: number;
  basePath: string;
  params: Record<string, string | undefined>;
}) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(total, page * pageSize);

  const href = (target: number) => {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value && key !== "page") search.set(key, value);
    }
    if (target > 1) search.set("page", String(target));
    const query = search.toString();
    return query ? `${basePath}?${query}` : basePath;
  };

  const pages: number[] = [];
  const from = Math.max(1, Math.min(page - 1, totalPages - 2));
  for (let index = from; index <= Math.min(totalPages, from + 2); index += 1) pages.push(index);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-sand px-4 py-3">
      <p className="tnum text-xs text-warm-grey">
        {total === 0 ? "No results" : `Showing ${start}–${end} of ${total}`}
      </p>
      <nav className="flex items-center gap-1" aria-label="Pagination">
        <Link
          href={href(Math.max(1, page - 1))}
          aria-disabled={page <= 1}
          className={cx(
            "inline-flex h-8 w-8 items-center justify-center rounded border border-sand text-ink transition-colors",
            page <= 1 ? "pointer-events-none opacity-40" : "hover:bg-parchment"
          )}
          aria-label="Previous page"
        >
          <Icon name="chevronLeft" size={14} />
        </Link>
        {pages.map((entry) => (
          <Link
            key={entry}
            href={href(entry)}
            aria-current={entry === page ? "page" : undefined}
            className={cx(
              "tnum inline-flex h-8 min-w-8 items-center justify-center rounded border px-2 text-xs transition-colors",
              entry === page ? "border-ink bg-ink text-paper" : "border-sand text-ink hover:bg-parchment"
            )}
          >
            {entry}
          </Link>
        ))}
        <Link
          href={href(Math.min(totalPages, page + 1))}
          aria-disabled={page >= totalPages}
          className={cx(
            "inline-flex h-8 w-8 items-center justify-center rounded border border-sand text-ink transition-colors",
            page >= totalPages ? "pointer-events-none opacity-40" : "hover:bg-parchment"
          )}
          aria-label="Next page"
        >
          <Icon name="chevronRight" size={14} />
        </Link>
      </nav>
    </div>
  );
}
