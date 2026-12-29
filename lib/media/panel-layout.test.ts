import { beforeEach, describe, expect, it } from "vitest";
import {
  clampLeftPanelWidth,
  DEFAULT_LEFT_PANEL_WIDTH,
  LEFT_PANEL_WIDTH_STORAGE_KEY,
  MAX_LEFT_PANEL_WIDTH,
  MIN_LEFT_PANEL_WIDTH,
  readStoredLeftPanelWidth,
} from "./panel-layout";

describe("left panel layout sizing", () => {
  it("clamps the source queue width to the supported desktop range", () => {
    expect(MIN_LEFT_PANEL_WIDTH).toBe(440);
    expect(DEFAULT_LEFT_PANEL_WIDTH).toBe(520);
    expect(MAX_LEFT_PANEL_WIDTH).toBe(640);
    expect(clampLeftPanelWidth(120)).toBe(MIN_LEFT_PANEL_WIDTH);
    expect(clampLeftPanelWidth(440)).toBe(440);
    expect(clampLeftPanelWidth(900)).toBe(MAX_LEFT_PANEL_WIDTH);
  });

  it("falls back to the default width for invalid input", () => {
    expect(clampLeftPanelWidth(Number.NaN)).toBe(DEFAULT_LEFT_PANEL_WIDTH);
    expect(clampLeftPanelWidth(undefined)).toBe(DEFAULT_LEFT_PANEL_WIDTH);
  });
});

describe("readStoredLeftPanelWidth", () => {
  beforeEach(() => localStorage.clear());

  it("저장된 폭이 없을 때 최솟값이 아니라 기본 폭을 써야 한다", () => {
    expect(readStoredLeftPanelWidth(localStorage)).toBe(DEFAULT_LEFT_PANEL_WIDTH);
  });

  it("사용자가 조절해 저장한 폭이 있을 때 그 폭을 유지해야 한다", () => {
    localStorage.setItem(LEFT_PANEL_WIDTH_STORAGE_KEY, "460");

    expect(readStoredLeftPanelWidth(localStorage)).toBe(460);
  });
});
