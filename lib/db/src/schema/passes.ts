import { pgTable, serial, integer, text, timestamp, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { usersTable } from "./users";

/**
 * A considered pass: a real bet the bettor thought about before the event
 * started and chose not to place. It is a decision receipt with the same
 * status as a play, and deliberately has NO stake, payout, profit, result,
 * or would-have-won field — a pass can never become a profit brag or a
 * near-miss chase prompt, because the outcome is never recorded.
 */
export const consideredPassesTable = pgTable("considered_passes", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => usersTable.id),
  sport: text("sport").notNull(),
  event: text("event").notNull(),
  betType: text("bet_type").notNull(), // moneyline, spread, total, prop, futures
  pickConsidered: text("pick_considered").notNull(),
  oddsConsidered: integer("odds_considered").notNull(), // American odds seen pre-event
  // When the event starts. Creation requires this to be in the future
  // (server clock), so a pass is always locked before anyone knows.
  eventStartsAt: timestamp("event_starts_at", { withTimezone: true }).notNull(),
  passReason: text("pass_reason").notNull(), // see PASS_REASONS in api-server lib/passes
  // The if-then rule the bettor set for themselves, e.g.
  // "If the price is worse than -120, I pass." Private unless shared,
  // same visibility as rationale.
  ifThenRule: text("if_then_rule").notNull(),
  rationale: text("rationale"),
  rationaleShared: boolean("rationale_shared").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertConsideredPassSchema = createInsertSchema(consideredPassesTable).omit({
  id: true,
  createdAt: true,
});
export type InsertConsideredPass = z.infer<typeof insertConsideredPassSchema>;
export type ConsideredPass = typeof consideredPassesTable.$inferSelect;
