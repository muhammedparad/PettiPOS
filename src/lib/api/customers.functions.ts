import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import type { Customer, CustomerDetail, Paged } from "@/lib/domain/types";
import {
  customerInputSchema,
  parseInput,
  paymentSchema,
  settleObligationSchema,
} from "@/lib/domain/validation";
import { check, requireShop, run } from "@/lib/server/run.server";

const uuid = z.string().uuid();
const customerId = (v: unknown) => {
  const r = uuid.safeParse(v);
  if (!r.success) throw new AppError("NOT_FOUND", "This customer could not be found.");
  return r.data;
};

export const listCustomersFn = createServerFn({ method: "POST" })
  .validator((d: { search?: string; limit?: number; offset?: number }) => d)
  .handler(({ data }) =>
    run(async () => {
      const { supabase, shopId } = await requireShop();
      return check(
        await supabase.rpc("list_customers", {
          p_shop_id: shopId,
          p_search: typeof data.search === "string" ? data.search.slice(0, 100) : null,
          p_limit: Math.min(Math.max(Number(data.limit) || 50, 1), 500),
          p_offset: Math.max(Number(data.offset) || 0, 0),
        }),
      ) as Paged<Customer>;
    }),
  );

export const getCustomerFn = createServerFn({ method: "POST" })
  .validator((d: { id: string }) => d)
  .handler(({ data }) =>
    run(async () => {
      const { supabase } = await requireShop();
      return check(
        await supabase.rpc("get_customer", { p_customer_id: customerId(data.id) }),
      ) as CustomerDetail;
    }),
  );

export type CustomerInput = { name: string; phone?: string; customerCode?: string; notes?: string };

export const createCustomerFn = createServerFn({ method: "POST" })
  .validator((d: CustomerInput) => d)
  .handler(({ data }) =>
    run(async () => {
      const input = parseInput(customerInputSchema, data);
      const { supabase, shopId } = await requireShop();
      const row = check(
        await supabase
          .from("customers")
          .insert({
            shop_id: shopId,
            name: input.name,
            phone: input.phone ?? null,
            customer_code: input.customerCode ?? null,
            notes: input.notes ?? null,
          })
          .select("id")
          .single(),
      ) as { id: string };
      return (
        check(await supabase.rpc("get_customer", { p_customer_id: row.id })) as CustomerDetail
      ).customer;
    }),
  );

export const updateCustomerFn = createServerFn({ method: "POST" })
  .validator((d: CustomerInput & { id: string }) => d)
  .handler(({ data }) =>
    run(async () => {
      const input = parseInput(customerInputSchema, data);
      const id = customerId(data.id);
      const { supabase, shopId } = await requireShop();
      const rows = check(
        await supabase
          .from("customers")
          .update({
            name: input.name,
            phone: input.phone ?? null,
            customer_code: input.customerCode ?? null,
            notes: input.notes ?? null,
          })
          .eq("id", id)
          .eq("shop_id", shopId)
          .select("id"),
      ) as { id: string }[];
      if (!rows[0]) throw new AppError("NOT_FOUND", "This customer could not be found.");
      return (check(await supabase.rpc("get_customer", { p_customer_id: id })) as CustomerDetail)
        .customer;
    }),
  );

/** Records money received against a customer's credit, allocated oldest sale first. */
export const recordCustomerPaymentFn = createServerFn({ method: "POST" })
  .validator(
    (d: {
      customerId: string;
      amount: number;
      method: "cash" | "upi" | "card";
      reference?: string;
    }) => d,
  )
  .handler(({ data }) =>
    run(async () => {
      const input = parseInput(paymentSchema, data);
      const { supabase } = await requireShop();
      return check(
        await supabase.rpc("record_customer_payment", {
          p_customer_id: customerId(data.customerId),
          p_amount: input.amount,
          p_method: input.method,
          p_reference: input.reference ?? null,
        }),
      ) as {
        outstanding: number;
        allocations: { saleId: string; saleNumber: number; amount: number }[];
      };
    }),
  );

/** Settles money the shop owes a customer (e.g. unhanded change). */
export const settleCustomerObligationFn = createServerFn({ method: "POST" })
  .validator(
    (d: {
      customerId: string;
      amount: number;
      method: "cash" | "upi" | "card";
      note?: string | undefined;
    }) => d,
  )
  .handler(({ data }) =>
    run(async () => {
      const input = parseInput(settleObligationSchema, data);
      const { supabase } = await requireShop();
      return check(
        await supabase.rpc("settle_customer_obligation", {
          p_customer_id: input.customerId,
          p_amount: input.amount,
          p_method: input.method,
          p_note: input.note ?? null,
        }),
      ) as { changeOwed: number; settled: number };
    }),
  );
