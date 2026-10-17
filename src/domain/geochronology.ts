import type { CladeNode, GeologicalPeriodFilter } from '../types/lineage.ts';

/**
 * Pure, side-effect-free geochronology helpers (timeline scale, period bounds,
 * and per-taxon temporal status). No DOM, no network, no global state —
 * directly unit-testable via `node --test`.
 */

export type ConcretePeriod = Exclude<GeologicalPeriodFilter, 'all'>;

/** Origin of Life horizon used as the far-left (`0`) end of the timeline scrubber. */
export const MAX_AGE_MA = 4200.0;

/** Power-law exponent that expands the Phanerozoic on the 0–1000 slider. */
const SLIDER_EXPONENT = 0.35;

/** Maps an age in Ma to the left-to-right slider value (`4,200 Ma` → `0`, `0 Ma` → `1000`). */
export function ageMaToSlider(ageMa: number): number {
  const clamped = Math.max(0, Math.min(MAX_AGE_MA, ageMa));
  const ageNorm = Math.pow(clamped / MAX_AGE_MA, SLIDER_EXPONENT);
  return Math.round((1 - ageNorm) * 1000);
}

/** Inverse of {@link ageMaToSlider}. */
export function sliderToAgeMa(sliderVal: number): number {
  const ageNorm = Math.max(0, Math.min(1, 1 - sliderVal / 1000));
  const raw = Math.pow(ageNorm, 1 / SLIDER_EXPONENT) * MAX_AGE_MA;
  return raw < 10 ? Number(raw.toFixed(2)) : Number(raw.toFixed(1));
}

/** `[startMa (older), endMa (younger)]` for each selectable period filter. */
export const PERIOD_BOUNDS: Record<GeologicalPeriodFilter, [number, number]> = {
  all: [4200, 0],
  Precambrian: [4200, 541],
  Cambrian: [541, 485],
  'Ordovician-Silurian': [485, 419],
  Devonian: [419, 358.9],
  Carboniferous: [358.9, 298.9],
  Permian: [298.9, 251.9],
  Triassic: [251.9, 201.4],
  Jurassic: [201.4, 145.0],
  Cretaceous: [145.0, 66.0],
  'Paleogene-Neogene': [66.0, 2.58],
  'Quaternary-Modern': [2.58, 0.0],
};

export function ageMaToGeologicalPeriod(ageMa: number): ConcretePeriod {
  if (ageMa > 541) return 'Precambrian';
  if (ageMa > 485) return 'Cambrian';
  if (ageMa > 419) return 'Ordovician-Silurian';
  if (ageMa > 358.9) return 'Devonian';
  if (ageMa > 298.9) return 'Carboniferous';
  if (ageMa > 251.9) return 'Permian';
  if (ageMa > 201.4) return 'Triassic';
  if (ageMa > 145.0) return 'Jurassic';
  if (ageMa > 66.0) return 'Cretaceous';
  if (ageMa > 2.58) return 'Paleogene-Neogene';
  return 'Quaternary-Modern';
}

export function getRepresentativeAgeMa(node: CladeNode): number {
  if (!node.extinct && node.stratigraphy.lateAgeMa === 0) {
    if (node.stratigraphy.period === 'Quaternary-Modern' || node.stratigraphy.earlyAgeMa <= 10) {
      return 0.0;
    }
    return node.stratigraphy.earlyAgeMa;
  }
  const mid = (node.stratigraphy.earlyAgeMa + node.stratigraphy.lateAgeMa) / 2;
  return mid < 1 ? Number(mid.toFixed(2)) : Number(mid.toFixed(1));
}

const CONCRETE_PERIODS = new Set<string>(
  Object.keys(PERIOD_BOUNDS).filter((p) => p !== 'all'),
);

export function getCladeGeologicalPeriod(node: CladeNode): ConcretePeriod {
  const p = node.stratigraphy.period;
  if (CONCRETE_PERIODS.has(p)) {
    return p as ConcretePeriod;
  }
  if (p.includes('Hadean') || p.includes('Archean') || p.includes('Proterozoic') || p.includes('Ediacaran')) {
    return 'Precambrian';
  }
  if (p.includes('Ordovician') || p.includes('Silurian')) {
    return 'Ordovician-Silurian';
  }
  if (p.includes('Paleogene') || p.includes('Neogene') || p.includes('Miocene') || p.includes('Pliocene')) {
    return 'Paleogene-Neogene';
  }
  if (p.includes('Quaternary') || p.includes('Pleistocene') || p.includes('Holocene')) {
    return 'Quaternary-Modern';
  }
  return ageMaToGeologicalPeriod(getRepresentativeAgeMa(node));
}

/** True when the taxon's stratigraphic range overlaps the given period filter. */
export function overlapsPeriod(node: CladeNode, periodFilter: GeologicalPeriodFilter): boolean {
  if (periodFilter === 'all') return true;
  const [maxAge, minAge] = PERIOD_BOUNDS[periodFilter];
  return node.stratigraphy.earlyAgeMa > minAge && node.stratigraphy.lateAgeMa < maxAge;
}

export type TemporalPresentationState = 'extant' | 'unoriginated' | 'extinct';

/** The slice of explorer state that determines temporal presentation. */
export interface TemporalContext {
  periodFilter: GeologicalPeriodFilter;
  scrubbedAgeMa: number;
}

export interface TaxonTemporalStatus {
  status: TemporalPresentationState;
  shortBadge: string;
  label: string;
}

/**
 * Evaluates whether a taxon is extant (alive), not yet originated (grayed out),
 * or already extinct (red-tinted) relative to the active period filter or scrubbed timeline horizon.
 */
export function getTaxonTemporalStatus(node: CladeNode, ctx: TemporalContext): TaxonTemporalStatus {
  const fad = node.stratigraphy.earlyAgeMa;
  const lad = node.stratigraphy.lateAgeMa;

  if (ctx.periodFilter !== 'all') {
    const [periodStartMa, periodEndMa] = PERIOD_BOUNDS[ctx.periodFilter];
    if (periodEndMa >= fad) {
      return {
        status: 'unoriginated',
        shortBadge: '⏳ PRE',
        label: `Did not exist yet in ${ctx.periodFilter} (originated later at ${fad} Ma)`,
      };
    }
    if (periodStartMa <= lad || (lad === 0 && node.extinct && periodStartMa <= 0)) {
      return {
        status: 'extinct',
        shortBadge: '† EXT',
        label: `Already extinct by ${ctx.periodFilter} (last appearance at ${lad} Ma)`,
      };
    }
    return {
      status: 'extant',
      shortBadge: '● LIVE',
      label: `Extant / Active during ${ctx.periodFilter} (${fad}–${lad} Ma)`,
    };
  }

  const horizonMa = ctx.scrubbedAgeMa;
  if (horizonMa > fad) {
    return {
      status: 'unoriginated',
      shortBadge: '⏳ PRE',
      label: `Did not exist yet at ${horizonMa} Ma (originated at ${fad} Ma)`,
    };
  }
  if (horizonMa < lad || (horizonMa === 0 && node.extinct && lad === 0)) {
    return {
      status: 'extinct',
      shortBadge: '† EXT',
      label: `Already extinct by ${horizonMa} Ma (extinct at ${lad} Ma)`,
    };
  }
  return {
    status: 'extant',
    shortBadge: '● LIVE',
    label: `Extant / Active at ${horizonMa} Ma (${fad}–${lad} Ma)`,
  };
}
