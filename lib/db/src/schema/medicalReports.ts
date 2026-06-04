import { pgTable, text, serial, integer, timestamp, pgEnum } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const reportTypeEnum = pgEnum("report_type", ["lab", "imaging", "prescription", "discharge", "other"]);

export const medicalReportsTable = pgTable("medical_reports", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  uploadedBy: integer("uploaded_by").notNull(),
  title: text("title").notNull(),
  reportType: reportTypeEnum("report_type").notNull().default("other"),
  description: text("description"),
  fileUrl: text("file_url"),
  fileName: text("file_name"),
  fileMimeType: text("file_mime_type"),
  reportDate: text("report_date"),
  labName: text("lab_name"),
  doctorName: text("doctor_name"),
  aiAnalysis: text("ai_analysis"),
  aiSummary: text("ai_summary"),
  keyFindings: text("key_findings").array(),
  tags: text("tags").array(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const insertMedicalReportSchema = createInsertSchema(medicalReportsTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertMedicalReport = z.infer<typeof insertMedicalReportSchema>;
export type MedicalReport = typeof medicalReportsTable.$inferSelect;
