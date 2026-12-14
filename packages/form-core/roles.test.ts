import { describe, it, expect, beforeEach } from "vitest";
import { ROLES, type Role } from "@earcanjos/form-types";
import { canEdit, getCurrentRole, getCurrentUser, createSurveyInstance } from "@earcanjos/form-core/roles";

const CAN_EDIT_MATRIX: Record<Role, ReadonlyArray<readonly [boolean, boolean, boolean]>> = {
  viewer: [
    [true, false, false],
    [true, true, false],
    [false, false, false],
    [false, true, false],
  ],
  editor: [
    [true, false, true],
    [true, true, false],
    [false, false, false],
    [false, true, false],
  ],
  master: [
    [true, false, true],
    [true, true, true],
    [false, false, true],
    [false, true, true],
  ],
  admin: [
    [true, false, true],
    [true, true, true],
    [false, false, true],
    [false, true, true],
  ],
  masterAdmin: [
    [true, false, true],
    [true, true, true],
    [false, false, true],
    [false, true, true],
  ],
};

describe("canEdit exhaustive matrix", () => {
  for (const role of ROLES) {
    it(`${role}: every owner/locked combination`, () => {
      const rows = CAN_EDIT_MATRIX[role];
      expect(rows).toBeDefined();
      for (const [isOwner, locked, expected] of rows) {
        const ownerId = isOwner ? "u" : "other";
        expect(
          canEdit({ ownerId, locked }, role, "u"),
          `${role} owner=${isOwner} locked=${locked}`,
        ).toBe(expected);
      }
    });
  }
});

describe("canEdit", () => {
  it("viewer can never edit", () => {
    expect(canEdit({ ownerId: "u", locked: false }, "viewer", "u")).toBe(false);
  });

  it("editor edits own unlocked, not others, not locked", () => {
    expect(canEdit({ ownerId: "u", locked: false }, "editor", "u")).toBe(true);
    expect(canEdit({ ownerId: "other", locked: false }, "editor", "u")).toBe(false);
    expect(canEdit({ ownerId: "u", locked: true }, "editor", "u")).toBe(false);
  });

  it("master/admin/masterAdmin always edit", () => {
    expect(canEdit({ ownerId: "x", locked: true }, "master", "u")).toBe(true);
    expect(canEdit({ ownerId: "x", locked: true }, "admin", "u")).toBe(true);
    expect(canEdit({ ownerId: "x", locked: true }, "masterAdmin", "u")).toBe(true);
  });
});

describe("local role + identity storage", () => {
  beforeEach(() => localStorage.clear());

  it("defaults to editor and reads the stored role", () => {
    expect(getCurrentRole()).toBe("editor");
    localStorage.setItem("inquerito.role", "master");
    expect(getCurrentRole()).toBe("master");
  });

  it("user id is stable across calls", () => {
    const a = getCurrentUser();
    const b = getCurrentUser();
    expect(a.id).toBe(b.id);
  });

  it("reads the company stored with the user", () => {
    const u = getCurrentUser();
    localStorage.setItem("inquerito.user", JSON.stringify({ ...u, company: "acme" }));
    const after = getCurrentUser();
    expect(after.id).toBe(u.id);
    expect(after.company).toBe("acme");
  });

  it("createSurveyInstance fills owner from current user/role", () => {
    localStorage.setItem("inquerito.role", "editor");
    const inst = createSurveyInstance({
      id: "i1",
      surveyId: "t1",
      surveyVersion: "1.0.0",
      propertyRef: "house-1",
    });
    expect(inst.id).toBe("i1");
    expect(inst.ownerId).toBe(getCurrentUser().id);
    expect(inst.ownerRole).toBe("editor");
    expect(inst.synced).toBe(true);
    expect(inst.archived).toBe(false);
    expect(inst.locked).toBe(false);
  });
});
