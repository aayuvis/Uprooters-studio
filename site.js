/* The website's numbers: who visits (Analytics) and what they use (Usage). Totals from our own server, read with the owner's code. Nobody can be picked out of them. */
"use strict";
const COUNTS = "https://uprooters-members.bizzing.workers.dev/report";
let span = 30, report = null, dayPair = null, names = {}, setup = "", asked = 0;
const num = (n) => n.toLocaleString("en-US"), dayOf = (d, o = { month: "short", day: "numeric" }) => new Date(d + "T12:00:00").toLocaleDateString("en-US", o);
const PAGE = { home: "Front page", guides: "Guides", lessons: "Question pages", videos: "Video pages", today: "Today", path: "Path", library: "Library: courses", watch: "Library: videos", accent: "Speak: Pronounce", americanisms: "Speak: Americanisms", coach: "Coach", me: "Me", lesson: "Lessons", journeys: "Programs", session: "Sessions (coffee, drive…)", daily: "Swipe", swipe: "Swipe inside a tab", reference: "Speak: Get the reference", "reference-cards": "Reference cards", tools: "Tools", practice: "Practice", dress: "Dress Sharp", style: "Your work style", usa: "Know the US", interview: "Preparing for an interview", jobs: "Looking for a new job", notes: "Founders’ notes", check: "Full skills check", move: "Move to another device", start: "First questions", join: "Join and plans", terms: "Terms", privacy: "Privacy" };
const FROM = { chatgpt: "ChatGPT", claude: "Claude", gemini: "Gemini", perplexity: "Perplexity", copilot: "Copilot", youtube: "YouTube", google: "Google", search: "Other search", linkedin: "LinkedIn", instagram: "Instagram", facebook: "Facebook", whatsapp: "WhatsApp", x: "X", reddit: "Reddit", other: "Another website", direct: "Typed it, an app, or a message" };
const ON = { phone: "Phone", tablet: "Tablet", computer: "Computer" };
const CARDS = { feed: "Swipe: 12 cards", ref: "Reference: 12 cards", speak: "Americanisms: 12 cards", clips: "Videos: 12 cards", replies: "Replies: 12 cards" };
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1).replace(/-/g, " ");
function called(ref) {
  const [k, id = ""] = ref.split(":"), t = names[ref];
  if (t) return ({ talk: "Coach: ", program: "Program: ", tool: "Tool: ", interview: "Interview: ", jobs: "Job search: ", accent: "Pronounce: ", americanisms: "Americanisms: " }[k] ?? "") + t;
  return k === "cards" ? CARDS[id] ?? "12 cards" : k === "skill" ? "Skill: " + cap(id) : k === "session" ? "Session: " + cap(id) : k === "coach" ? "Coach: " + cap(id) : k === "swipe" ? "Swipe: " + cap(id) : ref;
}
let lands; try { lands = new Intl.DisplayNames(["en"], { type: "region" }); } catch { /* the code will do */ }
const land = (c) => (c === "other" ? "Not known" : lands?.of(c) ?? c);
const of = (kind) => report.totals.filter((t) => t[0] === kind && t[2] > 0), sumOf = (l) => l.reduce((n, t) => n + t[2], 0);

/* ---------- once: switch it on ---------- */
function start(box, wrong) {
  const code = el("input", { id: "code", autocomplete: "off", spellcheck: false, placeholder: "24 letters and numbers" });
  const open = () => { const c = code.value.replace(/\s/g, "").toUpperCase().replace(/O/g, "0").replace(/[IL]/g, "1"); if (!/^[0-9A-F]{24}$/.test(c)) return say("The code is 24 letters and numbers. Copy all of it."); keep.set("code", c); site(true); };
  code.onkeydown = (e) => { if (e.key === "Enter") open(); };
  const step = (t, how, b) => el("li", {}, el("h2", { textContent: t }), el("p", { textContent: how }), el("div", { className: "row" }, b));
  box.replaceChildren(el("h2", { textContent: "Connect Supabase" }), el("p", { textContent: wrong ? "That code doesn’t open the numbers. If you’ve run the setup again, only the newest code works." : "Switch this on once. It takes two minutes." }), el("ol", {},
    step("Copy the setup text", "It makes a small table for daily totals. Nothing else changes.", el("button", { className: "go", textContent: "Copy the setup text", onclick: () => (setup ? navigator.clipboard.writeText(setup).then(() => say("Copied"), () => say("Your browser blocked copying. Tap again.")) : say("Still loading. Tap again in a moment.")) })),
    step("Paste it in Supabase and press Run", "Pick the project Uprooters-club if it asks. If it warns you about the query, press Run anyway: it only adds.", el("a", { className: "b", href: "https://supabase.com/dashboard/project/_/sql/new", target: "_blank", rel: "noopener", textContent: "Open Supabase" })),
    el("li", {}, el("h2", { textContent: "Copy the code it shows" }), el("p", { textContent: "It appears under the text after you press Run. It’s kept only in this browser." }), el("label", { htmlFor: "code", textContent: "Paste the code here" }), code, el("div", { className: "row" }, el("button", { className: "go", textContent: "Show my numbers", onclick: open })))));
  if (!setup) fetch("usage.sql").then((r) => r.text()).then((t) => { setup = t; }).catch(() => {});
}

/* ---------- ask, then draw both pages ---------- */
async function site(fresh) {
  const boxes = [$("site"), $("used")], me = ++asked, code = keep.get("code");
  if (!code) { report = null; boxes.forEach((b) => b.replaceChildren()); return start($(!$("usage").hidden ? "used" : "site")); }
  if (report && !fresh) return draw();
  if (!report) boxes.forEach((b) => b.replaceChildren(el("p", { textContent: "Getting the numbers" })));
  const fail = (t) => boxes.forEach((b) => b.replaceChildren(el("p", { textContent: t }), el("div", { className: "row" }, el("button", { textContent: "Try again", onclick: () => site(true) }))));
  try {
    const get = (days) => fetch(COUNTS, { method: "POST", body: JSON.stringify({ code, days }) });
    const [r, d, n] = await Promise.all([get(span), get(1), Object.keys(names).length ? names : fetch(APP + "/data/names.json").then((x) => x.json()).catch(() => ({}))]);
    if (me !== asked) return;
    names = n;
    if (r.status === 401) { keep.set("code", ""); report = null; boxes.forEach((b) => b.replaceChildren()); return start($(!$("usage").hidden ? "used" : "site"), true); }
    if (!r.ok) { report = null; return fail(r.status === 429 ? "Too many tries. Wait a minute." : "Our server didn’t answer. Try again in a few minutes."); }
    dayPair = d.ok ? await d.json() : null; report = await r.json(); draw();
  } catch { if (me === asked) { report = null; fail("The connection dropped. Check your internet and try again."); } }
}
const spans = () => { const g = el("div", { className: "seg" }, ...[7, 30, 90].map((d) => { const b = el("button", { textContent: `${d} days`, onclick: () => { span = d; site(true); } }); b.setAttribute("aria-pressed", span === d); return b; })); g.setAttribute("role", "group"); g.setAttribute("aria-label", "How far back"); return g; };
const nothing = () => el("p", { textContent: "Nothing counted yet. Counting is on: open uprootersclub.com, wait a minute, then come back here." });
/** Today beside yesterday, from the one-day report: each total comes with the day before it. */
function sinceYesterday() {
  if (!dayPair) return "";
  const n = (i, kind, name) => dayPair.totals.filter((t) => t[0] === kind && (!name || t[1] === name)).reduce((s, t) => s + t[i], 0);
  const rows = [["Visitors", "visit", "day"], ["New visitors", "visit", "new"], ["Things opened", "open"], ["Things finished", "done"]].map(([t, k, m]) => { const a = n(2, k, m), b = n(3, k, m); return [t, num(a), num(b), a === b ? "Same" : (a > b ? "+" : "−") + num(Math.abs(a - b))]; });
  return el("section", { id: "today" }, el("h3", { textContent: "Today against yesterday" }), table(["", "Today", "Yesterday", "Change"], rows), el("p", { className: "hint", textContent: `Today isn’t over: it runs to midnight in California.${report.since === report.today ? " Counting began today, so yesterday is empty." : ""}` }));
}
/** From looking to joining: the invitation (it opens after 20 seconds, once a week) and the page with the plans. */
function joining() {
  const n = (kind, name) => report.totals.find((t) => t[0] === kind && t[1] === name)?.[2] ?? 0, shown = n("open", "invite"), start = n("done", "invite"), join = n("page", "join");
  if (!shown && !join) return "";
  return el("section", { id: "joining" }, el("h3", { textContent: "From looking to joining" }), table(["", "Times"], [["Saw the pop-up", num(shown)], ["Pressed “Start 7 days free” on it", num(start)], ["Opened the page with the plans", num(join)]]),
    el("p", { className: "hint", textContent: `${shown >= 20 ? `${Math.round((start / shown) * 100)}% of pop-ups led to a press. ` : "Too few pop-ups for a percentage yet. "}People also reach the plans from a locked lesson or a link. Who joined and paid is in Stripe.` }));
}
/** Bars with a number: longest first. */
function bars(title, list, word, note) {
  if (!list.length) return "";
  const all = sumOf(list), top = list[0][2], few = 8;
  const row = (t) => { const i = el("i"); i.style.width = Math.max(1, (t[2] / top) * 100) + "%"; return el("li", {}, el("span", { textContent: word(t[1]) }), el("b", { textContent: num(t[2]) }), el("small", { textContent: Math.round((t[2] / all) * 100) + "%" }), i); };
  return el("section", { className: "bars" }, el("h3", { textContent: title }), note ? el("p", { className: "hint", textContent: note }) : "", el("ul", {}, ...list.slice(0, few).map(row)), list.length > few ? el("details", {}, el("summary", { textContent: `${list.length - few} more` }), el("ul", {}, ...list.slice(few).map(row))) : "");
}
/** One bar a day. Point, tap or use the arrow keys to read a day. */
function chart(days) {
  const top = Math.max(4, ...days.map((d) => d[1])), read = el("p", { className: "read" }), plot = el("div", { className: "plot", tabIndex: 0 });
  read.setAttribute("aria-live", "polite"); plot.setAttribute("role", "group"); plot.setAttribute("aria-label", "Visitors each day. Use the arrow keys to read a day.");
  let at = days.length - 1;
  const cols = days.map((d) => { const b = el("i"); b.style.height = (d[1] / top) * 100 + "%"; return el("span", {}, b); });
  const pick = (i) => { cols[at].className = ""; at = Math.max(0, Math.min(days.length - 1, i)); cols[at].className = "at"; const [d, v, n] = days[at]; read.textContent = `${dayOf(d, { weekday: "short", month: "short", day: "numeric" })}: ${num(v)} ${v === 1 ? "visitor" : "visitors"}, ${num(n)} new`; };
  const near = (e) => { const r = plot.getBoundingClientRect(); pick(Math.floor(((e.clientX - r.left) / r.width) * days.length)); };
  plot.onpointermove = near; plot.onpointerdown = near;
  plot.onkeydown = (e) => { const k = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: days.length - 1 }[e.key]; if (k !== undefined) { e.preventDefault(); pick(k); } };
  plot.append(...cols); pick(at);
  return el("div", { className: "chart" }, read, el("small", { className: "max", textContent: num(top) }), plot, el("div", { className: "ends" }, el("small", { textContent: dayOf(days[0][0]) }), el("small", { textContent: "Today" })));
}
const table = (heads, rows) => el("table", {}, el("thead", {}, el("tr", {}, ...heads.map((t) => el("th", { scope: "col", textContent: t })))), el("tbody", {}, ...rows.map(([h, ...c]) => el("tr", {}, el("th", { scope: "row", textContent: h }), ...c.map((x) => el("td", { textContent: x }))))));

function draw() {
  const r = report, s = $("site"), u = $("used"), pages = of("page");
  if (!r.since) { s.replaceChildren(nothing()); u.replaceChildren(nothing()); return; }
  /* who visits */
  const day = r.days.at(-1)[1], fresh = r.days.reduce((n, d) => n + d[2], 0), tile = (n, t) => el("div", {}, el("b", { textContent: num(n) }), el("span", { textContent: t })), began = r.since > r.from;
  s.replaceChildren(spans(), el("div", { className: "tiles" }, tile(day, "visitors today"), tile(r.week, "this week"), tile(r.month, "this month"), tile(fresh, `new in ${span} days`)), sinceYesterday(), joining(), el("h3", { textContent: "Each day" }), chart(r.days),
    el("p", { className: "hint", textContent: `A visitor is one phone, tablet or computer. Weeks start on Monday; days turn at midnight in California.${began ? ` Counting began ${dayOf(r.since)}.` : ""}` }),
    el("div", { className: "cols" }, bars("Where they come from", of("from"), (x) => FROM[x] ?? x), bars("Country", of("land"), land), bars("Device", of("on"), (x) => ON[x] ?? x)),
    el("details", {}, el("summary", { textContent: "Every day as a table" }), table(["Day", "Visitors", "New"], [...r.days].reverse().filter((d) => d[0] >= r.since).map((d) => [dayOf(d[0]), num(d[1]), num(d[2])]))));
  /* what they use */
  const things = new Map(); for (const [k, n, c] of r.totals) if ((k === "open" || k === "done") && n !== "invite" && c > 0) { const t = things.get(n) ?? { ref: n, open: 0, done: 0 }; t[k] = c; things.set(n, t); }
  const list = [...things.values()].sort((a, b) => b.open - a.open || b.done - a.done), lesson = (x) => /^([A-Z]?\d|AD)/.test(x.ref), video = (x) => x.ref.startsWith("v:"), visitors = r.days.reduce((n, d) => n + d[1], 0);
  const both = (title, l) => { if (!l.length) return ""; const rows = l.map((x) => [called(x.ref), x.open ? num(x.open) : "–", x.done ? num(x.done) : "–", x.done && x.open >= 5 && x.done <= x.open ? Math.round((x.done / x.open) * 100) + "%" : "–"]), h = ["", "Opened", "Finished", "Share"]; return el("section", {}, el("h3", { textContent: title }), table(h, rows.slice(0, 10)), rows.length > 10 ? el("details", {}, el("summary", { textContent: `${rows.length - 10} more` }), table(h, rows.slice(10))) : ""); };
  const top = pages.filter((p) => !["today", "start"].includes(p[1]))[0], best = [...list].filter((x) => lesson(x) || video(x)).sort((a, b) => b.done - a.done)[0], say1 = [top && `After Today, they open ${PAGE[top[1]] ?? top[1]} most (${num(top[2])} times).`, best?.done && `The most finished: “${called(best.ref)}” (${num(best.done)}).`].filter(Boolean).join(" ");
  u.replaceChildren(spans(), visitors < 30 ? el("p", { textContent: `Only ${num(visitors)} ${visitors === 1 ? "visit" : "visits"} so far, so read this as a first look, not a verdict.` }) : "", say1 ? el("p", { className: "lead", textContent: say1 }) : "",
    bars("Parts of the app", pages, (x) => PAGE[x] ?? x, "Times each part was opened."), both("Lessons", list.filter(lesson)), both("Videos", list.filter(video)), both("Everything else", list.filter((x) => !lesson(x) && !video(x))),
    el("p", { className: "hint", textContent: "Share is finished out of opened, shown from 5 openings. These are totals. They can’t show who did what, or whether one person opened a lesson ten times." }),
    el("p", {}, el("a", { href: APP + "/today/?count=0", target: "_blank", rel: "noopener", textContent: "Don’t count this device" }), " Open it once on each device you test with, in the browser you use there."));
}
