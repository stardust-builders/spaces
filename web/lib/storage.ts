import "server-only";
import { db } from "./db";
import { hit } from "../../src/ratelimit";

/** Each storage check opens an outbound connection: cap them per account (tests, health checks, connects). */
export async function storageBudget(accountId: string) {
  return (await hit(db(), `storage:${accountId}`, 60)) <= 30;
}
