// Session-only transport state. Random alone is a one-shot request; while
// Auto is active it is a latch for a new random profile at each boundary.
export function createTransportModes() {
  let auto = false;
  let recurring = false;
  let pending = false;
  return {
    get state() { return { auto, recurring, pending }; },
    pressRandom() {
      if (auto) {
        recurring = !recurring;
        return { type: "recurring", enabled: recurring };
      }
      if (pending) return { type: "none" };
      pending = true;
      return { type: "once" };
    },
    pressAuto() {
      auto = !auto;
      // If Random is still queued, both buttons can be engaged in either order.
      recurring = auto && pending;
      return { auto, recurring, pending };
    },
    applied() { pending = false; },
  };
}
