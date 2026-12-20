import { describe, expect, it } from "vitest";
import { positionContextMenu } from "../src/lib/context-menu.js";

const base = {
  width: 248,
  height: 240,
  viewportWidth: 1280,
  viewportHeight: 800,
};

describe("positionContextMenu", () => {
  it("keeps the pointer position when the menu fits in the viewport", () => {
    expect(positionContextMenu({ ...base, x: 120, y: 160 })).toEqual({ left: 120, top: 160 });
  });

  it("flips to the left when there is not enough room on the right", () => {
    expect(positionContextMenu({ ...base, x: 1180, y: 160 })).toEqual({ left: 932, top: 160 });
  });

  it("flips above the pointer when there is not enough room below", () => {
    expect(positionContextMenu({ ...base, x: 120, y: 700 })).toEqual({ left: 120, top: 460 });
  });

  it("flips both axes and clamps to the viewport padding", () => {
    expect(positionContextMenu({ ...base, x: 1270, y: 790 })).toEqual({ left: 1022, top: 550 });
  });

  it("clamps a flipped menu that would cross the top or left edge", () => {
    expect(
      positionContextMenu({ ...base, x: 100, y: 100, width: 248, height: 240, viewportWidth: 320 }),
    ).toEqual({
      left: 10,
      top: 100,
    });
    expect(
      positionContextMenu({ ...base, x: 120, y: 100, height: 120, viewportHeight: 130 }),
    ).toEqual({
      left: 120,
      top: 10,
    });
  });

  it("honors a custom padding", () => {
    expect(positionContextMenu({ ...base, x: 1270, y: 160, padding: 20 })).toEqual({
      left: 1012,
      top: 160,
    });
  });
});
