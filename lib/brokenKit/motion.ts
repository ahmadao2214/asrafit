/** How kit breaks and mends. Breaking falls, mending springs back. */
import { clamp } from '../boardInk/geometry'
import type { KitMoment } from './kit'

/** Goes just past the end, then settles on it. */
export function easeOutBack(share: number): number {
  const over = 1.70158
  return 1 + (over + 1) * (share - 1) ** 3 + over * (share - 1) ** 2
}

/** Speeds up like something dropped. */
export function falling(share: number): number {
  return share * share
}

export interface BreakTiming {
  breakAt?: number
  breakMs?: number
  breakEase?: (share: number) => number
  fixAt?: number
  fixMs?: number
  fixEase?: (share: number) => number
}

/** 1 is broken, 0 is whole. Mending can go a little below 0 before it settles. */
export function brokenShare(
  { ms, fixing, still }: KitMoment,
  {
    breakAt = 150,
    breakMs = 620,
    breakEase = falling,
    fixAt = 120,
    fixMs = 820,
    fixEase = easeOutBack,
  }: BreakTiming = {}
): number {
  if (still) return fixing ? 0 : 1
  return fixing
    ? 1 - fixEase(clamp((ms - fixAt) / fixMs))
    : breakEase(clamp((ms - breakAt) / breakMs))
}

/** How far through a stretch of time we are, as 0 to 1. */
export function shareOf(ms: number, start: number, length: number): number {
  return clamp((ms - start) / length)
}

/** A shake that starts when something lands and dies away. Only while breaking. */
export function rattle(
  { ms, fixing, still }: KitMoment,
  landsAt: number,
  fadeMs = 170,
  beat = 70
): number {
  const since = ms - landsAt
  if (since <= 0 || still || fixing) return 0
  return Math.exp(-since / fadeMs) * Math.sin(since / beat)
}

/** A slow back and forth that never stops, for loose ends. 0 with Reduce Motion. */
export function sway({ clock, still }: KitMoment, beat: number, phase = 0): number {
  return still ? 0 : Math.sin(clock / beat + phase)
}
