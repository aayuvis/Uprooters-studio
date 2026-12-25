/* Record: an idea becomes talking points, the owner edits them, reads them off the screen, and the take joins the list of videos. Nothing leaves the device until it is posted. */
"use strict";
const DRAFT = ["idea", "script", "rtitle", "rdesc"];
const wordsIn = (t) => (t.match(/[^\s]+/g) ?? []).length, secondsFor = (t) => Math.round(wordsIn(t) / 2.4);
DRAFT.forEach((k) => { $(k).value = keep.get("rec-" + k); $(k).addEventListener("input", () => { keep.set("rec-" + k, $(k).value); measure(); }); });
$("speed").value = keep.get("speed") || "3"; $("speed").addEventListener("input", () => keep.set("speed", $("speed").value));

/* ---------- 1 and 2: the idea and the words ---------- */
const ask = (idea) => `Write talking points for a short vertical video that I will read to camera, for my YouTube channel, Uprooters Club: the unwritten rules of American work, for anyone who wants to do well there.

My idea: ${idea}

Rules:
- 100 to 130 words, about 45 to 55 seconds when spoken.
- Each talking point on its own line. Six to nine short lines.
- Line 1 stops people: a moment, a quote or a surprise. No "hi" and no "in this video".
- Then the story, what each person was thinking, the rule, and one thing to try today.
- Last line, exactly: Continue learning more at uprootersclub.com.
- Plain spoken English with contractions. Short sentences. Dry and warm, never preachy. No jargon.
- Use only facts I gave you. Mark anything you need from me like this: [your detail]. No real names of people or companies.
- Never make the newcomer look foolish, and never judge anybody's culture.
- No legal, tax, medical or immigration advice.

Answer in exactly this form and nothing else:
TITLE: (under 70 characters)
DESCRIPTION: (two sentences)
SCRIPT:
(the lines)`;
$("write").onclick = async () => {
  const idea = $("idea").value.trim(); if (!idea) return say("Type your idea first. One sentence is enough.");
  const t = ask(idea); let copied = false; try { await navigator.clipboard.writeText(t); copied = true; } catch { /* the link carries it too */ }
  window.open("https://claude.ai/new?q=" + encodeURIComponent(t), "_blank", "noopener");
  say(copied ? "Claude is opening with your idea. If the box is empty, paste. Then copy the answer back here." : "Claude is opening with your idea. Copy the answer back here.");
};
/** The answer, in its three parts; anything else that is pasted is taken as the script. */
function parse(t) {
  const m = /TITLE:\s*(.+?)\s*\n[\s\S]*?DESCRIPTION:\s*([\s\S]+?)\s*\n\W*SCRIPT:\W*?\n([\s\S]+)/i.exec(t.replace(/\r/g, "")), tidy = (s) => s.replace(/\*\*|__|`{3}\w*/g, "").trim();
  return m ? { title: tidy(m[1]).slice(0, 100), desc: tidy(m[2]), script: tidy(m[3]).split("\n").map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").trim()).filter(Boolean).join("\n") } : null;
}
function take(t) {
  const p = parse(t); if (!p) return false;
  $("script").value = p.script; $("rtitle").value = p.title; $("rdesc").value = p.desc; DRAFT.forEach((k) => keep.set("rec-" + k, $(k).value)); measure(); return true;
}
$("script").addEventListener("paste", (e) => { if (take(e.clipboardData?.getData("text") ?? "")) { e.preventDefault(); say("Title, description and talking points are filled in. Make them yours."); } });
$("script").addEventListener("change", () => take($("script").value));
$("plain").onclick = () => {
  if ($("script").value.trim() && !$("plain").dataset.sure) { $("plain").dataset.sure = "1"; setTimeout(() => delete $("plain").dataset.sure, 6000); return say("This replaces the words below. Tap again to do it."); }
  $("script").value = "[The moment: who said what?]\n[What you thought it meant]\n[What it really meant]\n[Why people here do it that way]\n[The rule, in one short sentence]\n[One thing to try today]\nContinue learning more at uprootersclub.com."; keep.set("rec-script", $("script").value); measure(); $("script").focus();
};
function measure() {
  const t = $("script").value.trim(), s = secondsFor(t), gaps = (t.match(/\[[^\]]+\]/g) ?? []).length;
  $("len").textContent = !t ? "" : [`About ${s} seconds.`, s > 90 ? "Too long for one breath of attention. Try to cut it to 60." : s > 60 ? "A little long. Under 60 is better." : "", gaps ? `${gaps} ${gaps === 1 ? "part" : "parts"} in [brackets] still to fill in.` : ""].filter(Boolean).join(" ");
  $("open").disabled = !t;
}

/* ---------- 3: the camera, with the words close to the lens ---------- */
const stage = $("screen"), g = stage.getContext("2d", { alpha: false }), eye = el("video", { muted: true, playsInline: true });
let stream = null, recorder = null, parts = [], loop = 0, state = "off", began = 0, card = 0, roll = 0, last = 0, takeBlob = null, takeUrl = "", front = true, lock = null, turn = 0;
const mark = Object.assign(new Image(), { src: "mark.svg" });
const kind = () => ["video/mp4;codecs=avc1.42E01F,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm"].find((t) => window.MediaRecorder?.isTypeSupported?.(t)) ?? "";
async function camera() {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder || !stage.captureStream) return say("This browser can’t record video. Try Chrome or Safari, up to date.");
  shut(); const mine = ++turn;
  let s; try { s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: front ? "user" : "environment", width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } }, audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } }); }
  catch (e) { return say(e.name === "NotAllowedError" ? "The camera or microphone is blocked. Allow both for this page in your browser’s settings, then try again." : e.name === "NotFoundError" ? "No camera or microphone was found." : "The camera didn’t open. Close other apps that use it and try again."); }
  if (mine !== turn) return void s.getTracks().forEach((t) => t.stop());   // the page was left while the browser was asking
  stream = s; eye.srcObject = s; await eye.play().catch(() => {});
  $("booth").hidden = false; $("review").hidden = true; document.body.classList.add("filming"); $("cue").replaceChildren(...$("script").value.trim().split("\n").filter((l) => l.trim()).map((l) => el("p", { textContent: l })));
  roll = 0; $("cue").style.transform = ""; phase("ready"); cancelAnimationFrame(loop); loop = requestAnimationFrame(frame); $("rec").focus();
}
function phase(p) { state = p; $("rec").textContent = { ready: "Record", count: "Get ready", on: "Stop", card: "Finishing" }[p] ?? ""; $("rec").disabled = p === "count" || p === "card"; $("rec").classList.toggle("live", p === "on"); $("flip").hidden = p !== "ready"; stage.classList.toggle("mirror", front && p !== "card"); $("cue").parentNode.classList.toggle("done", p === "card"); }
function frame(now) {
  loop = requestAnimationFrame(frame); const W = stage.width, H = stage.height, w = eye.videoWidth, h = eye.videoHeight, dt = Math.min(.1, (now - last) / 1000); last = now;
  if (state === "card") {
    g.fillStyle = "#15171C"; g.fillRect(0, 0, W, H); if (mark.complete && mark.naturalWidth) g.drawImage(mark, W / 2 - 130, H * .3, 260, 260);
    g.textAlign = "center"; g.fillStyle = "#fff"; g.font = "700 52px Barlow, sans-serif"; g.fillText("Continue learning more at", W / 2, H * .3 + 360); g.fillStyle = "#D4FF3F"; g.font = "700 76px Barlow, sans-serif"; g.fillText("uprootersclub.com", W / 2, H * .3 + 446);
    if (now - card > 2500 && recorder?.state === "recording") recorder.stop();
    return;
  }
  if (w && h) { const k = Math.max(W / w, H / h); g.drawImage(eye, (W - w * k) / 2, (H - h * k) / 2, w * k, h * k); }
  if (state === "on") {
    const s = (now - began) / 1000; $("clock").textContent = `${Math.floor(s / 60)}:${pad(Math.floor(s % 60))}`;
    const room = $("cue").scrollHeight - 60; roll = Math.min(room, roll + dt * room / Math.max(5, secondsFor($("script").value)) * (.55 + .15 * $("speed").value)); $("cue").style.transform = `translateY(${-roll}px)`;
    if (s > 175) stop();                       // a Short is three minutes at most
  }
}
$("rec").onclick = async () => {
  if (state === "on") return stop(); if (state !== "ready") return;
  phase("count"); lock = await navigator.wakeLock?.request("screen").catch(() => null) ?? null; const mine = turn;
  for (const n of [3, 2, 1]) { $("clock").textContent = String(n); await new Promise((ok) => setTimeout(ok, 800)); if (mine !== turn || state !== "count") return; }
  const type = kind(), out = new MediaStream([...stage.captureStream(30).getVideoTracks(), ...stream.getAudioTracks()]); parts = [];
  try { recorder = new MediaRecorder(out, { ...(type && { mimeType: type }), videoBitsPerSecond: 8e6, audioBitsPerSecond: 128e3 }); } catch { phase("ready"); return say("Recording didn’t start. Close the camera and open it again."); }
  const r = recorder; r.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); }; r.onstop = () => { if (r === recorder) finish(r.mimeType || type || "video/mp4"); }; r.onerror = () => { shut(); say("Recording stopped by the browser. Try again."); };
  roll = 0; began = last = performance.now(); r.start(1000); phase("on");
};
function stop() { if (state !== "on") return; card = performance.now(); stream.getAudioTracks().forEach((t) => { t.enabled = false; }); phase("card"); }
function finish(type) {
  const secs = Math.round((performance.now() - began) / 1000); takeBlob = new Blob(parts, { type: type.split(";")[0] }); parts = []; shut();
  if (takeBlob.size < 5000) { takeBlob = null; return say("Nothing was recorded. Try again."); }
  URL.revokeObjectURL(takeUrl); takeUrl = URL.createObjectURL(takeBlob); takeBlob.secs = secs; $("play").src = takeUrl; $("save").href = takeUrl; $("save").download = "uprooters-" + ymd(new Date()) + (takeBlob.type.includes("webm") ? ".webm" : ".mp4"); $("review").hidden = false; $("review").scrollIntoView({ block: "start" }); $("play").focus({ preventScroll: true });
}
/** Every way out goes through here: the camera and the microphone are off the moment it runs. */
function shut() {
  turn++; const r = recorder; recorder = null; if (r && r.state !== "inactive") r.stop();
  stream?.getTracks().forEach((t) => t.stop()); stream = null; eye.srcObject = null; cancelAnimationFrame(loop); lock?.release?.().catch(() => {}); lock = null; state = "off"; $("booth").hidden = true; $("clock").textContent = ""; document.body.classList.remove("filming");
}
$("open").onclick = $("again").onclick = () => { if (takeBlob && !$("open").dataset.sure && !takeBlob.used) { $("open").dataset.sure = "1"; setTimeout(() => delete $("open").dataset.sure, 6000); return say("This replaces your last take. Tap again to go on, or save a copy first."); } delete $("open").dataset.sure; camera(); };
$("flip").onclick = () => { front = !front; camera(); };
$("quit").onclick = shut;
document.addEventListener("visibilitychange", () => { if (document.hidden && state !== "off") { const on = state === "on"; shut(); if (on) say("Recording stopped because you left the page. Try again."); } });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && state !== "off") shut(); });
document.querySelectorAll("nav button").forEach((b) => b.addEventListener("click", shut));

/* ---------- 4: into the list ---------- */
const FOOT = "\n\nMore short lessons on how American work really works: uprootersclub.com\n\n#career #worklife #leadership";
$("use").onclick = () => {
  const title = $("rtitle").value.trim(); if (!takeBlob) return say("Record a take first."); if (!title) { $("rtitle").focus(); return say("Give it a title first."); }
  const at = $("rwhen").value, d = $("rdesc").value.trim(); takeBlob.used = true;
  videos.unshift({ id: "me-" + Date.now(), file: takeBlob, src: takeUrl, sec: takeBlob.secs, title, desc: d.includes("uprootersclub.com") ? d : (d + FOOT).trim(), ai: false, kind: "You", pick: at });
  takeUrl = ""; takeBlob = null; $("review").hidden = true; $("play").removeAttribute("src"); DRAFT.forEach((k) => { $(k).value = ""; keep.set("rec-" + k, ""); }); measure(); view = "all"; paint(); show("videos"); say(at === "now" ? "It’s first in the list, ready to post." : "It’s first in the list, and next in line.");
};
window.addEventListener("beforeunload", (e) => { if (state === "on" || (takeBlob && !takeBlob.used) || videos.some((v) => v.file && !live(v))) e.preventDefault(); });
measure();
