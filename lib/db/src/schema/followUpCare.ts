import { pgTable, text, serial, integer, timestamp, date, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const followUpCareTable = pgTable("follow_up_care", {
  id: serial("id").primaryKey(),
  doctorId: integer("doctor_id").notNull(),
  patientId: integer("patient_id").notNull(),
  appointmentId: integer("appointment_id"),
  followUpDate: date("follow_up_date", { mode: "string" }).notNull(),
  reason: text("reason").notNull(),
  instructions: text("instructions"),
  medicationChanges: text("medication_changes"),
  testsRequired: text("tests_required").array(),
  completed: boolean("completed").notNull().default(false),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  patientNotes: text("patient_notes"),
  doctorNotes: text("doctor_notes"),
  reminderSent: boolean("reminder_sent").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const insertFollowUpCareSchema = createInsertSchema(followUpCareTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertFollowUpCare = z.infer<typeof insertFollowUpCareSchema>;
export type FollowUpCare = typeof followUpCareTable.$inferSelect;
