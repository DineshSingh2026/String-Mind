/**
 * Server-safe word splitter for headline choreography. Walks a ReactNode tree and wraps every word of every string in
 * <span class="w" style="--i:n">, keeping element wrappers (e.g. the spectrum <span>) intact. The animation itself is
 * pure CSS (living.css), gated on html[data-anim] / [data-inview], so the server HTML is always fully visible.
 */
import { Children, cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react';

export function splitWords(node: ReactNode, start = 0): { out: ReactNode; next: number } {
  let i = start;
  const walk = (n: ReactNode, key: string): ReactNode => {
    if (typeof n === 'string') {
      const parts = n.split(/(\s+)/);
      return parts.map((p, k) => (p.trim() === '' ? p : <span key={`${key}-${k}`} className="w" style={{ ['--i' as string]: i++ }}>{p}</span>));
    }
    if (typeof n === 'number') return <span key={key} className="w" style={{ ['--i' as string]: i++ }}>{n}</span>;
    if (Array.isArray(n)) return n.map((c, k) => walk(c, `${key}.${k}`));
    if (isValidElement(n)) {
      const el = n as ReactElement<{ children?: ReactNode; className?: string; style?: Record<string, unknown> }>;
      if (el.props.children == null) return el;
      // background-clip:text can't paint transformed children, so a spectrum span animates as one unit
      if (typeof el.props.className === 'string' && el.props.className.includes('hue-spectrum-text')) {
        return cloneElement(el, { key, className: `${el.props.className} w`, style: { ...(el.props.style ?? {}), ['--i' as string]: i++ } });
      }
      const kids = Children.toArray(el.props.children);
      return cloneElement(el, { key }, ...kids.map((c, k) => walk(c, `${key}.${k}`)));
    }
    return n;
  };
  const out = walk(node, 'w');
  return { out, next: i };
}

export function Words({ children }: { children: ReactNode }) {
  return <>{splitWords(children).out}</>;
}
