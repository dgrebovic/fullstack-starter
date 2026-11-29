import { relations } from "drizzle-orm";
import { boolean, index, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import { user } from "../../server/db/auth-schema";

/**
 * [module:billing] Stripe je izvor istine za plaćanja; ove tabele su lokalna kopija
 * koju menjaju isključivo webhook-ovi (nikad klijent).
 * Pretplatnik je korisnik. Za naplatu po organizaciji vidi docs/MODULES.md.
 */
export const billingCustomer = pgTable("billing_customer", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  stripeCustomerId: text("stripe_customer_id").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const subscription = pgTable(
  "subscription",
  {
    /** Stripe subscription id (sub_...). */
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    stripeCustomerId: text("stripe_customer_id").notNull(),
    status: text("status").notNull(),
    priceId: text("price_id"),
    currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }),
    cancelAtPeriodEnd: boolean("cancel_at_period_end").default(false).notNull(),
    /** Vreme Stripe događaja koji je poslednji upisan; stariji događaji se ignorišu. */
    stripeUpdatedAt: timestamp("stripe_updated_at", {
      withTimezone: true,
    }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [index("subscription_user_id_idx").on(t.userId)],
);

/** Obrađeni webhook događaji. Stripe ponavlja isporuku; ovo sprečava dvostruku obradu. */
export const stripeEvent = pgTable("stripe_event", {
  id: text("id").primaryKey(),
  type: text("type").notNull(),
  processedAt: timestamp("processed_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const subscriptionRelations = relations(subscription, ({ one }) => ({
  user: one(user, { fields: [subscription.userId], references: [user.id] }),
}));
