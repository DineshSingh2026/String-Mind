'use client';
/**
 * Client boundary that lazy-loads the film (ssr:false). Until the chunk arrives, the stage shows the film's own
 * opening shot (the static hive, with the seeded session's domain lit) in the same aspect box, plus a bar of the
 * same height — so nothing shifts when the film takes over.
 */
import dynamic from 'next/dynamic';
import type { TrainingFilmProps } from './TrainingFilm';
import { STAGE_BOX } from './FilmStoryboard';
import { HivePoster } from './HivePoster';
import { cx } from '../../primitives';

function Poster({ hero }: { hero: boolean }) {
  return (
    <div className={cx('relative overflow-hidden border border-white/[0.08] bg-ink-950', hero ? 'rounded-[20px] sm:rounded-[26px]' : 'rounded-[22px] sm:rounded-[28px]')}>
      <div className={cx('film-stage relative w-full overflow-hidden', STAGE_BOX)}>
        <div aria-hidden className="hue-hairline absolute inset-x-0 top-0 z-20" />
        <div aria-hidden className="film-stage-bg absolute inset-0 -z-10" />
        <HivePoster />
      </div>
      {hero && <div aria-hidden className="film-bar h-[108px] border-t border-white/[0.08] md:h-[62px]" />}
    </div>
  );
}

const FilmHeroChunk = dynamic(() => import('./TrainingFilm'), { ssr: false, loading: () => <Poster hero /> });
const FilmAnnotatedChunk = dynamic(() => import('./TrainingFilm'), { ssr: false, loading: () => <Poster hero={false} /> });

export function FilmStage(props: TrainingFilmProps) {
  return props.mode === 'annotated' ? <FilmAnnotatedChunk {...props} /> : <FilmHeroChunk {...props} />;
}
