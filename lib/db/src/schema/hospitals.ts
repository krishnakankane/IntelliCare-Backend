import { pgTable, text, serial, timestamp, real, integer, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const hospitalsTable = pgTable("hospitals", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  address: text("address").notNull(),
  city: text("city").notNull(),
  state: text("state").notNull(),
  country: text("country").notNull().default("India"),
  lat: real("lat").notNull(),
  lng: real("lng").notNull(),
  phone: text("phone").notNull(),
  emergencyPhone: text("emergency_phone"),
  email: text("email"),
  website: text("website"),
  specialties: text("specialties").array(),
  totalBeds: integer("total_beds"),
  availableBeds: integer("available_beds"),
  hasEmergency: boolean("has_emergency").notNull().default(true),
  hasICU: boolean("has_icu").notNull().default(false),
  hasBloodBank: boolean("has_blood_bank").notNull().default(false),
  type: text("type").notNull().default("general"),
  rating: real("rating").default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const insertHospitalSchema = createInsertSchema(hospitalsTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertHospital = z.infer<typeof insertHospitalSchema>;
export type Hospital = typeof hospitalsTable.$inferSelect;
