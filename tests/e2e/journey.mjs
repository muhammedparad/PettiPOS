// End-to-end journey (mandate §28): drives the real app in Chrome.
// Run against a dev server whose VITE_SUPABASE_* point at either a Supabase TEST project
// (with "Confirm email" off) or the local shim in this folder. See TESTING.md.
//   BASE=http://127.0.0.1:3000 CHROME_PATH=/path/to/chrome node tests/e2e/journey.mjs
import puppeteer from "puppeteer-core";
import fs from "node:fs";

const BASE = process.env.BASE ?? "http://127.0.0.1:3000";
const SHOTS = process.env.SHOTS ?? "/tmp/shots";
fs.mkdirSync(SHOTS, { recursive: true });
const MAIL = process.env.MAIL_FILE ?? ""; // emails written by the local backend; recovery step needs it
const stamp = Date.now();
const emailA = `owner${stamp}@shop.test`;
const emailB = `other${stamp}@shop.test`;
const results = [];
let page;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function step(name, fn) {
  const t = Date.now();
  try {
    await fn();
    results.push(["PASS", name, Date.now() - t]);
    console.log(`PASS  ${name}`);
  } catch (e) {
    results.push(["FAIL", name, Date.now() - t, e.message]);
    console.log(`FAIL  ${name}: ${e.message}`);
    if (page)
      await page
        .screenshot({ path: `${SHOTS}/FAIL-${name.replace(/\W+/g, "_")}.png` })
        .catch(() => {});
    if (process.env.STOP_ON_FAIL) throw e;
  }
}
const text = (s, tag = "*") => `${tag}::-p-text(${s})`;
const click = async (sel, p = page) => p.locator(sel).setTimeout(10_000).click();
const fill = async (sel, v, p = page) => p.locator(sel).setTimeout(10_000).fill(v);
const waitText = async (s, p = page, timeout = 10_000) =>
  p.waitForFunction((t) => document.body.innerText.includes(t), { timeout }, s);
const noText = async (s, p = page) => {
  const has = await p.evaluate((t) => document.body.innerText.includes(t), s);
  if (has) throw new Error(`unexpected text: ${s}`);
};
const shot = (name, p = page) => p.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false });
const url = () => new URL(page.url()).pathname;
const sheetClosed = (p = page) =>
  p.waitForSelector("div[role=dialog]", { hidden: true, timeout: 10_000 });
const waitPath = (p, pg = page) =>
  pg.waitForFunction((x) => location.pathname === x, { timeout: 15_000 }, p);
const lastMail = (to) =>
  fs
    .readFileSync(MAIL, "utf8")
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l))
    .filter((m) => m.to === to)
    .pop();

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const ctxA = await browser.createBrowserContext();
page = await ctxA.newPage();
await page.setViewport({ width: 1366, height: 900 });
const consoleErrors = [];
page.on("pageerror", (e) => consoleErrors.push(String(e)));
page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text()));

await step("1-3 register and verify authentication", async () => {
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  await click(text("Get started", "a"));
  await waitPath("/signup");
  await shot("signup");
  await fill('input[autocomplete="name"]', "Muhammed");
  await fill('input[type="email"]', emailA);
  await fill('input[type="password"]', "secret123");
  await click(text("Create account", "button"));
  await waitPath("/setup");
  const cookies = await page.cookies();
  const auth = cookies.filter((c) => c.name.startsWith("sb-"));
  if (!auth.length) throw new Error("no session cookie");
  if (!auth.every((c) => c.httpOnly)) throw new Error("session cookie is not httpOnly");
  const ls = await page.evaluate(() => JSON.stringify(localStorage));
  if (/access_token|refresh_token/.test(ls)) throw new Error("tokens found in localStorage");
});

await step("4 create a shop (onboarding)", async () => {
  await shot("setup-1");
  await fill('input[placeholder="e.g. Trend Wear"]', "Trend Wear");
  await click(text("Continue", "button"));
  await waitText("A few preferences");
  await click(text("Track stock", "button"));
  await click(text("Use barcode scanner", "button"));
  await shot("setup-2");
  await click(text("Continue", "button"));
  await waitText("Add your first product");
  await fill('input[placeholder="e.g. Cotton T-Shirt"]', "Classic Tee");
  await fill('input[inputmode="decimal"]', "499");
  await click(text("Add and finish", "button"));
  await waitText("Trend Wear is ready");
  await shot("setup-done");
  await click(text("Start selling", "button"));
  await waitPath("/sell");
  await waitText("Classic Tee");
});

await step("5 add a category and products (with stock, barcode, variants)", async () => {
  await page.goto(BASE + "/products", { waitUntil: "networkidle0" });
  await waitText("1 products");
  await click(text("Category", "button"));
  await fill('input[placeholder="Category name"]', "Shirts");
  await click(text("Add", "button[type=submit]"));
  await waitText("Category added");
  await click(text("Add product", "button"));
  await fill('input[placeholder="e.g. Cotton T-Shirt"]', "Linen Shirt");
  await fill('div[role=dialog] input[inputmode="decimal"]', "1299");
  await click("div[role=dialog] " + text("Shirts", "button"));
  await click(text("More options", "button"));
  await fill('input[placeholder="Scan or type"]', "8901");
  await fill('input[placeholder="Not tracked"]', "5");
  await fill('input[placeholder="pcs"]', "pcs");
  await shot("product-form");
  await click("div[role=dialog] button[type=submit]");
  await waitText("Product added");
  await sheetClosed();
  await waitText("5 in stock");
  // product with variants
  await click(text("Add product", "button"));
  await fill('input[placeholder="e.g. Cotton T-Shirt"]', "Kurta");
  await fill('div[role=dialog] input[inputmode="decimal"]', "899");
  await click(text("More options", "button"));
  await fill('input[placeholder="Not tracked"]', "0");
  await click(text("Option", "button"));
  await fill('input[aria-label="Option name"]', "M");
  await fill('input[aria-label="Option stock"]', "2");
  await click(text("Option", "button"));
  const names = await page.$$('input[aria-label="Option name"]');
  await names[1].type("L");
  const prices = await page.$$('input[aria-label="Option price"]');
  await prices[1].type("949");
  const stocks = await page.$$('input[aria-label="Option stock"]');
  await stocks[1].type("1");
  await shot("product-variants");
  await click("div[role=dialog] button[type=submit]");
  await waitText("Product added");
  await sheetClosed();
  await click(text("All", "button"));
  await waitText("2 options");
  await shot("products");
  // validation: duplicate barcode
  await click(text("Add product", "button"));
  await fill('input[placeholder="e.g. Cotton T-Shirt"]', "Dup");
  await fill('div[role=dialog] input[inputmode="decimal"]', "10");
  await click(text("More options", "button"));
  await fill('input[placeholder="Scan or type"]', "8901");
  await click("div[role=dialog] button[type=submit]");
  await waitText("Another product already uses this barcode");
  await page.keyboard.press("Escape");
});

await step("rename and delete a category (products are kept)", async () => {
  await page.goto(BASE + "/products", { waitUntil: "networkidle0" });
  await click(text("Category", "button"));
  await fill('input[placeholder="Category name"]', "Temp");
  await click(text("Add", "button[type=submit]"));
  await waitText("Category added");
  await click(text("Edit", "button"));
  await fill('input[placeholder="Category name"]', "Seasonal");
  await click(text("Save", "button[type=submit]"));
  await waitText("Category renamed");
  await waitText("Seasonal");
  await click(text("Edit", "button"));
  await click('button[aria-label="Delete category"]');
  await click(text("Delete", "button.bg-destructive, button[class*=destructive]"));
  await waitText("Category deleted. Its products are kept.");
  await noText("Seasonal");
  await waitText("Linen Shirt");
});

await step("6-12 sell: search, add, adjust quantity, checkout cash, complete", async () => {
  await page.goto(BASE + "/sell", { waitUntil: "networkidle0" });
  await waitText("Linen Shirt");
  await shot("sell");
  await fill('input[placeholder="Search products"]', "linen");
  await sleep(300);
  await noText("Classic Tee");
  await click(text("Linen Shirt", "button"));
  await waitText("Cart · 1");
  await click('button[aria-label="Increase Linen Shirt"]');
  await waitText("Cart · 2");
  await waitText("₹2,598");
  await shot("cart");
  await click(text("Checkout", "button"));
  await waitText("Total to collect");
  await shot("checkout");
  await click(text("Complete sale", "button"));
  await waitText("Sale #1001 completed", page, 15_000);
  await shot("success");
});

let receiptUrl;
await step("13-16 receipt: WhatsApp link, QR, PDF, public page", async () => {
  // capture the wa.me URL the app opens (no internet in this sandbox)
  await page.evaluate(() => {
    window.__opened = [];
    window.open = () => ({
      location: {
        set href(v) {
          window.__opened.push(v);
        },
      },
    });
  });
  await click(text("WhatsApp", "button"));
  await page.waitForFunction(() => window.__opened.length > 0, { timeout: 10_000 });
  const wa = await page.evaluate(() => window.__opened[0]);
  if (!wa.startsWith("https://wa.me/") && !wa.startsWith("https://api.whatsapp.com/"))
    throw new Error(`not a WhatsApp link: ${wa}`);
  const msg = decodeURIComponent(new URL(wa).searchParams.get("text") ?? new URL(wa).search);
  const m = /View receipt: (\S+)/.exec(msg);
  if (!m) throw new Error("no receipt link in message");
  receiptUrl = m[1];
  if (!/\/r\/[A-Za-z0-9_-]{32}$/.test(receiptUrl)) throw new Error(`bad receipt url ${receiptUrl}`);
  await click(text("QR", "button"));
  await page.waitForSelector('img[alt="Receipt QR code"][src^="data:image/svg+xml"]', {
    timeout: 10_000,
  });
  await page.evaluate(() => {
    window.__blobs = [];
    const orig = URL.createObjectURL;
    URL.createObjectURL = (b) => {
      window.__blobs.push(b);
      return orig(b);
    };
  });
  await click(text("PDF", "button"));
  await waitText("Receipt PDF downloaded");
  const head = await page.evaluate(async () => {
    const b = window.__blobs.find((x) => x.type === "application/pdf");
    if (!b) return null;
    const t = new TextDecoder("latin1").decode(new Uint8Array(await b.arrayBuffer()));
    return { start: t.slice(0, 8), hasTotal: t.includes("(Rs. 2,598) Tj"), size: b.size };
  });
  if (!head || head.start !== "%PDF-1.4")
    throw new Error(`no valid PDF generated: ${JSON.stringify(head)}`);
  if (!head.hasTotal) throw new Error("PDF does not contain the sale total");
  await shot("receipt-qr");
  // public receipt in a fresh anonymous context
  const anon = await browser.createBrowserContext();
  const p2 = await anon.newPage();
  await p2.setViewport({ width: 390, height: 844 });
  await p2.goto(receiptUrl.replace("http://localhost:3000", BASE), { waitUntil: "networkidle0" });
  await waitText("Trend Wear", p2);
  await waitText("₹2,598", p2);
  await waitText("Receipt #1001", p2);
  await shot("public-receipt", p2);
  await p2.goto(BASE + "/r/" + "A".repeat(32), { waitUntil: "networkidle0" });
  await waitText("Receipt not available", p2);
  await anon.close();
});

await step("17-18 sales history shows the sale with details", async () => {
  await click(text("New sale", "button"));
  await page.goto(BASE + "/sales", { waitUntil: "networkidle0" });
  await waitText("#1001");
  await shot("sales");
  await click(text("#1001", "button"));
  await waitText("Sale #1001");
  await waitText("Refund sale");
  await shot("sale-detail");
  await page.keyboard.press("Escape");
});

await step("19 add a customer", async () => {
  await page.goto(BASE + "/customers", { waitUntil: "networkidle0" });
  await click(text("Add customer", "button"));
  await fill('input[placeholder="Customer name"]', "Rahul Nair");
  await fill('input[placeholder="98470 12345"]', "99610 55432");
  await click("div[role=dialog] button[type=submit]");
  await waitText("Customer added");
  await waitText("Rahul Nair");
  await shot("customers");
});

await step("20 credit sale with customer", async () => {
  await page.goto(BASE + "/sell", { waitUntil: "networkidle0" });
  await click(text("Classic Tee", "button"));
  await waitText("Cart · 1");
  await click(text("Customer", "button"));
  await fill('input[placeholder="Search name or phone"]', "rah");
  await click(text("Rahul Nair", "button"));
  await click(text("Checkout", "button"));
  await click(text("Credit", "button"));
  await waitText("will be added to Rahul Nair's balance");
  await click(text("Complete sale", "button"));
  await waitText("Sale #1002 completed", page, 15_000);
  await waitText("Balance due");
  await click(text("New sale", "button"));
});

await step("21-22 record a payment against the balance and verify", async () => {
  await page.goto(BASE + "/customers", { waitUntil: "networkidle0" });
  await waitText("₹499 due");
  await click(text("Rahul Nair", "button"));
  await waitText("Outstanding");
  await click(text("Record payment", "button"));
  await fill('input[aria-label="Amount received"]', "200");
  await click(text("UPI", "button"));
  await click(text("Record ₹200", "button"));
  await waitText("₹200 recorded for Rahul Nair");
  await waitText("₹299");
  await waitText("Payment history");
  await shot("customer-detail");
  await page.keyboard.press("Escape");
  await waitText("₹299 due");
});

await step("edit a customer", async () => {
  await page.goto(BASE + "/customers", { waitUntil: "networkidle0" });
  await click(text("Rahul Nair", "button"));
  await waitText("Purchase history");
  await click(text("Edit", "button"));
  await waitText("Edit customer");
  await fill('input[placeholder="e.g. Prefers UPI"]', "Pays on Fridays");
  await click("div[role=dialog] button[type=submit]");
  await waitText("Customer updated");
  await waitText("Pays on Fridays");
  await page.keyboard.press("Escape");
});

await step("23-24 adjust stock and verify stock movements", async () => {
  await page.goto(BASE + "/products", { waitUntil: "networkidle0" });
  await waitText("3 in stock"); // 5 - 2 sold
  await click(text("Linen Shirt", "button"));
  await waitText("Units sold");
  if (!(await page.$('input[placeholder="Not tracked"]')))
    await click(text("More options", "button"));
  await waitText("Stock history");
  await waitText("Sale #1001");
  await waitText("Opening stock");
  await fill('input[placeholder="Not tracked"]', "10");
  await click("div[role=dialog] button[type=submit]");
  await waitText("Product updated");
  await sheetClosed();
  await waitText("10 in stock");
  await click(text("Linen Shirt", "button"));
  await waitText("Adjusted");
  await shot("stock-history");
  await page.keyboard.press("Escape");
});

await step("refund a sale (history kept, stock restored)", async () => {
  await page.goto(BASE + "/sales", { waitUntil: "networkidle0" });
  await click(text("#1001", "button"));
  await click(text("Refund sale", "button"));
  await click(text("Customer returned items", "button"));
  await click(text("Confirm refund", "button"));
  await waitText("Sale #1001 refunded");
  await waitText("Refunded · Customer returned items");
  await page.keyboard.press("Escape");
  await page.goto(BASE + "/products", { waitUntil: "networkidle0" });
  await waitText("12 in stock");
});

await step("daily summary from payment records", async () => {
  await page.goto(BASE + "/more", { waitUntil: "networkidle0" });
  await click(text("Daily summary", "button"));
  await waitText("1 sales"); // 1001 refunded → excluded; 1002 counted
  await waitText("Refunds (1)");
  await waitText("Total outstanding credit");
  await shot("summary");
});

await step("settings persist (shop phone, receipt message)", async () => {
  await page.goto(BASE + "/more", { waitUntil: "networkidle0" });
  await click(text("Shop & settings", "button"));
  await fill('input[placeholder="98470 12345"]', "98470 12345");
  await fill('input[placeholder="Thank you for shopping with us"]', "Visit again!");
  await click(text("Save", "button[type=submit]"));
  await waitText("Shop updated");
  await page.reload({ waitUntil: "networkidle0" });
  await click(text("Shop & settings", "button"));
  const v = await page.$eval('input[placeholder="Thank you for shopping with us"]', (e) => e.value);
  if (v !== "Visit again!") throw new Error("receipt message not persisted");
  await shot("settings");
});

await step("scanner: keyboard-wedge barcode adds product", async () => {
  await page.goto(BASE + "/sell", { waitUntil: "networkidle0" });
  await waitText("Linen Shirt");
  await page.click("main h1, main", { offset: { x: 5, y: 5 } }).catch(() => {});
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.keyboard.type("8901", { delay: 5 });
  await page.keyboard.press("Enter");
  await waitText("Cart · 1");
  await click(text("Clear", "button"));
  await click(text("Clear all", "button"));
});

await step("offline sale is queued and synced without duplicates", async () => {
  await page.goto(BASE + "/sell", { waitUntil: "networkidle0" });
  await click(text("Classic Tee", "button"));
  await waitText("Cart · 1");
  await page.setOfflineMode(true);
  await page.evaluate(() => window.dispatchEvent(new Event("offline")));
  await click(text("Checkout", "button"));
  await click(text("Complete sale", "button"));
  await waitText("Sale saved offline");
  await shot("offline-success");
  await click(text("New sale", "button"));
  await page.setOfflineMode(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await waitText("Offline sale synced as #1003", page, 20_000);
  await page.goto(BASE + "/sales", { waitUntil: "networkidle0" });
  await waitText("#1003");
  await noText("#1004");
});

await step("25 unauthorized access: another shop sees none of this data", async () => {
  const ctxB = await browser.createBrowserContext();
  const pb = await ctxB.newPage();
  await pb.setViewport({ width: 1366, height: 900 });
  await pb.goto(BASE + "/signup", { waitUntil: "networkidle0" });
  await fill('input[autocomplete="name"]', "Other", pb);
  await fill('input[type="email"]', emailB, pb);
  await fill('input[type="password"]', "secret123", pb);
  await click(text("Create account", "button"), pb);
  await waitPath("/setup", pb);
  await fill('input[placeholder="e.g. Trend Wear"]', "Other Shop", pb);
  await click(text("Continue", "button"), pb);
  await click(text("Continue", "button"), pb);
  await click(text("Skip for now", "button"), pb);
  await click(text("Start selling", "button"), pb);
  await pb.goto(BASE + "/products", { waitUntil: "networkidle0" });
  await waitText("0 products", pb);
  await pb.goto(BASE + "/sales", { waitUntil: "networkidle0" });
  await waitText("0 sales", pb);
  await pb.goto(BASE + "/customers", { waitUntil: "networkidle0" });
  await waitText("0 customers", pb);
  // unauthenticated browser is bounced from protected pages
  const ctxC = await browser.createBrowserContext();
  const pc = await ctxC.newPage();
  await pc.goto(BASE + "/sales", { waitUntil: "networkidle0" });
  await waitPath("/", pc);
  await ctxB.close();
  await ctxC.close();
});

await step("sign out, sign back in (session restore)", async () => {
  await page.goto(BASE + "/more", { waitUntil: "networkidle0" });
  await click(text("Log out", "button"));
  await click(text("Log out", "button.bg-destructive, button[class*=destructive]"));
  await waitPath("/");
  const cookies = (await page.cookies()).filter((c) => c.name.startsWith("sb-") && c.value);
  if (cookies.length) throw new Error("session cookie still present after logout");
  await page.goto(BASE + "/sell", { waitUntil: "networkidle0" });
  await waitPath("/");
  await page.goto(BASE + "/signin", { waitUntil: "networkidle0" });
  await fill('input[type="email"]', emailA);
  await fill('input[type="password"]', "wrongpass");
  await click(text("Sign in", "button[type=submit]"));
  await waitText("Email or password is incorrect");
  await fill('input[type="password"]', "secret123");
  await click(text("Sign in", "button[type=submit]"));
  await waitPath("/sell");
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  await waitPath("/sell");
});

if (MAIL)
  await step("password recovery end to end (PKCE link)", async () => {
    await page.goto(BASE + "/more", { waitUntil: "networkidle0" });
    await click(text("Log out", "button"));
    await click(text("Log out", "button[class*=destructive]"));
    await waitPath("/");
    await page.goto(BASE + "/signin", { waitUntil: "networkidle0" });
    await click(text("Forgot password?", "button"));
    await fill('input[type="email"]', emailA);
    await click(text("Send reset link", "button"));
    await waitText("Check your email");
    await sleep(300);
    const m = lastMail(emailA);
    if (!m || m.subject !== "recovery") throw new Error("no recovery email");
    await page.goto(m.link.replace("http://localhost:3000", BASE), { waitUntil: "networkidle0" });
    await waitPath("/reset-password");
    await fill('input[autocomplete="new-password"]', "newsecret1");
    const both = await page.$$('input[autocomplete="new-password"]');
    await both[1].type("newsecret1");
    await click(text("Save password", "button"));
    await waitText("Password updated");
    await waitPath("/sell");
  });

console.log(
  "\nconsole errors:",
  consoleErrors.filter((e) => !/favicon|DevTools|Download the React/i.test(e)).slice(0, 10),
);
fs.writeFileSync("/tmp/e2e-results.json", JSON.stringify(results, null, 2));
const failed = results.filter((r) => r[0] === "FAIL").length;
console.log(`\n${results.length - failed}/${results.length} steps passed`);
await browser.close();
process.exit(failed ? 1 : 0);
