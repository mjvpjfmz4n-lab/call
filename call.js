// The agent ID is never stored in this repository. It arrives after the # in the
// link, which browsers do not send to the server.
(() => {
  const $ = id => document.getElementById(id);
  const KEY = "agent";
  let session = null, busy = false, wantSound = false, closing = false, asked = false;
  // A link ending in /report (the HUD's Listen button) asks for the morning report by itself.
  const wantsReport = () => /\/report$/.test(location.hash);
  function askReport() {
    if (!session || asked || !wantsReport()) return;
    asked = true;
    session.sendUserMessage("Read me the morning report.");
    $("hint").textContent = "Asked for the morning report.";
  }

  function agentId() {
    const m = location.hash.match(/^#(agent_[a-z0-9]{10,60})(\/report)?$/i);
    try {
      if (m) localStorage.setItem(KEY, m[1]);
      return m ? m[1] : localStorage.getItem(KEY);
    } catch { return m ? m[1] : null; }
  }
  function show(status, hint = "", button = "", end = false) {
    $("status").textContent = status;
    $("hint").textContent = hint;
    $("btn").hidden = !button;
    $("btn").textContent = button;
    $("btn").className = end ? "end" : "";
  }
  // The call sound comes from audio elements. If iOS paused them, ask for one tap.
  function checkSound() {
    if (!session) return;
    const blocked = [...document.querySelectorAll("audio")].some(a => a.srcObject && a.paused);
    wantSound = blocked;
    if (blocked) show("Connected", "The iPhone is holding back the sound.", "Turn on sound");
    else show("In call", "Just speak.", "End call", true);
  }
  async function start() {
    if (busy || session) return;
    const id = agentId();
    if (!id) return show("Link incomplete", "Open this page with your personal link.");
    busy = true; closing = false;
    show("Connecting");
    let mic;
    try {
      // Opened first and kept on: iOS lets call audio play while the mic is in use.
      mic = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      busy = false;
      return show("Microphone is off", "Allow the microphone for this page, then tap Call.", "Call");
    }
    try {
      asked = false;
      let spoke = false;
      const s = await ElevenLabsClient.Conversation.startSession({
        agentId: id, connectionType: "webrtc",
        onModeChange: m => {
          if (m && m.mode === "speaking") spoke = true;
          else if (spoke) setTimeout(askReport, 400);
        },
        onDisconnect: d => {
          session = null; wantSound = false;
          const failed = d && d.reason === "error";
          show(failed ? "Call dropped" : "Call ended", failed ? String(d.message || "").slice(0, 120) : "", "Call again");
        },
        onError: m => console.log("call error", m)
      });
      if (closing) { s.endSession(); return; }
      session = s;
      checkSound();
      setTimeout(checkSound, 1500);
      setTimeout(checkSound, 4000);
      setTimeout(() => { if (session === s) askReport(); }, 7000);
    } catch (e) {
      show("No connection", String(e && e.message || e).replace(/agent_\w+/g, "agent").slice(0, 160), "Try again");
    } finally {
      mic.getTracks().forEach(t => t.stop());
      busy = false;
    }
  }
  $("btn").addEventListener("click", () => {
    if (session && wantSound) {
      document.querySelectorAll("audio").forEach(a => a.play().catch(() => {}));
      return setTimeout(checkSound, 300);
    }
    if (session) return void session.endSession();
    start();
  });
  addEventListener("pagehide", () => { closing = true; if (session) session.endSession(); });

  // Start by itself only on a fresh open, never when Safari reloads an old tab
  // (that would start a paid call nobody asked for).
  const nav = performance.getEntriesByType("navigation")[0];
  if (nav && nav.type !== "navigate") show("Ready", "", "Call");
  else start();
})();
