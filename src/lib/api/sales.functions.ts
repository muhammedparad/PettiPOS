import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import type { Paged, PaymentMethod, PublicReceipt, Sale, SaleSummary } from "@/lib/domain/types";
import { checkoutSchema, parseInput, paymentSchema, refundSchema } from "@/lib/domain/validation";
import { check, requireShop, run, siteOrigin } from "@/lib/server/run.server";
import { getSupabaseAnonClient } from "@/lib/server/supabase.server";

const uuid = z.string().uuid();
const saleId = (v: unknown) => {
  const r = uuid.safeParse(v);
  if (!r.success) throw new AppError("NOT_FOUND", "This sale could not be found.");
  return r.data;
};

export type CheckoutInput = {
  items: { productId: string; variantId?: string; quantity: number }[];
  discount: number;
  paymentMethod: PaymentMethod;
  customerId?: string;
  note?: string;
  localTransactionId: string;
  expectedTotal?: number;
  force?: boolean;
  amountPaid?: number;
  amountTendered?: number;
  changeReturned?: number;
  paymentConfirmed?: boolean;
  redeemPoints?: number;
  applyShopCredit?: boolean;
  reference?: string;
};

/**
 * Checkout. The client sends only product ids, quantities, discount and payment method;
 * every price and total is computed and validated inside one database transaction.
 * The local transaction id makes retries (double taps, offline sync) idempotent.
 */
export const checkoutFn = createServerFn({ method: "POST" })
  .validator((d: CheckoutInput) => d)
  .handler(({ data }) =>
    run(async () => {
      const input = parseInput(checkoutSchema, data);
      const { supabase, shopId } = await requireShop();
      return check(
        await supabase.rpc("checkout_sale", {
          p_shop_id: shopId,
          p_items: input.items.map((i) => ({
            product_id: i.productId,
            variant_id: i.variantId ?? null,
            quantity: i.quantity,
          })),
          p_discount: input.discount,
          p_payment_method: input.paymentMethod,
          p_customer_id: input.customerId ?? null,
          p_note: input.note ?? null,
          p_local_transaction_id: input.localTransactionId,
          p_expected_total: input.expectedTotal ?? null,
          p_force: input.force ?? false,
          p_amount_paid: input.amountPaid ?? null,
          p_amount_tendered: input.amountTendered ?? null,
          p_change_returned: input.changeReturned ?? null,
          p_payment_confirmed: input.paymentConfirmed ?? true,
          p_redeem_points: input.redeemPoints ?? 0,
          p_apply_shop_credit: input.applyShopCredit ?? false,
          p_reference: input.reference ?? null,
        }),
      ) as Sale & { duplicate: boolean };
    }),
  );

export type ListSalesInput = {
  search?: string;
  range?: "all" | "today" | "week";
  payment?: PaymentMethod;
  limit?: number;
  offset?: number;
};

export const listSalesFn = createServerFn({ method: "POST" })
  .validator((d: ListSalesInput) => d)
  .handler(({ data }) =>
    run(async () => {
      const { supabase, shopId } = await requireShop();
      const range = data.range === "today" || data.range === "week" ? data.range : "all";
      const payment = ["cash", "upi", "card", "credit"].includes(String(data.payment))
        ? data.payment
        : null;
      return check(
        await supabase.rpc("list_sales", {
          p_shop_id: shopId,
          p_search: typeof data.search === "string" ? data.search.slice(0, 50) : null,
          p_range: range,
          p_payment_method: payment,
          p_limit: Math.min(Math.max(Number(data.limit) || 50, 1), 200),
          p_offset: Math.max(Number(data.offset) || 0, 0),
        }),
      ) as Paged<SaleSummary>;
    }),
  );

export const getSaleFn = createServerFn({ method: "POST" })
  .validator((d: { id: string }) => d)
  .handler(({ data }) =>
    run(async () => {
      const { supabase } = await requireShop();
      return check(await supabase.rpc("get_sale", { p_sale_id: saleId(data.id) })) as Sale;
    }),
  );

/** Refund (money returned) or void (nothing was paid). History is never deleted. */
export const refundSaleFn = createServerFn({ method: "POST" })
  .validator((d: { saleId: string; reason: string; restock?: boolean }) => d)
  .handler(({ data }) =>
    run(async () => {
      const input = parseInput(refundSchema, data);
      const { supabase } = await requireShop();
      return check(
        await supabase.rpc("refund_sale", {
          p_sale_id: input.saleId,
          p_reason: input.reason,
          p_restock: input.restock,
        }),
      ) as Sale;
    }),
  );

export const recordSalePaymentFn = createServerFn({ method: "POST" })
  .validator(
    (d: { saleId: string; amount: number; method: "cash" | "upi" | "card"; reference?: string }) =>
      d,
  )
  .handler(({ data }) =>
    run(async () => {
      const input = parseInput(paymentSchema, data);
      const { supabase } = await requireShop();
      return check(
        await supabase.rpc("record_sale_payment", {
          p_sale_id: saleId(data.saleId),
          p_amount: input.amount,
          p_method: input.method,
          p_reference: input.reference ?? null,
        }),
      ) as Sale;
    }),
  );

/** Creates an unguessable public receipt link. Only the token's hash is stored. */
export const createReceiptLinkFn = createServerFn({ method: "POST" })
  .validator((d: { saleId: string }) => d)
  .handler(({ data }) =>
    run(async () => {
      const { supabase } = await requireShop();
      const res = check(
        await supabase.rpc("create_receipt_token", {
          p_sale_id: saleId(data.saleId),
          p_ttl_days: 90,
        }),
      ) as {
        token: string;
        expiresAt: string;
      };
      return { url: `${siteOrigin()}/r/${res.token}`, expiresAt: res.expiresAt };
    }),
  );

/** Public, anonymous: minimal receipt data for a valid, unexpired, unrevoked token. */
export const getPublicReceiptFn = createServerFn({ method: "POST" })
  .validator((d: { token: string }) => d)
  .handler(({ data }) =>
    run(async () => {
      const token = typeof data.token === "string" ? data.token : "";
      if (!/^[A-Za-z0-9_-]{32}$/.test(token)) return null;
      const supabase = getSupabaseAnonClient();
      return check(
        await supabase.rpc("get_public_receipt", { p_token: token }),
      ) as PublicReceipt | null;
    }),
  );
