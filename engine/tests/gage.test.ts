import { describe, it, expect } from "vitest";
import { calculate, classXTolerance, plugGage, type PlugGageResult } from "../src/index.js";
import type { ThreadInput } from "../src/index.js";

const gage = (input: ThreadInput, wire?: number): PlugGageResult => {
  const g = plugGage(calculate(input), wire);
  if ("unavailable" in g) throw new Error(g.unavailable);
  return g;
};
const quarter20: ThreadInput = { family: "UN", majorDiameter: 0.25, tpi: 20, classOfFit: "2B" };

describe("1/4-20 UNC 2B plug gage", () => {
  const g = gage(quarter20);
  it("GO pitch diameter 0.2175 +0.0003", () => {
    expect(g.go.pitchDiameter.min).toBeCloseTo(0.2175, 6);
    expect(g.go.pitchDiameter.max).toBeCloseTo(0.2178, 6);
  });
  it("NO-GO pitch diameter 0.2224 -0.0003 (gage supplier chart)", () => {
    expect(g.notGo.pitchDiameter.max).toBeCloseTo(0.2224, 6);
    expect(g.notGo.pitchDiameter.min).toBeCloseTo(0.2221, 6);
  });
  it("GO major 0.2500 +0.0005", () => {
    expect(g.go.majorDiameter.min).toBeCloseTo(0.25, 6);
    expect(g.go.majorDiameter.max).toBeCloseTo(0.2505, 6);
  });
  it("NO-GO major = max PD + H/2, tolerance minus", () => {
    expect(g.notGo.majorDiameter.max).toBeCloseTo(0.2224 + 0.4330127 * 0.05, 6);
    expect(g.notGo.majorDiameter.max - g.notGo.majorDiameter.min).toBeCloseTo(0.0005, 8);
  });
  it("best wire 0.02887 and GO MOW = PD + 3w - 0.866025p", () => {
    expect(g.bestWire).toBeCloseTo(0.02887, 5);
    expect(g.go.mow.min).toBeCloseTo(0.2175 + 3 * 0.0288675 - 0.0433013, 6);
  });
  it("NO-GO 3B pitch diameter 0.2211 (gage supplier chart)", () => {
    expect(gage({ ...quarter20, classOfFit: "3B" }).notGo.pitchDiameter.max).toBeCloseTo(0.2211, 6);
  });
});

describe("wire actually used", () => {
  it("shifts MOW by three times the wire difference", () => {
    const a = gage(quarter20, 0.029);
    const b = gage(quarter20, 0.032);
    expect(b.go.mow.max - a.go.mow.max).toBeCloseTo(0.009, 8);
    expect(b.wireInRange).toBe(true);
  });
  it("flags a wire that cannot seat on the flanks", () => {
    expect(gage(quarter20, 0.02).wireInRange).toBe(false);
    expect(gage(quarter20, 0.05).wireInRange).toBe(false);
  });
});

describe("Class X tolerance lookup", () => {
  it("follows the diameter breaks", () => {
    expect(classXTolerance(1.5, 8)?.pitchDiameter).toBe(0.0004);
    expect(classXTolerance(1.501, 8)?.pitchDiameter).toBe(0.0005);
    expect(classXTolerance(4.5, 8)).toMatchObject({ pitchDiameter: 0.0006, majorDiameter: 0.0011 });
  });
  it("uses the next finer row for pitches not in the table", () => {
    expect(classXTolerance(0.5, 27)).toEqual({ pitchDiameter: 0.0003, majorDiameter: 0.0005, substituted: true });
  });
  it("gives nothing outside the table", () => {
    expect(classXTolerance(1, 4)).toBeNull();
    expect(classXTolerance(9, 8)).toBeNull();
    expect(classXTolerance(0.02, 100)).toBeNull();
    expect(classXTolerance(2, 3)).toBeNull();
  });
});

describe("metric and unsupported families", () => {
  it("M10 x 1.5 uses the 18 TPI row converted to mm", () => {
    const g = gage({ family: "M", majorDiameter: 10, pitch: 1.5, classOfFit: "6H" });
    expect(g.tolerance.substituted).toBe(true);
    expect(g.tolerance.pitchDiameter).toBeCloseTo(0.00762, 6);
    expect(g.bestWire).toBeCloseTo(0.86603, 5);
  });
  it("declines non-60° and taper families", () => {
    const acme = calculate({ family: "ACME", majorDiameter: 1, tpi: 5, classOfFit: "2G" });
    expect("unavailable" in plugGage(acme)).toBe(true);
  });
});
