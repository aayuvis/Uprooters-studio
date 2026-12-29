/* Uprooters Studio: puts videos on your own YouTube channel, one a day. No server: the page talks to Google with your sign-in, which stays in this tab only and lasts an hour at most. */
"use strict";
const SCOPES = ["youtube.upload", "youtube.readonly", "yt-analytics.readonly"].map((s) => "https://www.googleapis.com/auth/" + s);
const APP = "https://uprootersclub.com";
const MEDIA = "https://uprooters-members.bizzing.workers.dev/media/watch/clip/";   // where the video files are handed out (Cloudflare R2)
const CLIENT = "842453862733-g2hjmc7ginglqao1efooedd0a22fr4tt.apps.googleusercontent.com";   // the name Google knows this tool by; public, not a password
const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const keep = { get: (k) => { try { return localStorage.getItem("studio-" + k) ?? ""; } catch { return ""; } }, set: (k, v) => { try { localStorage.setItem("studio-" + k, v); } catch { /* private window: it lasts until the page closes */ } } };
let token = "", channel = null, videos = [], onYouTube = [], busy = false, timer;
const say = (t) => { $("say").textContent = t; clearTimeout(timer); timer = setTimeout(() => { $("say").textContent = ""; }, 7000); };
const when = (d) => new Date(d).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/* ---------- what can go wrong, in plain words ---------- */
const WORDS = {
  quotaExceeded: "YouTube’s daily limit for this tool is reached. Come back tomorrow and tap Schedule all again.",
  rateLimitExceeded: "YouTube asked us to slow down. Wait a minute and try again.",
  uploadLimitExceeded: "Your channel has reached YouTube’s upload limit for today. Come back tomorrow and tap Schedule all again.",
  youtubeSignupRequired: "This Google account has no YouTube channel. Connect again and pick the account that owns Uprooters Club.",
  accessNotConfigured: "One of the two YouTube services isn’t switched on yet. Go back to step 2 on the Connect page, then wait five minutes.",
  SERVICE_DISABLED: "One of the two YouTube services isn’t switched on yet. Go back to step 2 on the Connect page, then wait five minutes.",
  insufficientPermissions: "Google didn’t give this tool permission. Connect again and tick every box Google shows you.",
  ACCESS_TOKEN_SCOPE_INSUFFICIENT: "Google didn’t give this tool permission. Connect again and tick every box Google shows you.",
  invalidPublishAt: "That date and time has passed. Pick a later one.",
  authError: "Your sign-in has ended. Connect again; nothing is lost.",
};
function problem(status, text) {
  let e = {}; try { e = JSON.parse(text).error ?? {}; } catch { /* not JSON */ }
  const reason = e.errors?.[0]?.reason, detail = e.details?.find((d) => d.reason)?.reason;
  if (status === 401) { signOut(); auto = keep.get("joined") === "1"; }   // the hour is up: the next tap on a tab signs in again
  const err = new Error(WORDS[detail] ?? WORDS[reason] ?? (status === 401 ? WORDS.authError : status ? `YouTube said: ${e.message ?? "error " + status}` : "The connection dropped. Check your internet and try again."));
  return err;
}
async function api(url) {
  let r; try { r = await fetch(url, { headers: { Authorization: "Bearer " + token } }); } catch { throw problem(0, ""); }
  const text = await r.text(); if (!r.ok) throw problem(r.status, text); return JSON.parse(text);
}
const yt = (path, q) => api("https://youtube.googleapis.com/youtube/v3/" + path + "?" + new URLSearchParams(q));

/* ---------- connect ---------- */
const STEPS = [
  ["Make a home for the tool", "Sign in with the Google account that owns the channel. Create a project and call it Uprooters Studio.", "https://console.cloud.google.com/projectcreate", "Create the project"],
  ["Switch on two free services", "Check that Uprooters Studio is selected at the top. Open each link and press Enable.", "https://console.cloud.google.com/apis/library/youtube.googleapis.com", "Uploading (YouTube Data API)", "https://console.cloud.google.com/apis/library/youtubeanalytics.googleapis.com", "Results (YouTube Analytics API)"],
  ["Say who may use it", "Press Get started. App name: Uprooters Studio. Audience: External. Use your channel’s email in both places. When it’s created, open Audience and add that same email under Test users.", "https://console.cloud.google.com/auth/overview", "Open the sign-in settings"],
  ["Get your Client ID", "Create a client and choose Web application. Under Authorized JavaScript origins, add the address below, exactly as it is. Press Create and copy the Client ID.", "https://console.cloud.google.com/auth/clients/create", "Create the client"],
];
STEPS.forEach(([t, how, ...links], i) => {
  const row = el("div", { className: "row" }); for (let k = 0; k < links.length; k += 2) row.append(el("a", { className: "b", href: links[k], target: "_blank", rel: "noopener", textContent: links[k + 1] }));
  const li = el("li", {}, el("h2", { textContent: t }), el("p", { textContent: how }));
  if (i === 3) li.append(el("p", { className: "copy" }, el("code", { textContent: location.origin }), el("button", { textContent: "Copy", onclick: () => navigator.clipboard.writeText(location.origin).then(() => say("Copied"), () => say("Select the address and copy it.")) })));
  li.append(row); $("steps").append(li);
});
const isId = (s) => /^[\w-]+\.apps\.googleusercontent\.com$/.test(s);
$("cid").value = isId(keep.get("client")) ? keep.get("client") : CLIENT;
const google = () => window.google?.accounts?.oauth2 ? Promise.resolve() : new Promise((ok, no) => document.head.append(el("script", { src: "https://accounts.google.com/gsi/client", onload: ok, onerror: () => no(new Error("Google’s sign-in didn’t load. Check your internet or your ad blocker.")) })));
let asking = null;
/* The sign-in survives a reload, in this tab only. The address is shared with his other apps, so it never goes in localStorage. */
const pass = { get: () => { try { const p = JSON.parse(sessionStorage.getItem("studio-pass")); return p?.until > Date.now() ? p.token : ""; } catch { return ""; } }, set: (t, secs) => { try { if (t) sessionStorage.setItem("studio-pass", JSON.stringify({ token: t, until: Date.now() + (secs - 60) * 1000 })); else sessionStorage.removeItem("studio-pass"); } catch { /* private window */ } } };
async function connect(change, tab = "videos") {
  const id = $("cid").value.trim();
  if (/^GOCSPX/i.test(id)) { $("cid").value = ""; keep.set("client", ""); return say("That’s the client secret. Don’t share it. Copy the Client ID instead."); }
  if (!isId(id)) { show("connect"); $("setup").open = true; return say("A Client ID ends in .apps.googleusercontent.com. Check that you copied all of it."); }
  keep.set("client", id);
  if (!window.google?.accounts?.oauth2) { say("Opening Google"); try { await google(); } catch (e) { return say(e.message); } }
  asking = window.google.accounts.oauth2.initTokenClient({
    client_id: id, scope: SCOPES.join(" "),
    error_callback: (e) => say(e.type === "popup_failed_to_open" ? "Your browser blocked Google’s window. Allow pop-ups for this page, then try again." : "Google’s window was closed before you finished. Try again."),
    callback: async (r) => {
      if (r.error) return say(r.error === "access_denied" ? "Google said no. Check that your email is under Test users (step 3)." : "Google said: " + r.error);
      if (!SCOPES.every((s) => (r.scope ?? "").includes(s))) return say(WORDS.insufficientPermissions);
      token = r.access_token;
      pass.set(token, Number(r.expires_in) || 0);
      try { await load(); keep.set("joined", "1"); show(tab); } catch (e) { signOut(); say(e.message); }
    },
  });
  asking.requestAccessToken({ prompt: change ? "select_account" : "" });
}
$("go").onclick = () => connect(false);
$("cid").addEventListener("input", () => { if ($("cid").value.trim().endsWith(".com")) google().catch(() => {}); });
$("cid").addEventListener("change", () => keep.set("client", isId($("cid").value.trim()) ? $("cid").value.trim() : ""));
function signOut() { token = ""; pass.set(""); channel = null; onYouTube = []; paint(); }

async function load() {
  const c = (await yt("channels", { part: "snippet,contentDetails", mine: "true" })).items?.[0];
  if (!c) throw new Error(WORDS.youtubeSignupRequired);
  channel = { id: c.id, name: c.snippet.title, pic: c.snippet.thumbnails?.default?.url ?? "", uploads: c.contentDetails.relatedPlaylists.uploads };
  await refresh(); paint();
}
/** What is on the channel already, by hand or by this tool: so nothing goes up twice, from any device. */
async function refresh() {
  let ids = [];
  try { ids = ((await yt("playlistItems", { part: "contentDetails", playlistId: channel.uploads, maxResults: "50" })).items ?? []).map((i) => i.contentDetails.videoId); } catch (e) { if (!/cannot be found|playlistNotFound/i.test(e.message)) throw e; }
  const known = Object.values(posted()).map((p) => p.yt).filter((x) => !ids.includes(x)), all = [...ids, ...known].slice(0, 50);
  onYouTube = all.length ? ((await yt("videos", { part: "snippet,status,statistics", id: all.join(","), maxResults: "50" })).items ?? []) : [];
}
const posted = () => { try { const p = JSON.parse(keep.get("posted") || "{}"); return p[channel?.id] ?? {}; } catch { return {}; } };
const remember = (id, yt) => { let p = {}; try { p = JSON.parse(keep.get("posted") || "{}"); } catch { /* start again */ } (p[channel.id] ??= {})[id] = { yt }; keep.set("posted", JSON.stringify(p)); };
const same = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const live = (v) => onYouTube.find((o) => o.id === posted()[v.id]?.yt) ?? onYouTube.find((o) => same(o.snippet.title) === same(v.title));

/* ---------- the plan: one a day ---------- */
const pad = (n) => String(n).padStart(2, "0"), ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
function firstDay() { const last = Math.max(0, ...onYouTube.map((o) => Date.parse(o.status.publishAt ?? 0) || 0)), d = new Date(Math.max(Date.now(), last)); d.setDate(d.getDate() + 1); return ymd(d); }
const slot = (i) => { const [y, m, d] = ($("start").value || firstDay()).split("-").map(Number), [h, n] = ($("time").value || "09:00").split(":").map(Number); return new Date(y, m - 1, d + i, h, n); };
const picked = (k) => videos.filter((v) => !live(v) && v.pick === k), waiting = () => picked("plan");
const FIRST = 14;                                   // what is picked before the owner has chosen anything
const shown = () => videos.filter((v) => ({ all: true, Comedy: v.kind === "Comedy", Lesson: v.kind === "Lesson", picked: !live(v) && v.pick !== "no", up: !!live(v) })[view]);
let view = "all";
const count = (n) => (n === 1 ? "1 video" : n + " videos"), length = (s) => (s ? `${Math.floor(s / 60)}:${pad(s % 60)}` : "");
const tags = (v) => [...new Set([...(v.desc.match(/#\w+/g) ?? []).map((t) => t.slice(1)), "uprooters club", "american work culture", "office culture", "career advice", ...(v.kind === "Comedy" ? ["office comedy"] : [])])];
$("time").value = keep.get("time") || "09:00";
$("time").onchange = () => { keep.set("time", $("time").value); paint(); };
$("start").onchange = () => { $("start").dataset.mine = "1"; paint(); };

function paint() {
  if (!$("start").dataset.mine) $("start").value = firstDay();
  $("who").textContent = channel ? channel.name : "Not connected";
  $("off").hidden = !!channel; $("on").hidden = !channel; $("ch").textContent = channel ? "Connected" : "Connect your channel";
  if (channel) $("on").replaceChildren(el("div", { className: "chan" }, channel.pic ? el("img", { src: channel.pic, alt: "", width: 64, height: 64, referrerPolicy: "no-referrer" }) : "", el("div", {}, el("h2", { textContent: channel.name }), el("p", { textContent: "Videos will go to this channel. If it’s the wrong one, switch before you schedule anything." }))), el("div", { className: "row" }, el("button", { className: "go", textContent: "Go to the videos", onclick: () => show("videos") }), el("button", { textContent: "Switch channel", onclick: () => connect(true) })));
  const w = waiting(), now = picked("now"), n = w.length, both = [now.length && `Post ${now.length} now`, n && `${now.length ? "schedule" : "Schedule"} ${now.length ? n : count(n)}`].filter(Boolean).join(", ");
  if (!$("all").dataset.sure) $("all").textContent = !channel ? "Connect first" : busy ? "Working" : both || "Nothing picked yet";
  $("all").disabled = !!channel && (busy || !both);
  $("vn").textContent = [now.length && `${count(now.length)} will go public straight away.`, n && `${n === 1 ? `One goes out ${when(slot(0))}` : `${n} go out one a day, ${when(slot(0))} to ${when(slot(n - 1))}`}, your local time. YouTube posts them by itself.`].filter(Boolean).join(" ") || "Pick Post now or Schedule on any video below.";
  const had = document.activeElement?.dataset?.f, list = shown();
  $("views").replaceChildren(...[["all", "All"], ["Comedy", "Comedies"], ["Lesson", "Lessons"], ["picked", "Picked"], ["up", "On your channel"]].map(([id, t]) => { const b = el("button", { textContent: t, onclick: () => { view = id; paint(); } }); b.dataset.f = "view-" + id; b.setAttribute("aria-pressed", view === id); return b; }));
  const free = list.filter((v) => !live(v));
  $("bulk").replaceChildren(el("span", { textContent: count(list.length) }), ...(free.length && !busy ? [["plan", "Schedule all of these"], ["no", "Clear all of these"]].map(([k, t]) => { const b = el("button", { textContent: t, onclick: () => { free.forEach((v) => { v.pick = k; edits(v); }); paint(); } }); b.dataset.f = "bulk-" + k; return b; }) : []));
  $("list").replaceChildren(...list.map((v) => {
    const o = live(v), i = w.indexOf(v), st = v.state || (o ? (o.status.publishAt && Date.parse(o.status.publishAt) > Date.now() ? "Goes out " + when(o.status.publishAt) : { public: "Public on your channel", unlisted: "On your channel, unlisted", private: "On your channel, private" }[o.status.privacyStatus]) : v.pick === "now" ? "Will go public straight away" : i >= 0 ? "Planned for " + when(slot(i)) : "Not picked");
    const box = el("article", { className: o ? "in" : v.pick === "no" ? "" : "pick" }); box.dataset.id = v.id;
    const body = el("div", {}, el("p", { className: "st", textContent: st }), el("h2", { textContent: v.title }), el("p", { className: "hint", textContent: [v.kind, length(v.sec)].filter(Boolean).join(", ") }));
    if (v.pct != null) body.append(el("progress", { max: 100, value: v.pct }));
    if (o) body.append(el("a", { className: "b", href: "https://studio.youtube.com/video/" + encodeURIComponent(o.id) + "/edit", target: "_blank", rel: "noopener", textContent: "Open in YouTube Studio" }));
    else if (!busy) {
      const row = el("div", { className: "seg", role: "group", ariaLabel: "When to post " + v.title }, ...[["now", "Post now"], ["plan", "Schedule"], ["no", "Not yet"]].map(([k, t]) => { const b = el("button", { textContent: t, onclick: () => { v.pick = k; edits(v); paint(); } }); b.dataset.f = v.id + k; b.setAttribute("aria-pressed", v.pick === k); return b; }));
      const ed = el("details", { open: !!v.open, ontoggle: (e) => { v.open = e.target.open; } }, el("summary", { textContent: "See or change what YouTube gets" }), el("label", {}, "Title", el("input", { value: v.title, maxLength: 100, onchange: (e) => { v.title = e.target.value.trim() || v.title; edits(v); paint(); } })), el("label", {}, "Description", el("textarea", { value: v.desc, rows: 9, onchange: (e) => { v.desc = e.target.value; edits(v); } })),
        el("ul", { className: "hint" }, ...["Tags: " + tags(v).join(", "), "Category: " + (v.kind === "Comedy" ? "Comedy" : "Education"), "Language: English", "Made for kids: No", "AI label: " + (v.ai ? "Yes, because the pictures look real" : v.kind === "Comedy" ? "No, it’s a cartoon" : "No")].map((t) => el("li", { textContent: t }))));
      body.append(row, ed);
    }
    if (!busy) body.append(insta(v));
    box.append(film(v), body); return box;
  }));
  if (had) document.querySelector(`[data-f="${CSS.escape(had)}"]`)?.focus({ preventScroll: true });
}
/** For Instagram and anywhere else: the video through the device's own share sheet, or as a download; and the words to paste. */
function insta(v) {
  const get = el("button", { textContent: v.got ? "Ready. Tap to send or save" : "Get the video", onclick: async () => {
    try {
      if (!v.got) {
        get.textContent = "Getting it from Cloudflare"; get.disabled = true;
        let b = v.file; if (!b) { const r = await fetch(`${MEDIA}${v.id}.mp4`); if (!r.ok) throw new Error(); b = await r.blob(); }
        const type = (b.type || "video/mp4").split(";")[0]; v.got = new File([b], v.id + (type.includes("webm") ? ".webm" : ".mp4"), { type });
      }
      if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [v.got] })) {
        try { await navigator.share({ files: [v.got] }); } catch (e) { if (e.name === "NotAllowedError") { get.textContent = "Ready. Tap to send or save"; return; } /* it took too long after the tap: one more sends it */ }
      } else { const a = el("a", { href: URL.createObjectURL(v.got), download: v.got.name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10_000); say("Saved to your downloads."); }
      v.got = null; get.textContent = "Get the video";
    } catch { v.got = null; get.textContent = "Get the video"; say("The video didn’t load. Try again."); } finally { get.disabled = false; }
  } });
  const words = el("button", { textContent: "Copy the caption", onclick: () => navigator.clipboard.writeText(v.desc).then(() => say("Caption copied."), () => say("Your browser blocked copying. Tap again.")) });
  get.dataset.f = v.id + "get"; words.dataset.f = v.id + "words";
  return el("div", { className: "row insta", role: "group", ariaLabel: "For Instagram: " + v.title }, el("span", { className: "hint", textContent: "For Instagram" }), get, words);
}
/** A cover until it is tapped: ninety players at once would be heavy. The same player is kept, so choosing doesn't lose your place. */
function film(v) {
  if (v.node) return v.node;
  const player = (go) => { const p = el("video", { src: v.src ?? `${MEDIA}${v.id}.mp4`, controls: true, preload: "metadata", playsInline: true }); if (!v.file) p.poster = v.id + ".jpg"; if (go) p.play().catch(() => {}); return p; };
  if (v.file) return (v.node = player(false));
  return (v.node = el("button", { className: "cover", ariaLabel: "Play " + v.title, onclick: () => { const p = player(true); v.node.replaceWith(p); v.node = p; } }, el("img", { src: v.id + ".jpg", alt: "", loading: "lazy", width: 360, height: 640 })));
}
function edits(v) { if (v.file) return; let e = {}; try { e = JSON.parse(keep.get("edits") || "{}"); } catch { /* start again */ } e[v.id] = { title: v.title, desc: v.desc, pick: v.pick }; keep.set("edits", JSON.stringify(e)); }

/* ---------- upload ---------- */
const clean = (t) => t.replace(/[<>]/g, "");   // YouTube refuses these two
function send(method, url, headers, body, onPct) {
  return new Promise((ok, no) => { const x = new XMLHttpRequest(); x.open(method, url); x.setRequestHeader("Authorization", "Bearer " + token); for (const k in headers) x.setRequestHeader(k, headers[k]); if (onPct) x.upload.onprogress = (e) => e.lengthComputable && onPct(e.loaded / e.total * 100); x.onload = () => (x.status < 300 ? ok(x) : no(problem(x.status, x.responseText))); x.onerror = () => no(problem(0, "")); x.send(body); });
}
async function upload(v, at) {
  let blob = v.file; if (!blob) { const r = await fetch(`${MEDIA}${v.id}.mp4`); if (!r.ok) throw new Error("The video file didn’t load. Try again."); blob = await r.blob(); }
  const meta = JSON.stringify({ snippet: { title: clean(v.title), description: clean(v.desc), tags: tags(v), categoryId: v.kind === "Comedy" ? "23" : "27", defaultLanguage: "en", defaultAudioLanguage: "en" }, status: { ...(at ? { privacyStatus: "private", publishAt: at.toISOString() } : { privacyStatus: "public" }), selfDeclaredMadeForKids: false, containsSyntheticMedia: !!v.ai } });
  const base = "https://www.googleapis.com/upload/youtube/v3/videos?part=snippet,status&uploadType=", type = (blob.type || "video/mp4").split(";")[0], pct = (p) => { v.pct = p; const b = document.querySelector(`[data-id="${CSS.escape(v.id)}"] progress`); if (b) b.value = p; };
  const start = await send("POST", base + "resumable", { "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": type, "X-Upload-Content-Length": blob.size }, meta), to = start.getResponseHeader("Location");
  if (to && new URL(to).hostname.endsWith(".googleapis.com")) return JSON.parse((await send("PUT", to, { "Content-Type": type }, blob, pct)).responseText);
  const cut = "uprooters" + Math.random().toString(36).slice(2);
  return JSON.parse((await send("POST", base + "multipart", { "Content-Type": "multipart/related; boundary=" + cut }, new Blob([`--${cut}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${cut}\r\nContent-Type: ${type}\r\n\r\n`, blob, `\r\n--${cut}--`]), pct)).responseText);
}
$("all").onclick = async () => {
  if (!channel) return show("connect"); if (busy) return;
  const now = picked("now"), w = waiting(); if (!now.length && !w.length) return;
  if (w.length && slot(0) < Date.now() + 15 * 60e3) return say("Pick a first date and time at least 15 minutes from now.");
  if (!$("all").dataset.sure) { $("all").dataset.sure = "1"; $("all").textContent = `Yes, send to ${channel.name}`; setTimeout(() => { delete $("all").dataset.sure; paint(); }, 8000); return say(`${[now.length && `${count(now.length)} will be public on ${channel.name} in a few minutes.`, w.length && `${count(w.length)} will go out one a day.`].filter(Boolean).join(" ")} Tap again to confirm.`); }
  delete $("all").dataset.sure;
  const plan = [...now.map((v) => [v, null]), ...w.map((v, i) => [v, slot(i)])]; $("start").dataset.mine = "1"; busy = true; let sent = 0, set = 0, trouble = "";
  for (const [v, at] of plan) {
    v.state = "Uploading"; v.pct = 0; paint();
    try { const r = await upload(v, at); remember(v.id, r.id); onYouTube.unshift({ id: r.id, snippet: { title: v.title }, status: { privacyStatus: r.status?.privacyStatus ?? (at ? "private" : "public"), publishAt: r.status?.publishAt ?? at?.toISOString() } }); if (at) set++; else sent++; } catch (e) { trouble = e.message; }
    delete v.state; delete v.pct; if (trouble) break;
  }
  const done = [sent && `${sent} posted`, set && `${set} scheduled`].filter(Boolean).join(", ") || "Nothing sent";
  busy = false; delete $("start").dataset.mine; paint(); say(trouble ? `${done}, then it stopped. ${trouble}` : `Done: ${done}.`);
};
window.addEventListener("beforeunload", (e) => { if (busy) e.preventDefault(); });
$("add").onclick = () => { const f = $("file").files[0], t = $("nt").value.trim(); if (!f || !t) return say("Choose a file and give it a title."); videos.push({ id: "own-" + Date.now(), file: f, src: URL.createObjectURL(f), title: t, desc: $("nd").value, ai: $("nai").checked, kind: "Yours", pick: "plan" }); $("file").value = $("nt").value = $("nd").value = ""; $("nai").checked = false; paint(); say("Added at the end of the list."); };

/* ---------- results ---------- */
async function results() {
  $("table").replaceChildren(); $("advice").replaceChildren();
  if (!channel) { $("rn").textContent = "Connect your channel first."; return; }
  $("rn").textContent = "Asking YouTube";
  try {
    await refresh(); const pub = onYouTube.filter((o) => o.status.privacyStatus === "public"), deep = {};
    if (!pub.length) { $("rn").textContent = "No public videos yet. Come back the day after the first one goes out."; return; }
    const q = await api("https://youtubeanalytics.googleapis.com/v2/reports?" + new URLSearchParams({ ids: "channel==MINE", startDate: "2026-12-01", endDate: ymd(new Date()), metrics: "views,averageViewPercentage,subscribersGained", dimensions: "video", sort: "-views", maxResults: "50" }));
    for (const [id, , pct, subs] of q.rows ?? []) deep[id] = { pct, subs };
    const rows = pub.map((o) => ({ title: o.snippet.title, at: o.snippet.publishedAt, views: +(o.statistics?.viewCount ?? 0), ...deep[o.id] })).sort((a, b) => b.views - a.views), sum = (k) => rows.reduce((s, r) => s + (r[k] ?? 0), 0);
    $("rn").textContent = `${rows.length} public ${rows.length === 1 ? "video" : "videos"}, ${sum("views").toLocaleString()} views, ${sum("subs").toLocaleString()} new subscribers. “Watched” and “New subscribers” run two or three days behind.`;
    const tb = el("tbody"); rows.forEach((r) => tb.append(el("tr", {}, el("th", { scope: "row", textContent: r.title }), el("td", { textContent: r.views.toLocaleString() }), el("td", { textContent: r.pct == null ? "Not yet" : Math.round(r.pct) + "%" }), el("td", { textContent: r.subs ?? "Not yet" }))));
    $("table").append(el("table", {}, el("thead", {}, el("tr", {}, ...["Video", "Views", "Watched", "New subscribers"].map((t) => el("th", { scope: "col", textContent: t })))), tb));
    const old = Math.min(...rows.map((r) => Date.parse(r.at))), days = Math.floor((Date.now() - old) / 864e5), fair = rows.filter((r) => r.views >= 100 && r.pct != null).sort((a, b) => b.pct - a.pct), best = fair[0];
    $("advice").append(el("h2", { textContent: "What to promote" }), ...(days < 14 ? [el("p", { textContent: `Nothing yet. Wait until two weeks after the first video (${14 - days} more ${14 - days === 1 ? "day" : "days"}), so the numbers mean something.` })] : !best ? [el("p", { textContent: "Nothing yet. No video has 100 views, so there’s no clear winner." })] : [el("p", { textContent: `“${best.title}”. People watch the most of it: ${Math.round(best.pct)}% on average. Try $25 for a week. In YouTube Studio, open Content, then Promotions. You set the budget and press the button there; this tool can’t spend your money.` }), el("a", { className: "b go", href: "https://studio.youtube.com/", target: "_blank", rel: "noopener", textContent: "Open YouTube Studio" })]));
  } catch (e) { $("rn").textContent = e.message; }
}

/* ---------- start ---------- */
function show(t) { for (const s of ["connect", "videos", "record", "results", "usage"]) $(s).hidden = s !== t; document.querySelectorAll("nav button").forEach((b) => b.setAttribute("aria-current", b.dataset.tab === t ? "page" : "false")); if (t === "results") results(); if (t === "results" || t === "usage") site(); scrollTo(0, 0); }
document.querySelectorAll("nav button").forEach((b) => { b.onclick = () => {
  show(b.dataset.tab);
  // Browsers open Google's window only on a tap. So once they have connected here, the first tap on a tab that needs the channel is that tap.
  if (!auto || channel || token || !["videos", "results"].includes(b.dataset.tab) || !window.google?.accounts?.oauth2) return;
  auto = false; connect(false, b.dataset.tab);
}; });
fetch("videos.json").then((r) => r.json()).then((v) => { let e = {}; try { e = JSON.parse(keep.get("edits") || "{}"); } catch { /* none */ } videos = v.map((x, i) => { const m = e[x.id] ?? {}; return { ...x, ...m, pick: m.pick ?? (m.off || i >= FIRST ? "no" : "plan") }; }); paint(); }).catch(() => say("The video list didn’t load. Reload the page."));
let auto = keep.get("joined") === "1";
show("connect"); paint();
if (pass.get()) { token = pass.get(); load().then(() => { if (!$("connect").hidden) show("videos"); }, () => signOut()); }
/* …/#analytics opens on that tab. It waits for site.js, which loads after this file. */
addEventListener("DOMContentLoaded", () => { const t = { "#analytics": "results", "#usage": "usage" }[location.hash]; if (t) show(t); });
google().catch(() => {});   // ready before the tap, so the browser lets Google's window open
