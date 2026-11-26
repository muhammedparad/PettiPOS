import type { Category, Paged, Product } from "@/lib/domain/types";
import type { KV } from "./kv";

// Last known product catalogue per shop, so the Sell screen keeps working if the
// connection drops. Server data stays authoritative: checkout re-validates everything.
type Snapshot<T> = { savedAt: string; data: T };

export const saveProducts = (kv: KV, shopId: string, data: Paged<Product>) =>
  kv.set(`catalog:products:${shopId}`, {
    savedAt: new Date().toISOString(),
    data,
  } satisfies Snapshot<Paged<Product>>);
export const loadProducts = async (kv: KV, shopId: string) =>
  (await kv.get<Snapshot<Paged<Product>>>(`catalog:products:${shopId}`))?.data;

export const saveCategories = (kv: KV, shopId: string, data: Category[]) =>
  kv.set(`catalog:categories:${shopId}`, {
    savedAt: new Date().toISOString(),
    data,
  } satisfies Snapshot<Category[]>);
export const loadCategories = async (kv: KV, shopId: string) =>
  (await kv.get<Snapshot<Category[]>>(`catalog:categories:${shopId}`))?.data;

export async function clearShopCache(kv: KV, shopId: string) {
  await kv.del(`catalog:products:${shopId}`);
  await kv.del(`catalog:categories:${shopId}`);
}
