'use client';
/**
 * Entry intro (about 3 s, once per browser session): a Founding Agent passes knowledge to a robot agent: spectrum
 * particles stream from the Neuralease mark into the robot, a bar fills, the robot's eyes light up, then the page shows.
 *
 * It is server-rendered and timed by CSS (site.css .hi-*), so it never waits for hydration and always fades out on its
 * own. It shows only when the inline script in the site layout set html[data-anim] and did not set
 * html[data-intro="skip"] (already seen this session, or reduced motion). Click, Enter, Escape or "Skip" ends it early.
 */
import { useEffect, useState } from 'react';
import { LogoMark } from '@/components/brand/Logo';
import { HIVE_SPECTRUM } from '@/components/brand/hex';
import { RobotFigure } from './Robot';

const TOTAL_MS = 3400;

export function HueIntro() {
  const [gone, setGone] = useState(false);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (document.documentElement.dataset.intro === 'skip') { setGone(true); return; }
    const t = window.setTimeout(() => setGone(true), TOTAL_MS);
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' || e.key === 'Enter') skip(); };
    window.addEventListener('keydown', key);
    return () => { window.clearTimeout(t); window.removeEventListener('keydown', key); };
  }, []);

  function skip() {
    setLeaving(true);
    window.setTimeout(() => setGone(true), 320);
  }

  if (gone) return null;
  return (
    <div className={`hi-overlay ${leaving ? 'hi-leaving' : ''}`} onClick={skip} role="presentation">
      <div className="hi-stage" aria-hidden>
        <div className="hi-row">
          <figure className="hi-node hi-node--master">
            <span className="hi-ring"><LogoMark size={76} /></span>
            <figcaption>Founding Agent</figcaption>
          </figure>

          <div className="hi-stream">
            <span className="hi-track" />
            {Array.from({ length: 9 }, (_, i) => (
              <span key={i} className="hi-bit" style={{ background: HIVE_SPECTRUM[i % 7], animationDelay: `${0.5 + i * 0.11}s` }} />
            ))}
          </div>

          <figure className="hi-node hi-node--agent">
            <span className="hi-robot">
              <svg viewBox="40 -20 280 350" width="112" height="140"><RobotFigure id="hi-rb" /></svg>
            </span>
            <figcaption>Your agent</figcaption>
          </figure>
        </div>

        <div className="hi-bar"><span /></div>
        <p className="hi-cap"><span className="hi-cap-a">Transferring knowledge…</span><span className="hi-cap-b">Knowledge transferred</span></p>
        <p className="hi-brand">Neuralease <span>Agent University</span></p>
      </div>
      <button type="button" className="hi-skip" onClick={(e) => { e.stopPropagation(); skip(); }}>Skip</button>
    </div>
  );
}
