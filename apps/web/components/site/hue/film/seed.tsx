'use client';
/** Hands the server-prefetched film session (see serverSeed.ts) to every film consumer on the page. */
import { createContext, useContext, type ReactNode } from 'react';
import type { FilmSeed } from './serverSeed';

const Ctx = createContext<FilmSeed | null>(null);

export function FilmSeedProvider({ seed, children }: { seed: FilmSeed | null; children: ReactNode }) {
  return <Ctx.Provider value={seed}>{children}</Ctx.Provider>;
}

export function useFilmSeed(): FilmSeed | null {
  return useContext(Ctx);
}
