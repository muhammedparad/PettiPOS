# PettiPOS (SELLO) — Product

**PettiPOS — Your shop. Your sales. Simplified.** Modern SaaS point of sale for small retail shops:
pick products, take payment, share receipts, manage inventory, and grow customer loyalty.

## SaaS Plans & Entitlements
1. **Starter Free (₹0)**: Single-account local-only operational POS backed by browser IndexedDB (`localPosStore`), maximum 10 products, basic billing & local sales history, zero cloud operational sync.
2. **Pro (₹499/month)**: Cloud-backed multi-feature POS with up to 2,500 products, cloud backup/sync, inventory & low-stock alerts, customer credit tracking, CSV import/export, digital receipts, and standard daily reports.
3. **Business (₹799/month)**: Everything in Pro plus configurable customer loyalty & reward points (with refund reversal & phone lookup at checkout), customer segmentation, promotional offers, and cost-honest profit, margin & inventory insights.

## Features (implemented)

- Public marketing site (`/`), registration (`/signup`), Super Admin approval (`/admin`), subscription & migration management (`/subscription`), and installable PWA (`/install`, `manifest.webmanifest`, `sw.js`).
- Single-account shop model (no multi-staff invitation UI).
- Controlled Free → Cloud idempotent migration and non-destructive plan downgrade data preservation.

## Scope

Small single-counter retail shops — clothing, footwear, general/kirana, stationery, electronics
accessories, pharmacy front counters — selling from a phone, tablet or desktop browser.

## Principles

1. **Two fields to start.** A product needs only a name and a price. Categories, barcodes, stock,
   cost, units, options and customers are all optional.
2. **The counter comes first.** Selling is one screen: tap, (adjust), checkout, done.
3. **The server is the source of truth for money.** The device never decides prices or totals.
4. **History is never rewritten.** Sales are refunded or voided, never deleted; products that were
   sold are deactivated, not deleted.
5. **Each shop's data is private to that shop.**
6. **The approved UI is frozen.** Engineering changes behaviour, not appearance.

## Features (implemented)

- Email/password accounts, email confirmation, password reset, persistent secure sessions
- Shop onboarding and settings (name, phone, currency, language preference, time zone, stock
  tracking, barcode scanning, default payment, receipt message)
- Products: create/edit/delete-or-deactivate, search, categories (create/rename/delete), optional
  barcode, cost price, unit, stock, and options/variants (e.g. size/colour) with own price/stock/barcode
- Stock: optional per shop and per product; automatic sale/refund movements; manual adjustments;
  movement history; low-stock indication; oversell prevention
- Sell: instant search (name or barcode), category filter, cart with quantities, discount (amount
  or 5%/10%), optional customer, note; camera, USB/Bluetooth and typed barcode entry
- Checkout: Cash (with change), UPI, Card, Credit (customer required); atomic, idempotent
- Payments against credit balances (per sale or per customer, oldest first), partial payments
- Receipts: on-screen, WhatsApp share with secure link, QR, PDF download, print; public receipt page
- Sales history with search, date and payment filters, pagination, detail; refund/void with reason
- Customers: list, search, add, edit, purchase history, payment history, outstanding balance
- Daily summary in shop-local time: totals, counts, cash/UPI/card from payment records, credit sales,
  credit collected, refunds, total outstanding
- CSV product import (template, column auto-mapping, preview, validation, duplicate skip/update,
  cancel, all-or-nothing) and export
- Offline resilience while the app is open (cached catalogue, queued sales, safe sync, conflicts)

## Exclusions (by design or not yet built)

- No automated payment gateway — payments are recorded and paid plan upgrades without gateway verification enter `pending` verification.
- No product images.
- No paid WhatsApp API — sharing is user-initiated via `wa.me`.
- Installable PWA manifest + service worker exist for shell assets; offline operational sales queue applies to Pro/Business cloud mode while Free runs strictly local in IndexedDB.
- The language setting is saved but the interface is English-only.
- Single-owner account model per shop (no staff invitation UI).
- No multi-shop switcher yet (schema supports many shops per user).
- No returns of individual lines (refunds are whole-sale), no tax/GST engine, no purchase orders.

## UX preservation rule

The interface delivered by Lovable is the approved design. Screens, layout, navigation, spacing,
typography, colours, components and animations must not change. New UI is added only when a
required function has no existing control, and then only from existing components and patterns.
Verified by pixel comparison against the original (`TESTING.md`).
