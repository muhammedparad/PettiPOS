# SELLO — API

Two layers: **server functions** (called by the browser through `src/lib/services`) and **database
RPCs** (called only by server functions, with the user's session). Server functions are TanStack
Start `POST` endpoints protected by CSRF middleware and session cookies.

## Response contract

Every server function returns:

```ts
type Result<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: ErrorCode; message: string; details?: Json } };
```

`message` is safe to show to users. Internal database errors are never returned (they become
`SERVER_ERROR` and are logged server-side). Client services convert failures into `AppError`.
Transport failures become `NETWORK`.

### Error codes

| Code | Meaning |
| --- | --- |
| `UNAUTHENTICATED` | No/expired session — client returns to sign-in |
| `FORBIDDEN` | Not a member / not the owner |
| `NO_SHOP` | Signed in but no shop yet |
| `NOT_FOUND` | Missing, or belongs to another shop |
| `VALIDATION` | Invalid input; `details.field` names the field |
| `EMPTY_CART`, `PRODUCT_UNAVAILABLE`, `VARIANT_REQUIRED`, `INSUFFICIENT_STOCK`, `PRICE_CHANGED`, `INVALID_DISCOUNT`, `CUSTOMER_REQUIRED`, `CUSTOMER_NOT_FOUND` | Checkout rejections (`details` carries `available`, `expected`/`actual`, ids) |
| `OVERPAYMENT`, `NOTHING_DUE`, `SALE_CLOSED`, `ALREADY_REFUNDED` | Payment/refund rejections |
| `INVALID_STOCK`, `CATEGORY_NOT_FOUND`, `DUPLICATE_BARCODE`, `DUPLICATE_VARIANT`, `DUPLICATE_NAME`, `DUPLICATE_PHONE` | Catalogue/customer rejections |
| `IMPORT_INVALID` | CSV rejected; `details.errors = [{ row, message }]` |
| `AUTH_INVALID_CREDENTIALS`, `AUTH_EMAIL_NOT_CONFIRMED`, `AUTH_USER_EXISTS`, `AUTH_WEAK_PASSWORD`, `AUTH_LINK_INVALID` | Auth |
| `RATE_LIMITED`, `CONFIG_MISSING`, `NETWORK`, `SERVER_ERROR` | Infrastructure |
| `FREE_LOCAL_ONLY`, `PLAN_LIMIT_PRODUCTS`, `PLAN_LIMIT_SALES`, `PLAN_REQUIRED_PRO`, `PLAN_REQUIRED_BUSINESS`, `SUBSCRIPTION_BLOCKED`, `SUBSCRIPTION_EXPIRED` | Plan entitlements & storage isolation |

## Server functions

All require a session except where marked **public**. "Shop" is always resolved server-side.

### Auth — `src/lib/api/auth.functions.ts`
| Function | Input | Output |
| --- | --- | --- |
| `getSessionFn` (public) | — | `{ user, membership }` (both null when signed out) |
| `signUpFn` (public) | `{ name, email, password }` | `{ needsConfirmation, session }` |
| `signInFn` (public) | `{ email, password }` | `{ user, membership }` |
| `signOutFn` | — | `true` |
| `requestPasswordResetFn` (public) | `{ email }` | `true` (never reveals account existence) |
| `resendConfirmationFn` (public) | `{ email }` | `true` |
| `completeAuthLinkFn` (public) | `{ code? , tokenHash?, type?, next? }` | `{ next, session }` |
| `updatePasswordFn` | `{ password }` | session |
| `updateAccountFn` | `{ name, email }` | `{ emailChangePending, session }` |

### Shop — `src/lib/api/shop.functions.ts`
| Function | Input | Output |
| --- | --- | --- |
| `createShopFn` | `{ name, shopType?, currency, language, timezone?, trackStock, useBarcode, phone? }` | `{ role, shop }` (idempotent; enforces `is_account_approved()`) |
| `updateShopFn` (owner) | partial `{ name, phone, currency, language, timezone, trackStock, useBarcode, defaultPayment, receiptSettings{footer,showPhone} }` | `Shop` |
| `dailySummaryFn` | `{ date?: "YYYY-MM-DD" }` | `DailySummary` |

### Catalogue — `src/lib/api/catalog.functions.ts`
| Function | Input | Output |
| --- | --- | --- |
| `listProductsFn` | `{ search?, categoryId?, includeInactive?, limit≤2000, offset }` | `{ total, items: Product[] }` |
| `findByBarcodeFn` | `{ barcode }` | `{ product, variantId? } \| null` |
| `saveProductFn` | `{ product: { id?, name, price>0, costPrice?, categoryId?, barcode?, unit?, stock? }, variants?: [{ id?, name?, value, barcode?, priceOverride?, stock? }] }` | `Product` |
| `deleteProductFn` | `{ id }` | `"deleted" \| "deactivated"` |
| `adjustStockFn` | `{ productId, variantId?, mode: "set"\|"delta", quantity, reason? }` | `Product` |
| `stockMovementsFn` | `{ productId }` | `StockMovement[]` (latest 20) |
| `productStatsFn` | `{ productId }` | `{ unitsSold, revenue }` |
| `listCategoriesFn` | — | `Category[]` |
| `createCategoryFn` / `renameCategoryFn` / `deleteCategoryFn` | `{ name }` / `{ id, name }` / `{ id }` | `Category` / `Category` / `true` |
| `importProductsFn` | `{ rows: [{ row, name, price, costPrice?, category?, barcode?, stock?, unit? }] (≤5000), duplicateMode: "skip"\|"update" }` | `{ created, updated, skipped }` |
| `exportProductsFn` | — | `[{ name, price, costPrice?, category?, barcode?, stock?, unit, active }]` |

### Customers — `src/lib/api/customers.functions.ts`
| Function | Input | Output |
| --- | --- | --- |
| `listCustomersFn` | `{ search?, limit≤500, offset }` | `{ total, items: Customer[] }` (with `outstanding`, `totalSpent`) |
| `getCustomerFn` | `{ id }` | `{ customer, sales (last 100), payments (last 100) }` |
| `createCustomerFn` / `updateCustomerFn` | `{ name, phone?, notes? }` (+ `id`) | `Customer` |
| `recordCustomerPaymentFn` | `{ customerId, amount, method: cash\|upi\|card, reference? }` | `{ outstanding, allocations: [{ saleId, saleNumber, amount }] }` |

### Sales — `src/lib/api/sales.functions.ts`
| Function | Input | Output |
| --- | --- | --- |
| `checkoutFn` | `{ items: [{ productId, variantId?, quantity }], discount, paymentMethod, customerId?, note?, localTransactionId (uuid), expectedTotal?, force? }` | `Sale & { duplicate }` |
| `listSalesFn` | `{ search?, range: all\|today\|week, payment?, limit≤200, offset }` | `{ total, items: SaleSummary[] }` |
| `getSaleFn` | `{ id }` | `Sale` (lines, payments, customer) |
| `refundSaleFn` | `{ saleId, reason, restock? }` | `Sale` (status `refunded` or `voided`) |
| `recordSalePaymentFn` | `{ saleId, amount, method, reference? }` | `Sale` |
| `createReceiptLinkFn` | `{ saleId }` | `{ url, expiresAt }` |
| `getPublicReceiptFn` (public) | `{ token }` | `PublicReceipt \| null` |

Notes on checkout: the client cannot send prices or totals (unknown keys are dropped by
validation). `expectedTotal` lets the server reject a cart whose prices changed. Re-sending the same
`localTransactionId` returns the original sale with `duplicate: true`.

### Platform & SaaS — `src/lib/api/platform.functions.ts`
| Function | Input | Output |
| --- | --- | --- |
| `getPublicPlansFn` (public) | — | `Plan[]` |
| `getAccountContextFn` | — | `AccountContext \| null` |
| `registerAccountIntentFn` | `{ planSlug?, fullName? }` | `{ approvalStatus, selectedPlanId? }` |
| `activateInitialSubscriptionFn` | `{ shopId }` | `{ planSlug, status }` |
| `requestPlanTransitionFn` | `{ shopId, targetPlanSlug }` | `{ planSlug, status, trialEndsAt? }` |
| `migrateLocalDataToCloudFn` | `{ shopId, products[], customers[] }` | `{ migratedProducts, migratedCustomers }` |
| `adminListRegistrationsFn` / `adminReviewUserFn` / `adminListPlansFn` / `adminUpsertPlanFn` / `adminListSubscriptionsFn` / `adminUpdateSubscriptionFn` / `adminListAuditLogsFn` | Super Admin operations | Platform admin records |

### Business Suite — `src/lib/api/business.functions.ts`
| Function | Input | Output |
| --- | --- | --- |
| `getLoyaltySettingsFn` / `upsertLoyaltySettingsFn` | Loyalty config fields | `LoyaltySettings` |
| `listLoyaltyCustomersFn` / `getCustomerLoyaltyDetailFn` | `{ customerId }` | `LoyaltyCustomer[]` / `LoyaltyCustomerDetail` |
| `redeemCustomerPointsFn` | `{ customerId, points, note? }` | `{ balanceAfter, discountValue }` |
| `listPromotionalOffersFn` / `upsertPromotionalOfferFn` | Offer payload | `PromotionalOffer[]` / `PromotionalOffer` |
| `getBusinessAnalyticsFn` | `{ days? }` | `BusinessAnalytics` (incl. `costCoveragePct`, `categoryPerformance`) |

## Database RPCs

Listed with semantics in `DATABASE.md` → Functions. All `004`–`007` operational/admin/business functions have `EXECUTE` revoked from `PUBLIC` and `anon`, and validate inputs via shared Zod schemas (`src/lib/domain/validation.ts`). Only `get_public_receipt(text)` (`SECURITY DEFINER`) and `get_public_plans()` (`SECURITY INVOKER`) are callable by `anon`. Errors: SQLSTATE `P0001`, message = error code, hint = user message, detail = JSON.

## Public HTTP routes

| Route | Purpose |
| --- | --- |
| `/` | Public PettiPOS landing website (or persistent Launch Intro → POS when authenticated) |
| `/signup`, `/signin` | SaaS registration & authentication |
| `/pending`, `/account-status` | Registration approval & subscription status screens |
| `/install` | PWA installation guide |
| `/subscription` | Protected plan management & Free → Cloud migration screen |
| `/business` | Protected Business-plan Loyalty, Segmentation, Offers & Analytics hub |
| `/admin` | Protected Super Admin platform dashboard |
| `/r/<token>` | Public receipt (SSR, `noindex`, `no-referrer`) |
| `/auth/callback` | Email link landing (`code` or `token_hash` + `type`, `next`) |
| `/reset-password` | Choose a new password after a recovery link |
