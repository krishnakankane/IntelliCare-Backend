import { pgTable, text, serial, integer, timestamp, real, pgEnum } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const emergencyStatusEnum = pgEnum("emergency_status", ["requested", "dispatched", "en_route", "arrived", "resolved", "cancelled"]);

export const emergencyRequestsTable = pgTable("emergency_requests", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  ambulanceId: integer("ambulance_id"),
  patientLat: real("patient_lat").notNull(),
  patientLng: real("patient_lng").notNull(),
  patientAddress: text("patient_address"),
  description: text("description"),
  status: emergencyStatusEnum("status").notNull().default("requested"),
  ambulanceLat: real("ambulance_lat"),
  ambulanceLng: real("ambulance_lng"),
  estimatedArrivalMinutes: integer("estimated_arrival_minutes"),
  dispatchedAt: timestamp("dispatched_at", { withTimezone: true }),
  arrivedAt: timestamp("arrived_at", { withTimezone: true }),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  hospitalId: integer("hospital_id"),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const insertEmergencyRequestSchema = createInsertSchema(emergencyRequestsTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertEmergencyRequest = z.infer<typeof insertEmergencyRequestSchema>;
export type EmergencyRequest = typeof emergencyRequestsTable.$inferSelect;
