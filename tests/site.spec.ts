import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const CODE = "A1B2".repeat(6);
const days = (n: number, f: (i: number) => [number, number]) => Array.from({ length: n }, (_, i) => [new Date(Date.UTC(2027, 1, 1) - (n - 1 - i) * 864e5).toISOString().slice(0, 10), ...f(i)]);
const full = (n: number) => ({ today: "2027-02-01", from: days(n, () => [0, 0])[0][0], since: "2026-12-29", week: 21, month: 64, days: days(n, (i) => [(i * 7) % 23, i % 4]), totals: n === 1 ? [["visit", "day", 9, 4], ["visit", "new", 2, 2], ["open", "1.4", 6, 9], ["done", "1.4", 3, 0]] : [
  ["page", "today", 210, 9], ["page", "watch", 96, 0], ["page", "lesson", 71, 0], ["page", "daily", 60, 0], ["open", "1.4", 31, 0], ["done", "1.4", 12, 0], ["open", "v:toon-tone", 44, 0], ["done", "v:toon-tone", 29, 0], ["open", "talk:raise", 9, 0], ["done", "cards:feed", 18, 0], ["open", "<img src=x onerror=alert(1)>", 1, 0], ["open", "2.2", 0, 5], ["open", "invite", 40, 0], ["done", "invite", 6, 0], ["page", "join", 11, 0],
  ["from", "youtube", 55, 0], ["from", "direct", 40, 0], ["land", "US", 70, 0], ["land", "IN", 20, 0], ["land", "other", 2, 0], ["on", "phone", 80, 0], ["on", "computer", 15, 0]] });
async function server(page: Page, answer: (b: { code: string; days: number }) => { status?: number; json: unknown }) {
  const asked: { code: string; days: number }[] = [];
  await page.route("https://accounts.google.com/**", (r) => r.abort());
  await page.route("https://uprootersclub.com/data/names.json", (r) => r.fulfill({ json: { "1.4": "Disagree about the work", "v:toon-tone": "Tone", "talk:raise": "Ask for a raise" }, headers: { "access-control-allow-origin": "*" } }));
  await page.route("https://uprooters-members.bizzing.workers.dev/**", (r) => { expect(r.request().method()).toBe("POST"); const b = r.request().postDataJSON(); asked.push(b); const a = answer(b); return r.fulfill({ status: a.status ?? 200, json: a.json, headers: { "access-control-allow-origin": "*" } }); });
  return asked;
}
const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

test("the website's numbers: switched on once with a code, then who visits and what they use", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(e.message));
  const asked = await server(page, (b) => (b.code === CODE ? { json: full(b.days) } : { status: 401, json: { error: "code" } }));
  await page.goto("/Uprooters-studio/"); await page.getByRole("button", { name: "Analytics" }).click();
  await page.waitForLoadState("networkidle"); await fits(page);
  await page.getByRole("button", { name: "Copy the setup text" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(readFileSync("usage.sql", "utf8"));
  const box = page.getByLabel("Paste the code here"), go = page.getByRole("button", { name: "Show my numbers" });
  await box.fill("hello"); await go.click(); expect(asked).toHaveLength(0);
  await box.fill("F".repeat(24)); await go.click(); await expect(page.getByText("That code doesn’t open the numbers.")).toBeVisible();
  await box.fill(` ${CODE.toLowerCase().replaceAll("1", "l")} `); await go.click();
  await expect(page.locator(".tiles")).toContainText("21this week"); await expect(page.locator(".plot span")).toHaveCount(30);
  await expect(page.locator(".cols")).toContainText("United States"); await expect(page.locator(".cols")).toContainText("YouTube"); await fits(page);
  for (const row of ["Visitors 9 4 +5", "New visitors 2 2 Same", "Things opened 6 9 −3", "Things finished 3 0 +3"]) await expect(page.getByRole("row", { name: row, exact: true })).toBeVisible();
  await expect(page.getByRole("row", { name: "Pressed “Start 7 days free” on it 6" })).toBeVisible(); await expect(page.locator("#joining")).toContainText("15% of pop-ups led to a press.");
  await page.locator(".plot").focus(); await page.keyboard.press("Home"); await expect(page.locator(".read")).toContainText("Jan 3: 0 visitors, 0 new");
  await page.getByRole("button", { name: "90 days" }).click(); await expect(page.locator(".plot span")).toHaveCount(90); expect(asked.slice(-2)).toEqual([{ code: CODE, days: 90 }, { code: CODE, days: 1 }]); await fits(page);
  await page.getByRole("button", { name: "Usage", exact: true }).click();
  await expect(page.locator(".lead")).toHaveText("After Today, they open Library: videos most (96 times). The most finished: “Tone” (29).");
  await expect(page.getByRole("row", { name: "Disagree about the work 31 12 39%" })).toBeVisible(); await expect(page.getByRole("row", { name: "Coach: Ask for a raise 9 – –" })).toBeVisible();
  await expect(page.locator("#used img")).toHaveCount(0); await expect(page.locator("#used")).not.toContainText("2.2"); await expect(page.locator("#used")).not.toContainText("invite"); await fits(page);
  await page.reload(); await page.getByRole("button", { name: "Usage", exact: true }).click(); await expect(page.locator(".lead")).toBeVisible(); // the code is remembered
  expect(errors).toEqual([]);
});

test("a link opens on the steps to connect Supabase, and the page never runs with an older script", async ({ page }) => {
  await server(page, () => ({ status: 401, json: {} }));
  await page.goto("/Uprooters-studio/?v=2#analytics");
  await expect(page.getByRole("heading", { name: "Connect Supabase" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open Supabase" })).toBeVisible();
  const v = await page.evaluate(() => [...document.querySelectorAll("script[src], link[rel=stylesheet]")].map((x) => x.getAttribute("src") ?? x.getAttribute("href")!).filter((x) => !x.startsWith("https:"))); // ours, not Google’s
  expect(v).toHaveLength(4); expect(new Set(v.map((x) => x.split("?v=")[1])).size).toBe(1); expect(v[0]).toContain("?v=");
});

test("the website's numbers: nothing yet, a first look, and a server that is down", async ({ page }) => {
  let a: { status?: number; json: unknown } = { json: { ...full(30), since: null, totals: [] } };
  await server(page, () => a);
  await page.addInitScript((c) => localStorage.setItem("studio-code", c), CODE);
  await page.goto("/Uprooters-studio/"); await page.getByRole("button", { name: "Analytics" }).click();
  await expect(page.locator("#site")).toContainText("Nothing counted yet");
  a = { status: 503, json: {} }; await page.reload(); await page.getByRole("button", { name: "Usage", exact: true }).click(); await expect(page.locator("#used")).toContainText("Our server didn’t answer");
  a = { json: { ...full(30), days: days(30, (i) => [i > 27 ? 2 : 0, 0]) } }; await page.locator("#used").getByRole("button", { name: "Try again" }).click(); await expect(page.locator("#used")).toContainText("Only 4 visits so far");
});
