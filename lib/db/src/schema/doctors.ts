import { pgTable, text, serial, integer, timestamp, real, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const doctorsTable = pgTable("doctors", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().unique(),
  specialization: text("specialization").notNull(),
  subSpecializations: text("sub_specializations").array(),
  licenseNumber: text("license_number").notNull(),
  qualifications: text("qualifications").array(),
  hospitalName: text("hospital_name"),
  clinicName: text("clinic_name"),
  clinicAddress: text("clinic_address"),
  city: text("city"),
  state: text("state"),
  lat: real("lat"),
  lng: real("lng"),
  consultationFee: real("consultation_fee"),
  languages: text("languages").array(),
  experienceYears: integer("experience_years"),
  available: boolean("available").notNull().default(true),
  availableOnline: boolean("available_online").notNull().default(false),
  rating: real("rating").default(0),
  reviewCount: integer("review_count").default(0),
  bio: text("bio"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const insertDoctorSchema = createInsertSchema(doctorsTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertDoctor = z.infer<typeof insertDoctorSchema>;
export type Doctor = typeof doctorsTable.$inferSelect;
