import { expect, test, type Page } from "@playwright/test";

/** Uprooters Studio : the owner's tool that puts videos on the YouTube channel. Google is played by this file. */
const ID = "123-abc.apps.googleusercontent.com", ALL = "youtube.upload youtube.readonly yt-analytics.readonly".split(" ").map((s) => "https://www.googleapis.com/auth/" + s).join(" ");
type Sent = { snippet: { title: string; description: string; tags: string[]; categoryId: string }; status: { privacyStatus: string; publishAt: string; selfDeclaredMadeForKids: boolean; containsSyntheticMedia: boolean } };
type Item = { id: string; snippet: { title: string; publishedAt?: string }; status: { privacyStatus: string; publishAt?: string }; statistics?: { viewCount: string } };

async function google(page: Page, o: { have?: Item[]; stopAfter?: number; scope?: string; noLocation?: boolean; rows?: unknown[] } = {}) {
  const sent: Sent[] = [], bytes: number[] = [], strangers: string[] = [], have = o.have ?? [], cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "Location" };
  page.on("request", (r) => { if (!/^(http:\/\/localhost|blob:|data:)/.test(r.url()) && !/^https:\/\/(uprootersclub\.com|uprooters-members\.bizzing\.workers\.dev\/media|accounts\.google\.com|[a-z]+\.googleapis\.com)\//.test(r.url())) strangers.push(r.url()); });
  await page.route("https://accounts.google.com/**", (r) => r.fulfill({ contentType: "text/javascript", body: `window.google={accounts:{oauth2:{initTokenClient:(c)=>({requestAccessToken:()=>setTimeout(()=>(window.asked=(window.asked||0)+1,c.callback)({access_token:"T",expires_in:3599,scope:${JSON.stringify(o.scope ?? ALL)}}),5)})}}}` }));
  await page.route("https://*.googleapis.com/**", async (r) => {
    const q = r.request(), u = new URL(q.url()), json = (body: unknown, status = 200, headers = {}) => r.fulfill({ status, json: body, headers: { ...cors, ...headers } });
    if (q.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    expect(q.headers().authorization).toBe("Bearer T");
    if (u.pathname.endsWith("/channels")) return json({ items: [{ id: "UC1", snippet: { title: "Uprooters Club" }, contentDetails: { relatedPlaylists: { uploads: "UU1" } } }] });
    if (u.pathname.endsWith("/playlistItems")) return json({ items: have.map((h) => ({ contentDetails: { videoId: h.id } })) });
    if (u.pathname.endsWith("/reports")) return json({ rows: o.rows ?? [] });
    if (u.pathname.includes("/upload/")) {
      if (q.method() === "PUT") { bytes.push(q.postDataBuffer()?.length ?? 0); return json({ id: "new" + sent.length, status: { privacyStatus: sent.at(-1)!.status.privacyStatus, publishAt: sent.at(-1)!.status.publishAt } }); }
      if (u.searchParams.get("uploadType") === "multipart") return json({ id: "multi" + sent.length, status: { privacyStatus: sent.at(-1)!.status.privacyStatus, publishAt: sent.at(-1)!.status.publishAt } });
      if (sent.length === o.stopAfter) return json({ error: { code: 403, message: "x", errors: [{ reason: "quotaExceeded" }] } }, 403);
      sent.push(q.postDataJSON()); return json({}, 200, o.noLocation ? {} : { Location: "https://www.googleapis.com/upload/youtube/v3/videos?upload_id=1" });
    }
    return json({ items: have });
  });
  return { sent, bytes, strangers };
}
async function connect(page: Page) {
  await page.goto("/Uprooters-studio/"); // the Client ID is built in: one tap
  await page.getByRole("button", { name: "Connect with Google" }).click();
}

test("connects, then schedules every video once, a day apart, private until its day", async ({ page }) => {
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  const g = await google(page); await connect(page);
  await expect(page.locator("#who")).toHaveText("Uprooters Club");
  await page.getByRole("button", { name: "Schedule 14 videos" }).click();
  expect(g.sent).toHaveLength(0);                                     // the first tap only asks
  await page.getByRole("button", { name: "Yes, send to Uprooters Club" }).click();
  await expect(page.locator("#say")).toContainText("Done: 14 scheduled", { timeout: 25_000 });
  expect(g.sent).toHaveLength(14); expect(Math.min(...g.bytes)).toBeGreaterThan(500_000);
  g.sent.forEach((s, i) => {
    expect(s.status).toMatchObject({ privacyStatus: "private", selfDeclaredMadeForKids: false });
    const d = new Date(s.status.publishAt), z = new Date(g.sent[0].status.publishAt); expect(d.getTime()).toBeGreaterThan(Date.now()); expect(d.getHours()).toBe(9);
    expect(Math.round((d.getTime() - z.getTime()) / 864e5)).toBe(i); expect(s.snippet.description).toContain("uprootersclub.com");
  });
  expect(g.sent.filter((s) => s.status.containsSyntheticMedia)).toHaveLength(4);
  expect(new Set(g.sent.map((s) => s.snippet.title)).size).toBe(14);
  await expect(page.getByRole("button", { name: "Nothing picked yet" })).toBeDisabled();
  expect(g.strangers).toEqual([]); expect(errors).toEqual([]);
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage }))).not.toContain('"T"');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("a video already on the channel is never sent again, and new ones queue after the last", async ({ page }) => {
  const last = new Date(Date.now() + 5 * 864e5), g = await google(page, { have: [{ id: "a", snippet: { title: "“How are you?” is not a question" }, status: { privacyStatus: "private", publishAt: last.toISOString() } }] });
  await connect(page); await page.getByRole("button", { name: "Schedule 13 videos" }).click(); await page.getByRole("button", { name: /^Yes/ }).click();
  await expect.poll(() => g.sent.length, { timeout: 20_000 }).toBe(13);
  expect(g.sent.some((s) => /How are you/.test(s.snippet.title))).toBe(false);
  expect(Date.parse(g.sent[0].status.publishAt)).toBeGreaterThan(last.getTime());
});

test("a daily limit stops it cleanly and says what to do; the rest wait", async ({ page }) => {
  await google(page, { stopAfter: 3 }); await connect(page);
  await page.getByRole("button", { name: "Schedule 14 videos" }).click(); await page.getByRole("button", { name: /^Yes/ }).click();
  await expect(page.locator("#say")).toContainText("3 scheduled, then it stopped. YouTube’s daily limit", { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Schedule 11 videos" })).toBeEnabled();
});

test("works when the browser hides the upload address, and an edited title is the one sent", async ({ page }) => {
  const g = await google(page, { noLocation: true, stopAfter: 1 }); await connect(page);
  const one = page.locator("article").first(); await one.getByText("See or change what YouTube gets").click(); await one.getByLabel("Title").fill("My <own> title"); await one.getByLabel("Title").blur();
  await page.getByRole("button", { name: "Schedule 14 videos" }).click(); await page.getByRole("button", { name: /^Yes/ }).click();
  await expect(page.locator("#say")).toContainText("1 scheduled", { timeout: 15_000 }); expect(g.sent[0].snippet.title).toBe("My own title");
});

test("refuses a client secret, and says so when a Google box was not ticked", async ({ page }) => {
  await google(page, { scope: "https://www.googleapis.com/auth/youtube.readonly" }); await page.goto("/Uprooters-studio/");
  await page.getByText("If Google shows an error").click(); await expect(page.getByLabel("Client ID")).toHaveValue(/^842453862733-.+\.apps\.googleusercontent\.com$/);
  await page.getByLabel("Client ID").fill("GOCSPX-abcdef"); await page.getByRole("button", { name: "Connect with Google" }).click();
  await expect(page.locator("#say")).toContainText("client secret"); await expect(page.getByLabel("Client ID")).toHaveValue("");
  await page.getByLabel("Client ID").fill(ID); await page.getByRole("button", { name: "Connect with Google" }).click();
  await expect(page.locator("#say")).toContainText("tick every box"); await expect(page.locator("#who")).toHaveText("Not connected");
});

test("results name a winner only after two weeks and 100 views", async ({ page }) => {
  const at = (d: number) => new Date(Date.now() - d * 864e5).toISOString(), v = (id: string, title: string, views: string, d: number): Item => ({ id, snippet: { title, publishedAt: at(d) }, status: { privacyStatus: "public" }, statistics: { viewCount: views } });
  await google(page, { have: [v("a", "Big but skipped", "900", 20), v("b", "Loved", "150", 15), v("c", "Tiny", "9", 14)], rows: [["a", 900, 41, 1], ["b", 150, 88, 6], ["c", 9, 99, 0]] });
  await connect(page); await expect(page.locator("#who")).toHaveText("Uprooters Club"); await page.getByRole("button", { name: "Analytics" }).click();
  await expect(page.locator("#advice")).toContainText("“Loved”"); await expect(page.locator("#rn")).toContainText("3 public videos, 1,059 views, 7 new subscribers");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("post one now, schedule two, leave the rest: each goes exactly where it was put, with every field filled", async ({ page }) => {
  const g = await google(page); await connect(page);
  await expect(page.locator("article")).toHaveCount(111);
  await page.getByRole("button", { name: "Clear all of these" }).click(); await expect(page.getByRole("button", { name: "Nothing picked yet" })).toBeDisabled();
  const at = (n: number) => page.locator("article").nth(n);
  await at(20).getByRole("button", { name: "Post now" }).click(); await at(3).getByRole("button", { name: "Schedule" }).click(); await at(30).getByRole("button", { name: "Schedule" }).click();
  await expect(at(30).locator(".st")).toContainText("Planned for"); await expect(at(0).locator(".st")).toHaveText("Not picked");
  const titles = await Promise.all([20, 3, 30].map((n) => at(n).locator("h2").innerText()));
  await page.reload(); await expect(page.locator("#who")).toHaveText("Uprooters Club");            // the choices are kept
  await page.getByRole("button", { name: "Post 1 now, schedule 2" }).click(); await expect(page.locator("#say")).toContainText("1 video will be public"); expect(g.sent).toHaveLength(0);
  await page.getByRole("button", { name: /^Yes/ }).click(); await expect(page.locator("#say")).toContainText("Done: 1 posted, 2 scheduled", { timeout: 15_000 });
  expect(g.sent.map((s) => s.snippet.title)).toEqual(titles);
  expect(g.sent.map((s) => [s.status.privacyStatus, !!s.status.publishAt])).toEqual([["public", false], ["private", true], ["private", true]]);
  for (const s of g.sent) { expect(s.snippet.description.length).toBeGreaterThan(150); expect(s.snippet.tags.length).toBeGreaterThan(5); expect(["23", "27"]).toContain(s.snippet.categoryId); expect(typeof s.status.containsSyntheticMedia).toBe("boolean"); }
  await expect(at(20).locator(".st")).toHaveText("Public on your channel");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("every video in the list has its film in the app, a cover, and words YouTube accepts", async ({ request }) => {
  const list = await (await request.get("/Uprooters-studio/videos.json")).json() as { id: string; title: string; desc: string; kind: string; ai: boolean }[];
  expect(new Set(list.map((v) => v.title)).size).toBe(list.length);
  await Promise.all(list.map(async (v) => {
    expect(v.title.length, v.id).toBeLessThanOrEqual(100); expect(v.title + v.desc, v.id).not.toMatch(/[<>]/); expect(v.desc, v.id).toContain("uprootersclub.com"); expect(v.ai, v.id).toBe(v.kind === "Lesson");
    expect((await request.get(`/Uprooters-studio/${v.id}.jpg`)).status(), v.id).toBe(200);
    expect((await request.head(`https://uprooters-members.bizzing.workers.dev/media/watch/clip/${v.id}.mp4`)).status(), v.id).toBe(200);
  }));
});

test("an idea becomes talking points, a take, and a post; the camera is off at every way out", async ({ page }) => {
  await page.addInitScript(() => { const w = window as unknown as { tracks: MediaStreamTrack[]; opened: string }, m = navigator.mediaDevices, real = m.getUserMedia.bind(m); w.tracks = []; m.getUserMedia = async (c) => { const s = await real(c); w.tracks.push(...s.getTracks()); return s; }; window.open = (u) => { w.opened = String(u); return null; }; });
  const live = () => page.evaluate(() => (window as unknown as { tracks: MediaStreamTrack[] }).tracks.filter((t) => t.readyState === "live").length);
  const g = await google(page); await connect(page); await page.getByRole("button", { name: "Clear all of these" }).click();
  await page.getByRole("button", { name: "Record", exact: true }).first().click(); await expect(page.getByRole("button", { name: "Open the camera" })).toBeDisabled();
  await page.getByLabel("What do you want to talk about?").fill("My boss said circle back & I waited"); await page.getByRole("button", { name: "Get talking points from Claude" }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { opened?: string }).opened ?? "")).toContain(encodeURIComponent("circle back & I waited"));
  await page.locator("#script").fill("**TITLE:** He said “circle back”\nDESCRIPTION: I waited three weeks. Nobody circled.\n\nSCRIPT:\n1. He said, let’s circle back.\n- I waited.\nContinue learning more at uprootersclub.com."); await page.locator("#script").blur();
  await expect(page.locator("#script")).toHaveValue("He said, let’s circle back.\nI waited.\nContinue learning more at uprootersclub.com."); await expect(page.locator("#rtitle")).toHaveValue("He said “circle back”");
  await page.getByRole("button", { name: "Open the camera" }).click(); await expect(page.locator("#cue p")).toHaveCount(3); expect(await live()).toBe(2);
  await page.keyboard.press("Escape"); await expect(page.locator("#booth")).toBeHidden(); expect(await live()).toBe(0);
  await page.getByRole("button", { name: "Open the camera" }).click(); await page.locator("#rec").click(); await expect(page.locator("#rec")).toHaveText("Stop", { timeout: 8000 }); await page.waitForTimeout(1500);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.locator("#rec").click(); await expect(page.locator("#review")).toBeVisible({ timeout: 12_000 }); expect(await live()).toBe(0);
  const [w, h] = await page.evaluate(async () => { const v = document.getElementById("play") as HTMLVideoElement; if (!v.videoWidth) await new Promise((ok) => v.addEventListener("loadedmetadata", ok)); return [v.videoWidth, v.videoHeight]; }); expect([w, h]).toEqual([1080, 1920]);
  await page.getByLabel("When should it go out?").selectOption("now"); await page.getByRole("button", { name: "Use this take" }).click();
  await expect(page.locator("article").first().locator("h2")).toHaveText("He said “circle back”"); await page.getByRole("button", { name: "Post 1 now" }).click(); await page.getByRole("button", { name: /^Yes/ }).click();
  await expect(page.locator("#say")).toContainText("Done: 1 posted", { timeout: 15_000 });
  expect(g.sent[0].status).toMatchObject({ privacyStatus: "public", containsSyntheticMedia: false, selfDeclaredMadeForKids: false }); expect(g.sent[0].snippet.description).toContain("uprootersclub.com"); expect(g.bytes[0]).toBeGreaterThan(20_000); expect(g.strangers).toEqual([]);
});

test("after the first time it connects by itself: a reload stays signed in, and a new tab connects on the first tap", async ({ page, context }) => {
  await google(page); await page.goto("/Uprooters-studio/");
  await page.getByRole("button", { name: "Videos", exact: true }).click(); await expect(page.locator("#who")).toHaveText("Not connected"); // never before they have said yes once
  await page.getByRole("button", { name: "Connect", exact: true }).click(); await page.getByRole("button", { name: "Connect with Google" }).click(); await expect(page.locator("#who")).toHaveText("Uprooters Club");
  await page.reload(); await expect(page.locator("#who")).toHaveText("Uprooters Club"); expect(await page.evaluate(() => (window as unknown as { asked?: number }).asked)).toBeUndefined();
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage }))).not.toContain('"token"');
  const next = await context.newPage(); await google(next); await next.goto("/Uprooters-studio/"); await expect(next.locator("#who")).toHaveText("Not connected"); await next.waitForFunction(() => "google" in window);
  await next.getByRole("button", { name: "Analytics", exact: true }).click(); await expect(next.locator("#who")).toHaveText("Uprooters Club");
  await expect(next.getByRole("heading", { name: "Analytics", exact: true })).toBeVisible();
});

test("a video for Instagram: the file from Cloudflare and its caption", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.addInitScript(() => { Object.defineProperty(navigator, "canShare", { value: () => true }); Object.defineProperty(navigator, "share", { value: async (d: { files: File[] }) => { (window as unknown as { sent: unknown[] }).sent = [d.files[0].name, d.files[0].type, d.files[0].size]; } }); });
  await page.goto("/Uprooters-studio/"); await page.getByRole("button", { name: "Videos", exact: true }).click();
  const one = page.locator("[data-id=toon-coffee]"), get = one.getByRole("button", { name: "Get the video" }), phone = await page.evaluate(() => matchMedia("(pointer: coarse)").matches);
  await one.getByRole("button", { name: "Copy the caption" }).click(); expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("uprootersclub.com");
  const from = page.waitForRequest(/workers\.dev\/media\/watch\/clip\/toon-coffee\.mp4$/), file = phone ? null : page.waitForEvent("download");
  await get.click(); await from;
  if (file) expect((await file).suggestedFilename()).toBe("toon-coffee.mp4");
  else await expect.poll(() => page.evaluate(() => (window as unknown as { sent?: unknown[] }).sent)).toEqual(["toon-coffee.mp4", "video/mp4", 9453065]);
  await expect(get).toBeEnabled(); expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await one.scrollIntoViewIfNeeded(); await one.screenshot({ path: `${process.env.S ?? "test-results"}/ig-${phone ? "p" : "d"}.png` });
});
