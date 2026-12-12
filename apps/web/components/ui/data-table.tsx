'use client';
/**
 * DataTable (Neuralease kit — docs/HUE_UI_KIT.md). A real <table> from `cardsBelow` up; below it each row becomes a
 * card (primary column as the title, the rest as label/value pairs) so the page never scrolls sideways.
 * Client-side sorting on columns that define `sort`. Loading → skeleton rows, no rows → empty state.
 */
import { clsx as cn } from 'clsx';
import { useMemo, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp, ChevronsUpDown, Inbox } from 'lucide-react';

export interface DataColumn<T> {
  key: string;
  header: ReactNode;
  cell: (row: T, index: number) => ReactNode;
  /** value to sort by; makes the header clickable */
  sort?: (row: T) => number | string | null | undefined;
  align?: 'left' | 'right' | 'center';
  /** width hint for the table layout, e.g. 'w-40' */
  className?: string;
  /** the card title on small screens (use on one column, usually the name) */
  primary?: boolean;
  /** hide this column in card mode */
  hideOnCard?: boolean;
  /** hide this column in table mode below a breakpoint (keeps tables calm on tablets) */
  hideBelow?: 'md' | 'lg' | 'xl';
  /** label used in card mode (defaults to header) */
  cardLabel?: ReactNode;
}

type Bp = 'sm' | 'md' | 'lg';
const tableAt: Record<Bp, string> = { sm: 'hidden sm:block', md: 'hidden md:block', lg: 'hidden lg:block' };
const cardsAt: Record<Bp, string> = { sm: 'sm:hidden', md: 'md:hidden', lg: 'lg:hidden' };
const hideCls = { md: 'hidden md:table-cell', lg: 'hidden lg:table-cell', xl: 'hidden xl:table-cell' } as const;
const alignCls = { left: 'text-left', right: 'text-right', center: 'text-center' } as const;

export function DataTable<T>({ columns, rows, rowKey, loading, loadingRows = 5, empty, onRowClick, rowHref, defaultSort, cardsBelow = 'md', dense, caption, className, rowClassName, renderCard, tableClassName }: {
  columns: DataColumn<T>[];
  rows: T[] | null | undefined;
  rowKey: (row: T, index: number) => string;
  loading?: boolean; loadingRows?: number;
  /** shown when rows is empty (defaults to a quiet "Nothing here yet") */
  empty?: ReactNode;
  onRowClick?: (row: T) => void;
  /** navigates to this URL when a row/card is clicked or Enter is pressed */
  rowHref?: (row: T) => string | undefined;
  defaultSort?: { key: string; dir: 'asc' | 'desc' };
  /** below this breakpoint rows render as cards */
  cardsBelow?: Bp;
  dense?: boolean;
  /** accessible caption (visually hidden) */
  caption?: string;
  className?: string;
  rowClassName?: (row: T) => string | undefined;
  /** optional dense mobile row: replaces the label/value card below `cardsBelow` with this content in a divided list */
  renderCard?: (row: T, index: number) => ReactNode;
  /** extra classes for the <table> (e.g. 'table-fixed') */
  tableClassName?: string;
}) {
  const router = useRouter();
  const [sort, setSort] = useState(defaultSort ?? null);
  const sorted = useMemo(() => {
    const list = rows ?? [];
    const col = sort && columns.find((c) => c.key === sort.key);
    if (!col?.sort) return list;
    const get = col.sort;
    return [...list].sort((a, b) => {
      const va = get(a), vb = get(b);
      if (va == null && vb == null) return 0; if (va == null) return 1; if (vb == null) return -1;
      const r = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb));
      return sort!.dir === 'asc' ? r : -r;
    });
  }, [rows, sort, columns]);
  const toggle = (key: string) => setSort((s) => (s?.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'desc' }));
  const primary = columns.find((c) => c.primary) ?? columns[0]!;
  const rest = columns.filter((c) => c !== primary && !c.hideOnCard);
  const clickable = !!(onRowClick || rowHref);
  const go = (r: T) => { if (onRowClick) onRowClick(r); else { const h = rowHref?.(r); if (h) router.push(h); } };

  if (!loading && sorted.length === 0) {
    return (
      <div className={cn('flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line/70 px-4 py-10 text-center text-sm text-fg-subtle', className)}>
        <Inbox className="h-5 w-5" aria-hidden />{empty ?? 'Nothing here yet'}
      </div>
    );
  }

  const py = dense ? 'py-2' : 'py-3';
  return (
    <div className={cn('min-w-0', className)}>
      {/* table mode */}
      <div className={cn(tableAt[cardsBelow], 'overflow-x-auto')}>
        <table className={cn('w-full border-separate border-spacing-0 text-sm', tableClassName)}>
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead>
            <tr>
              {columns.map((c) => {
                const on = sort?.key === c.key;
                return (
                  <th key={c.key} scope="col" aria-sort={on ? (sort!.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                    className={cn('whitespace-nowrap border-b border-line/70 px-3 pb-2.5 pt-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-subtle first:pl-0 last:pr-0', alignCls[c.align ?? 'left'], c.hideBelow && hideCls[c.hideBelow], c.className)}>
                    {c.sort ? (
                      <button type="button" onClick={() => toggle(c.key)} className={cn('inline-flex items-center gap-1 uppercase transition hover:text-fg', on && 'text-fg')}>
                        {c.header}{on ? (sort!.dir === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />) : <ChevronsUpDown className="h-3 w-3 opacity-50" />}
                      </button>
                    ) : c.header}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {loading ? Array.from({ length: loadingRows }, (_, i) => (
              <tr key={i}>{columns.map((c) => <td key={c.key} className={cn('border-b border-line/40 px-3 first:pl-0 last:pr-0', py, c.hideBelow && hideCls[c.hideBelow])}><div className="ax-shimmer h-4 w-full max-w-[140px] rounded bg-ink-800/80" /></td>)}</tr>
            )) : sorted.map((r, i) => (
              <tr key={rowKey(r, i)} onClick={clickable ? () => go(r) : undefined} tabIndex={clickable ? 0 : undefined}
                onKeyDown={clickable ? (e) => { if (e.key === 'Enter') go(r); } : undefined}
                className={cn('group', clickable && 'cursor-pointer', rowClassName?.(r))}>
                {columns.map((c) => (
                  <td key={c.key} className={cn('border-b border-line/40 px-3 align-middle transition-colors first:pl-0 last:pr-0 group-last:border-b-0', py, clickable && 'group-hover:bg-ink-800/40', alignCls[c.align ?? 'left'], c.hideBelow && hideCls[c.hideBelow], c.className)}>
                    {c.cell(r, i)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {/* card mode */}
      {renderCard ? (
        <ul className={cn(cardsAt[cardsBelow], 'divide-y divide-line/40')} aria-label={caption}>
          {loading ? Array.from({ length: Math.min(loadingRows, 4) }, (_, i) => <li key={i} className="py-2.5"><div className="ax-shimmer h-9 rounded-lg bg-ink-800/60" /></li>)
            : sorted.map((r, i) => (
              <li key={rowKey(r, i)} onClick={clickable ? () => go(r) : undefined} tabIndex={clickable ? 0 : undefined}
                onKeyDown={clickable ? (e) => { if (e.key === 'Enter') go(r); } : undefined}
                className={cn('min-w-0 px-1 py-2.5', clickable && 'cursor-pointer active:bg-ink-800/50', rowClassName?.(r))}>
                {renderCard(r, i)}
              </li>
            ))}
        </ul>
      ) : (
      <ul className={cn(cardsAt[cardsBelow], 'space-y-2.5')} aria-label={caption}>
        {loading ? Array.from({ length: Math.min(loadingRows, 3) }, (_, i) => <li key={i} className="ax-shimmer h-24 rounded-xl bg-ink-800/60" />)
          : sorted.map((r, i) => (
            <li key={rowKey(r, i)} onClick={clickable ? () => go(r) : undefined} tabIndex={clickable ? 0 : undefined}
              onKeyDown={clickable ? (e) => { if (e.key === 'Enter') go(r); } : undefined}
              className={cn('hue-panel--inset hue-panel min-w-0 p-3.5', clickable && 'cursor-pointer active:bg-ink-800/50', rowClassName?.(r))}>
              <div className="min-w-0 text-sm font-medium text-fg">{primary.cell(r, i)}</div>
              {rest.length > 0 && (
                <dl className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-2">
                  {rest.map((c) => (
                    <div key={c.key} className="min-w-0">
                      <dt className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-fg-subtle">{c.cardLabel ?? c.header}</dt>
                      <dd className="mt-0.5 min-w-0 break-words text-[13px] text-fg">{c.cell(r, i)}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </li>
          ))}
      </ul>
      )}
    </div>
  );
}
