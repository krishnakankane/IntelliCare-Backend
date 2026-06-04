import { pgTable, text, serial, integer, timestamp, pgEnum } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const severityEnum = pgEnum("severity", ["low", "moderate", "high", "critical"]);

export const symptomChecksTable = pgTable("symptom_checks", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull(),
  symptomsText: text("symptoms_text").notNull(),
  inputLanguage: text("input_language").notNull().default("en"),
  translatedSymptoms: text("translated_symptoms"),
  immediateSteps: text("immediate_steps").array(),
  recommendedSpecializations: text("recommended_specializations").array(),
  severity: severityEnum("severity").notNull().default("low"),
  aiSummary: text("ai_summary"),
  warningFlags: text("warning_flags").array(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertSymptomCheckSchema = createInsertSchema(symptomChecksTable).omit({ id: true, createdAt: true });
export type InsertSymptomCheck = z.infer<typeof insertSymptomCheckSchema>;
export type SymptomCheck = typeof symptomChecksTable.$inferSelect;
