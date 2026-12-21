/**
 * GO / NOT GO (HI) working thread plug gages for 60° internal threads, with the wire size and
 * measurement over wires needed to make them.
 *
 * Limits per ASME B1.2 (formulas as listed in Machinery's Handbook 31, Table 5):
 *   GO      pitch dia = min internal pitch dia, tolerance plus;   major = min internal major, plus
 *   NOT GO  pitch dia = max internal pitch dia, tolerance minus;  major = max internal PD + H/2, minus
 * Class X tolerances are the inch W/X table reproduced in gage makers' catalogs.
 */

import type { Limits, ThreadFamily, ThreadResult } from "../types.js";
import {
  bestWire,
  measurementOverWires,
  WIRE_MAX_FACTOR_60,
  WIRE_MIN_FACTOR_60,
} from "./geometry.js";

/** Class X row (inches). Pitch-diameter columns: to 1-1/2, over 1-1/2 to 4, over 4 to 8 in. */
interface XRow { tpi: number; major: [number, number]; pd: [number, number, number]; }

// NaN = the published table gives no value for that pitch/diameter combination.
const X = (tpi: number, m4: number, mOver: number, a: number, b: number, c: number): XRow =>
  ({ tpi, major: [m4, mOver], pd: [a, b, c] });
const X_TABLE: XRow[] = [
  X(80, 0.0003, NaN, 0.0002, NaN, NaN),
  X(72, 0.0003, NaN, 0.0002, NaN, NaN),
  X(64, 0.0004, NaN, 0.0002, NaN, NaN),
  X(56, 0.0004, NaN, 0.0002, 0.0003, NaN),
  X(48, 0.0004, NaN, 0.0002, 0.0003, NaN),
  X(44, 0.0004, NaN, 0.0002, 0.0003, NaN),
  X(40, 0.0004, NaN, 0.0002, 0.0003, NaN),
  X(36, 0.0004, NaN, 0.0002, 0.0003, NaN),
  X(32, 0.0005, 0.0007, 0.0003, 0.0004, 0.0005),
  X(28, 0.0005, 0.0007, 0.0003, 0.0004, 0.0005),
  X(24, 0.0005, 0.0007, 0.0003, 0.0004, 0.0005),
  X(20, 0.0005, 0.0007, 0.0003, 0.0004, 0.0005),
  X(18, 0.0005, 0.0007, 0.0003, 0.0004, 0.0005),
  X(16, 0.0006, 0.0009, 0.0003, 0.0004, 0.0006),
  X(14, 0.0006, 0.0009, 0.0003, 0.0004, 0.0006),
  X(13, 0.0006, 0.0009, 0.0003, 0.0004, 0.0006),
  X(12, 0.0006, 0.0009, 0.0003, 0.0004, 0.0006),
  X(11, 0.0006, 0.0009, 0.0003, 0.0004, 0.0006),
  X(10, 0.0006, 0.0009, 0.0003, 0.0004, 0.0006),
  X(9, 0.0007, 0.0011, 0.0003, 0.0004, 0.0006),
  X(8, 0.0007, 0.0011, 0.0004, 0.0005, 0.0006),
  X(7, 0.0007, 0.0011, 0.0004, 0.0005, 0.0006),
  X(6, 0.0008, 0.0013, 0.0004, 0.0005, 0.0006),
  X(5, 0.0008, 0.0013, NaN, 0.0005, 0.0006),
  X(4.5, 0.0008, 0.0013, NaN, 0.0005, 0.0006),
  X(4, 0.0009, 0.0015, NaN, 0.0005, 0.0006),
];

const FAMILIES: ReadonlySet<ThreadFamily> =
  new Set<ThreadFamily>(["UN", "UNR", "UNJ", "STI_UN", "M", "MJ", "STI_M"]);

export interface XTolerance {
  pitchDiameter: number;
  majorDiameter: number;
  /** True when the pitch is not a row of the inch table and the next finer (tighter) row is used. */
  substituted: boolean;
}

/** Class X tolerances in inches, or null where the table has no value. */
export function classXTolerance(diameterInch: number, tpi: number): XTolerance | null {
  if (!(diameterInch > 0) || !(tpi > 0)) return null;
  // Rows run fine to coarse; the last one at least as fine as this pitch is exact or conservative.
  const rows = X_TABLE.filter((r) => r.tpi >= tpi - 1e-6);
  const row = rows[rows.length - 1];
  if (!row || tpi < 4 - 1e-6 || diameterInch > 8) return null;
  const pitchDiameter = row.pd[diameterInch <= 1.5 ? 0 : diameterInch <= 4 ? 1 : 2];
  const majorDiameter = row.major[diameterInch <= 4 ? 0 : 1];
  if (!Number.isFinite(pitchDiameter) || !Number.isFinite(majorDiameter)) return null;
  return { pitchDiameter, majorDiameter, substituted: Math.abs(row.tpi - tpi) > 1e-6 };
}

export interface PlugMember {
  majorDiameter: Limits;
  pitchDiameter: Limits;
  /** Three-wire measurement limits for the wire in use. */
  mow: Limits;
}

export interface PlugGageResult {
  go: PlugMember;
  notGo: PlugMember;
  bestWire: number;
  minWire: number;
  maxWire: number;
  /** Wire the measurements are computed for: the one supplied, else the best wire. */
  wire: number;
  wireInRange: boolean;
  tolerance: XTolerance;
}

/**
 * Plug gage limits for an internal-thread result, in its native units and unrounded: gage
 * tolerances are as small as 0.0002", so rounding belongs at display.
 */
export function plugGage(
  r: ThreadResult,
  wireInUse?: number,
): PlugGageResult | { unavailable: string } {
  if (!FAMILIES.has(r.family)) {
    return { unavailable: "Plug gage sizes are available for Unified, metric M/MJ and STI threads only." };
  }
  const pd = r.pitchDiameter.internal;
  const major = r.majorDiameter.internal;
  if (!pd || !major) return { unavailable: "No internal thread limits for this selection." };

  const scale = r.units === "metric" ? 25.4 : 1;
  const x = classXTolerance(r.majorDiameter.basic / scale, scale / r.pitch);
  if (!x) return { unavailable: "The Class X tolerance table has no value for this diameter and pitch." };
  const tolerance = {
    ...x, pitchDiameter: x.pitchDiameter * scale, majorDiameter: x.majorDiameter * scale,
  };

  const p = r.pitch;
  const best = bestWire(p, 60);
  const minWire = WIRE_MIN_FACTOR_60 * p;
  const maxWire = WIRE_MAX_FACTOR_60 * p;
  const wire = wireInUse !== undefined && wireInUse > 0 ? wireInUse : best;
  const member = (majorDiameter: Limits, pitchDiameter: Limits): PlugMember => ({
    majorDiameter,
    pitchDiameter,
    mow: {
      max: measurementOverWires(pitchDiameter.max, wire, p, 60),
      min: measurementOverWires(pitchDiameter.min, wire, p, 60),
    },
  });
  const hiMajor = pd.max + r.fundamentalHeight / 2;

  return {
    go: member(
      { min: major.min, max: major.min + tolerance.majorDiameter },
      { min: pd.min, max: pd.min + tolerance.pitchDiameter },
    ),
    notGo: member(
      { min: hiMajor - tolerance.majorDiameter, max: hiMajor },
      { min: pd.max - tolerance.pitchDiameter, max: pd.max },
    ),
    bestWire: best,
    minWire,
    maxWire,
    wire,
    wireInRange: wire >= minWire && wire <= maxWire,
    tolerance,
  };
}
