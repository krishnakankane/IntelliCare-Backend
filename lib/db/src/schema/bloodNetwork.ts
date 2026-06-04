import { pgTable, text, serial, integer, timestamp, date, boolean, pgEnum } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const bloodUrgencyEnum = pgEnum("blood_urgency", ["critical", "urgent", "moderate", "low"]);
export const bloodRequestStatusEnum = pgEnum("blood_request_status", ["open", "fulfilled", "cancelled"]);

export const bloodRequestsTable = pgTable("blood_requests", {
  id: serial("id").primaryKey(),
  requesterId: integer("requester_id").notNull(),
  patientName: text("patient_name").notNull(),
  bloodGroup: text("blood_group").notNull(),
  unitsRequired: integer("units_required").notNull().default(1),
  urgency: bloodUrgencyEnum("urgency").notNull().default("moderate"),
  hospitalName: text("hospital_name").notNull(),
  hospitalCity: text("hospital_city").notNull(),
  contactPhone: text("contact_phone").notNull(),
  status: bloodRequestStatusEnum("status").notNull().default("open"),
  notes: text("notes"),
  requiredBy: date("required_by", { mode: "string" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const bloodDonorsTable = pgTable("blood_donors", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().unique(),
  bloodGroup: text("blood_group").notNull(),
  city: text("city").notNull(),
  state: text("state").notNull(),
  lastDonated: date("last_donated", { mode: "string" }),
  available: boolean("available").notNull().default(true),
  totalDonations: integer("total_donations").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const insertBloodRequestSchema = createInsertSchema(bloodRequestsTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertBloodRequest = z.infer<typeof insertBloodRequestSchema>;
export type BloodRequest = typeof bloodRequestsTable.$inferSelect;

export const insertBloodDonorSchema = createInsertSchema(bloodDonorsTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertBloodDonor = z.infer<typeof insertBloodDonorSchema>;
export type BloodDonor = typeof bloodDonorsTable.$inferSelect;
