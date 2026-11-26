// E2E: sign-up with "Confirm email" ON, blocked sign-in + resend, confirmation link (PKCE),
// onboarding, cart persistence across reload, nothing sensitive in localStorage.
// Needs the shim with AUTOCONFIRM=false (it writes emails to MAIL_FILE):
//   AUTOCONFIRM=false PORT=54322 MAIL_FILE=/tmp/mail2.log node tests/e2e/supabase-shim.mjs
//   BASE=http://127.0.0.1:3002 MAIL_FILE=/tmp/mail2.log node tests/e2e/confirm-email.mjs
import puppeteer from "puppeteer-core";
import fs from "node:fs";
const BASE = process.env.BASE ?? "http://127.0.0.1:3002";
const MAIL = process.env.MAIL_FILE ?? "/tmp/mail2.log";
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome",
  headless: true,
  args: ["--no-sandbox"],
});
const page = await (await browser.createBrowserContext()).newPage();
page.setDefaultTimeout(12000);
await page.setViewport({ width: 1366, height: 900 });
const t = (s, tag = "*") => `${tag}::-p-text(${s})`;
const waitText = (s) => page.waitForFunction((x) => document.body.innerText.includes(x), {}, s);
const email = `confirm${Date.now()}@shop.test`;
const ok = (m) => console.log("PASS", m);
await page.goto(BASE + "/signup", { waitUntil: "networkidle0" });
await page.locator('input[autocomplete="name"]').fill("C");
await page.locator('input[type="email"]').fill(email);
await page.locator('input[type="password"]').fill("secret123");
await page.locator(t("Create account", "button")).click();
await waitText("Confirm your email");
ok("sign-up shows Confirm your email");
await page.goto(BASE + "/signin", { waitUntil: "networkidle0" });
await page.locator('input[type="email"]').fill(email);
await page.locator('input[type="password"]').fill("secret123");
await page.locator(t("Sign in", "button[type=submit]")).click();
await waitText("Confirm your email address first");
await waitText("Resend confirmation email");
ok("unconfirmed sign-in blocked with resend option");
const mail = fs
  .readFileSync(MAIL, "utf8")
  .trim()
  .split("\n")
  .map((l) => JSON.parse(l))
  .filter((m) => m.to === email)
  .pop();
await page.goto(mail.link, { waitUntil: "networkidle0" });
await page.waitForFunction(() => location.pathname === "/setup");
ok("confirmation link → signed in → /setup");
await page.locator('input[placeholder="e.g. Trend Wear"]').fill("Confirm Shop");
await page.locator(t("Continue", "button")).click();
await page.locator(t("Continue", "button")).click();
await page.locator('input[placeholder="e.g. Cotton T-Shirt"]').fill("Pen");
await page.locator('input[inputmode="decimal"]').fill("10");
await page.locator(t("Add and finish", "button")).click();
await page.locator(t("Start selling", "button")).click();
await page.locator(t("Pen", "button")).click();
await waitText("Cart · 1");
await page.reload({ waitUntil: "networkidle0" });
await waitText("Cart · 1");
ok("cart survives a full page reload");
const ls = await page.evaluate(() =>
  Object.entries(localStorage)
    .map(([k, v]) => `${k}=${v}`)
    .join("\n"),
);
if (/access_token|refresh_token|@shop\.test/.test(ls))
  throw new Error("sensitive data in localStorage");
ok("localStorage holds no tokens or personal data");
await browser.close();
