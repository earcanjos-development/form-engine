import { afterEach, describe, expect, it, vi } from "vitest";
import { claimCamera, unclaimCamera } from "./camera-claim";

// One camera stream app-wide: a new claim releases the previous holder, and
// only the holder itself can clear its registration. The registry is
// module-level state, so every test resets it through a sacrificial claim.

afterEach(() => {
  const sacrificial = { release: () => {} };
  claimCamera(sacrificial);
  unclaimCamera(sacrificial);
});

describe("claimCamera", () => {
  it("releases the previous holder when a new claim arrives", () => {
    const first = { release: vi.fn() };
    const second = { release: vi.fn() };
    claimCamera(first);
    claimCamera(second);
    expect(first.release).toHaveBeenCalledTimes(1);
    expect(second.release).not.toHaveBeenCalled();
  });

  it("unclaim is a no-op for a holder that is not active", () => {
    const first = { release: vi.fn() };
    const second = { release: vi.fn() };
    const third = { release: vi.fn() };
    claimCamera(first);
    claimCamera(second);
    unclaimCamera(third); // a stale unclaim must not evict the active holder
    claimCamera(third);
    // `second` was still the active holder when `third` claimed.
    expect(second.release).toHaveBeenCalledTimes(1);
    expect(first.release).toHaveBeenCalledTimes(1);
  });

  it("unclaim clears the active holder so a later claim releases nobody", () => {
    const first = { release: vi.fn() };
    const second = { release: vi.fn() };
    claimCamera(first);
    unclaimCamera(first);
    claimCamera(second);
    expect(first.release).not.toHaveBeenCalled();
    expect(second.release).not.toHaveBeenCalled();
  });
});
