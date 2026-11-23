'use client';
/**
 * Listbox select (Dashboard Language v2 §F13): replaces every native <select>. Drop-in compatible with the old
 * `<Select value onChange={(e) => e.target.value}>` + `<option>` children API, so call sites need no change.
 * S4 popover, keyboard navigation (↑ ↓ Home End Enter Esc, type-ahead), a hidden input keeps `name` working in forms.
 */
import {
  Children, Fragment, forwardRef, isValidElement, useEffect, useId, useImperativeHandle, useMemo, useRef, useState,
  type ChangeEvent, type ReactElement, type ReactNode, type SelectHTMLAttributes,
} from 'react';
import { createPortal } from 'react-dom';
import { clsx as cn } from 'clsx';
import { Check, ChevronDown } from 'lucide-react';

interface Opt { value: string; label: ReactNode; text: string; disabled?: boolean; group?: string }

function textOf(n: ReactNode): string {
  if (n == null || typeof n === 'boolean') return '';
  if (typeof n === 'string' || typeof n === 'number') return String(n);
  if (Array.isArray(n)) return n.map(textOf).join('');
  if (isValidElement(n)) return textOf((n.props as { children?: ReactNode }).children);
  return '';
}
function collect(children: ReactNode, group?: string, out: Opt[] = []): Opt[] {
  Children.forEach(children, (c) => {
    if (!isValidElement(c)) return;
    const el = c as ReactElement<{ value?: string | number; children?: ReactNode; disabled?: boolean; label?: string }>;
    if (el.type === 'option') {
      const v = el.props.value ?? textOf(el.props.children);
      out.push({ value: String(v), label: el.props.children, text: textOf(el.props.children), disabled: el.props.disabled, group });
    } else if (el.type === 'optgroup') collect(el.props.children, el.props.label, out);
    else if (el.type === Fragment) collect(el.props.children, group, out);
  });
  return out;
}

export type SelectProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, 'value' | 'defaultValue'> & { value?: string | number | readonly string[]; defaultValue?: string | number; size?: 'sm' | 'md' };

/** Custom listbox with the native <select> props. `onChange` receives `{ target: { value, name } }`. */
export const Select = forwardRef<HTMLSelectElement | null, SelectProps>(function Select({ className, children, value, defaultValue, onChange, disabled, id, name, required, size = 'md', ...rest }, ref) {
  const opts = useMemo(() => collect(children), [children]);
  const [inner, setInner] = useState<string>(String(defaultValue ?? opts[0]?.value ?? ''));
  const current = value != null ? String(value) : inner;
  const sel = opts.find((o) => o.value === current) ?? null;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState<{ left: number; top: number; width: number; up: boolean } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const typed = useRef({ s: '', t: 0 });
  const uid = useId();
  const lid = `${id ?? uid}-list`;
  useImperativeHandle(ref, () => btn.current as unknown as HTMLSelectElement);

  const place = () => {
    const r = btn.current?.getBoundingClientRect(); if (!r) return;
    const h = Math.min(320, opts.length * 38 + 12);
    const up = r.bottom + h + 8 > window.innerHeight && r.top > h + 8;
    setPos({ left: Math.max(8, Math.min(r.left, window.innerWidth - Math.max(r.width, 200) - 8)), top: up ? r.top - h - 6 : r.bottom + 6, width: Math.max(r.width, 200), up });
  };
  const openList = () => { if (disabled) return; place(); setActive(Math.max(0, opts.findIndex((o) => o.value === current))); setOpen(true); };
  const choose = (o: Opt) => {
    if (o.disabled) return;
    if (value == null) setInner(o.value);
    setOpen(false);
    btn.current?.focus();
    if (o.value !== current) onChange?.({ target: { value: o.value, name: name ?? '' }, currentTarget: { value: o.value, name: name ?? '' } } as unknown as ChangeEvent<HTMLSelectElement>);
  };
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!btn.current?.contains(e.target as Node) && !list.current?.contains(e.target as Node)) setOpen(false); };
    const re = () => place();
    document.addEventListener('mousedown', close); window.addEventListener('resize', re); window.addEventListener('scroll', re, true);
    return () => { document.removeEventListener('mousedown', close); window.removeEventListener('resize', re); window.removeEventListener('scroll', re, true); };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (open) list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' }); }, [active, open]);

  const move = (d: number) => {
    let i = active;
    for (let k = 0; k < opts.length; k++) { i = (i + d + opts.length) % opts.length; if (!opts[i]!.disabled) break; }
    setActive(i);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); openList(); }
      return;
    }
    if (e.key === 'Escape') { e.preventDefault(); setOpen(false); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === 'Home') { e.preventDefault(); setActive(0); }
    else if (e.key === 'End') { e.preventDefault(); setActive(opts.length - 1); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); const o = opts[active]; if (o) choose(o); }
    else if (e.key === 'Tab') setOpen(false);
    else if (e.key.length === 1) {
      const now = Date.now(); typed.current = { s: (now - typed.current.t < 600 ? typed.current.s : '') + e.key.toLowerCase(), t: now };
      const i = opts.findIndex((o) => o.text.toLowerCase().startsWith(typed.current.s)); if (i >= 0) setActive(i);
    }
  };

  return (
    <>
      <button ref={btn} id={id} type="button" role="combobox" aria-haspopup="listbox" aria-expanded={open} aria-controls={lid} disabled={disabled}
        aria-label={rest['aria-label']} aria-labelledby={rest['aria-labelledby']} title={rest.title}
        onClick={() => (open ? setOpen(false) : openList())} onKeyDown={onKey}
        className={cn('inline-flex w-full min-w-0 items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-ink-800/70 text-left text-fg transition hover:border-white/[0.16] focus-visible:outline-none disabled:opacity-60',
          size === 'sm' ? 'h-8 px-2.5 text-xs' : 'h-10 px-3 text-sm', open && 'border-white/20', className)}>
        <span className={cn('min-w-0 truncate', !sel?.value && 'text-fg-subtle')}>{sel?.label ?? <span className="text-fg-subtle">Select…</span>}</span>
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-fg-subtle transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      {name && <input type="hidden" name={name} value={current} required={required} />}
      {open && pos && typeof document !== 'undefined' && createPortal(
        <ul ref={list} id={lid} role="listbox" aria-activedescendant={`${lid}-${active}`} tabIndex={-1}
          className="s4 fixed z-[80] max-h-[320px] overflow-y-auto p-1.5 text-sm" style={{ left: pos.left, top: pos.top, width: pos.width }}>
          {opts.map((o, i) => (
            <li key={`${o.value}-${i}`} id={`${lid}-${i}`} data-i={i} role="option" aria-selected={o.value === current} aria-disabled={o.disabled || undefined}
              onMouseEnter={() => setActive(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => choose(o)}
              className={cn('flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 transition-colors', i === active && 'bg-white/[0.06]', o.value === current ? 'text-fg' : 'text-fg-muted', o.disabled && 'cursor-not-allowed opacity-40')}>
              <span className="min-w-0 flex-1 truncate">{o.label}</span>
              {o.value === current && <Check className="h-3.5 w-3.5 shrink-0 text-gold" aria-hidden />}
            </li>
          ))}
        </ul>, document.body)}
    </>
  );
});
