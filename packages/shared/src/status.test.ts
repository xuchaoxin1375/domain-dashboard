import { describe, expect, it } from "vitest";
import { NORMALIZED_STATUSES, PROVIDERS, STATUS_LABELS } from "./status.js";

describe("shared status contract", () => {
  it("keeps a label for every normalized status", () => {
    for (const status of NORMALIZED_STATUSES) {
      expect(STATUS_LABELS[status]).toBeTruthy();
    }
  });

  it("keeps the five target registrars", () => {
    expect(PROVIDERS).toEqual(["spaceship", "hostinger", "openprovider", "westcn", "truehost"]);
  });
});
