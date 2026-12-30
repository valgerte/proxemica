export const MAX_TRACES = 6;
export const SESSION_TTL = 60 * 60 * 1000;
export const SESSION_KEY = "proxemica.session.v2";
export function validSession(timestamp, now = Date.now()) {
  return Number.isFinite(timestamp) && timestamp > 0 && timestamp <= now && now - timestamp < SESSION_TTL;
}
// Expiration is sticky, but the live performance and in-flight writes own their
// data until they are finished. Every automatic expiry path uses this policy.
export function expiryAction(expired, {playing = false, busy = false} = {}) {
  if (!expired) return "keep";
  return playing || busy ? "defer" : "clear";
}
export function createSession(storage, now = Date.now) {
  let last = Number(storage.getItem(SESSION_KEY));
  let expired = !validSession(last, now());
  return {
    get expired() { expired ||= !validSession(last, now()); return expired; },
    get last() { return last; },
    touch() {
      if (this.expired) return false;
      last = now(); storage.setItem(SESSION_KEY, String(last)); return true;
    },
    restart() { last = now(); expired = false; storage.setItem(SESSION_KEY, String(last)); },
    clear() {
      expired = true; last = 0;
      for (let i = storage.length - 1; i >= 0; i--) {
        const key = storage.key(i);
        if (key?.startsWith("proxemica")) storage.removeItem(key);
      }
    },
  };
}
