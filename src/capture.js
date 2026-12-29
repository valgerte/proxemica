// A recording session owns its stream, chunks and timer. Permission prompts,
// duplicate clicks, failures and page exit cannot leave a live microphone.
export function createCapture({
  getStream, Recorder, onState = () => {}, onBlob = async () => {},
  onError = () => {}, setMuted, getMuted, now = Date.now,
  maxSeconds = 120,
}) {
  let session = null;
  let state = "idle";
  function change(next, seconds = 0) { state = next; onState(next, seconds); }
  function release(s) {
    clearInterval(s.timer);
    if (s.stream && !s.tracksReleased) {
      s.tracksReleased = true;
      s.stream.getTracks().forEach((track) => track.stop());
    }
    if (session === s && !s.restored) {
      s.restored = true;
      setMuted(s.previousMute);
    }
  }
  function finish(s, error) {
    release(s);
    if (session !== s) return;
    session = null;
    change("idle");
    if (error) onError(error);
  }
  async function start() {
    if (state !== "idle") return false;
    const s = { previousMute: getMuted(), stream: null, recorder: null, chunks: [], timer: null, restored: false };
    session = s;
    setMuted(true);
    change("permission");
    try {
      s.stream = await getStream();
      if (session !== s) { release(s); return false; }
      s.recorder = new Recorder(s.stream);
      s.recorder.ondataavailable = (event) => {
        if (session === s && event.data.size) s.chunks.push(event.data);
      };
      s.recorder.onerror = (event) => {
        // Detach completion before ending tracks; error has one terminal path.
        s.recorder.onstop = null;
        finish(s, event.error || new Error("recording failed"));
      };
      s.recorder.onstop = async () => {
        if (session !== s) return;
        release(s);
        change("processing");
        try {
          const blob = new Blob(s.chunks, { type: s.recorder.mimeType || "audio/webm" });
          if (!blob.size) throw new Error("empty recording");
          await onBlob(blob);
          finish(s);
        } catch (error) { finish(s, error); }
      };
      s.recorder.start();
      s.started = now();
      change("recording");
      s.timer = setInterval(() => {
        if (session !== s || state !== "recording") return;
        const seconds = Math.floor((now() - s.started) / 1000);
        onState("recording", seconds);
        if (seconds >= maxSeconds) stop();
      }, 250);
      return true;
    } catch (error) { finish(s, error); return false; }
  }
  function stop() {
    const s = session;
    if (!s || state !== "recording") return false;
    change("processing");
    clearInterval(s.timer);
    try { s.recorder.stop(); }
    catch (error) { finish(s, error); }
    return true;
  }
  function cancel() {
    const s = session;
    if (!s) return;
    if (s.recorder) {
      s.recorder.onstop = null;
      s.recorder.onerror = null;
      if (s.recorder.state !== "inactive") {
        try { s.recorder.stop(); } catch { /* release still runs */ }
      }
    }
    finish(s);
  }
  return { start, stop, cancel, get state() { return state; } };
}
