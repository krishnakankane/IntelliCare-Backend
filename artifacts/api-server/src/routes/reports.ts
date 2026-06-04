import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { medicalReportsTable, patientsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { requireAuth } from "../middlewares/auth";
import { getOpenAI, isAIAvailable } from "../lib/openaiClient";

const router: IRouter = Router();

function parseId(raw: string | string[]): number | null {
  const str = Array.isArray(raw) ? raw[0] : raw;
  const n = parseInt(str, 10);
  return isNaN(n) ? null : n;
}

// List reports
router.get("/reports", requireAuth, async (req, res): Promise<void> => {
  const { patientId, type } = req.query as Record<string, string>;
  const user = req.user!;

  let reports: typeof medicalReportsTable.$inferSelect[] = [];

  if (user.role === "patient") {
    const [patient] = await db.select().from(patientsTable).where(eq(patientsTable.userId, user.id));
    if (patient) {
      reports = await db.select().from(medicalReportsTable).where(eq(medicalReportsTable.patientId, patient.id));
    }
  } else if (patientId) {
    reports = await db.select().from(medicalReportsTable).where(eq(medicalReportsTable.patientId, parseInt(patientId)));
  } else {
    reports = await db.select().from(medicalReportsTable);
  }

  if (type) reports = reports.filter(r => r.reportType === type);
  reports.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  res.json({ reports, total: reports.length });
});

// Create / upload report
router.post("/reports", requireAuth, async (req, res): Promise<void> => {
  const { patientId, title, reportType, description, fileUrl, fileName, fileMimeType, reportDate, labName, doctorName, tags } = req.body;

  if (!patientId || !title || !reportType) {
    res.status(400).json({ error: "patientId, title, and reportType are required" });
    return;
  }

  const [report] = await db.insert(medicalReportsTable).values({
    patientId,
    uploadedBy: req.user!.id,
    title,
    reportType,
    description,
    fileUrl,
    fileName,
    fileMimeType,
    reportDate,
    labName,
    doctorName,
    tags,
  }).returning();

  res.status(201).json(report);
});

// Get report by ID
router.get("/reports/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseId(req.params.id);
  if (!id) { res.status(400).json({ error: "Invalid id" }); return; }

  const [report] = await db.select().from(medicalReportsTable).where(eq(medicalReportsTable.id, id));
  if (!report) { res.status(404).json({ error: "Report not found" }); return; }

  res.json(report);
});

// Delete report
router.delete("/reports/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseId(req.params.id);
  if (!id) { res.status(400).json({ error: "Invalid id" }); return; }

  const [report] = await db.select().from(medicalReportsTable).where(eq(medicalReportsTable.id, id));
  if (!report) { res.status(404).json({ error: "Report not found" }); return; }

  if (report.uploadedBy !== req.user!.id && req.user!.role !== "admin") {
    res.status(403).json({ error: "Access denied" });
    return;
  }

  await db.delete(medicalReportsTable).where(eq(medicalReportsTable.id, id));
  res.sendStatus(204);
});

// AI Report Analysis
router.post("/reports/:id/analyze", requireAuth, async (req, res): Promise<void> => {
  const id = parseId(req.params.id);
  if (!id) { res.status(400).json({ error: "Invalid id" }); return; }

  const [report] = await db.select().from(medicalReportsTable).where(eq(medicalReportsTable.id, id));
  if (!report) { res.status(404).json({ error: "Report not found" }); return; }

  let aiAnalysis: string;
  let aiSummary: string;
  let keyFindings: string[];

  if (isAIAvailable()) {
    try {
      const openai = getOpenAI();
      const prompt = `You are a medical report analyzer for IntelliCare. Analyze this medical report and provide insights.

Report Title: ${report.title}
Report Type: ${report.reportType}
Description: ${report.description ?? "N/A"}
Lab: ${report.labName ?? "N/A"}
Date: ${report.reportDate ?? "N/A"}

Respond with valid JSON (no markdown):
{
  "aiAnalysis": "detailed analysis of the report",
  "aiSummary": "2-3 sentence plain-language summary for the patient",
  "keyFindings": ["finding 1", "finding 2", ...]
}`;

      const response = await openai.chat.completions.create({
        model: "gpt-4o-mini",
        max_completion_tokens: 1024,
        messages: [{ role: "user", content: prompt }],
      });

      const parsed = JSON.parse(response.choices[0]?.message?.content ?? "{}");
      aiAnalysis = parsed.aiAnalysis ?? "Analysis not available";
      aiSummary = parsed.aiSummary ?? "Summary not available";
      keyFindings = parsed.keyFindings ?? [];
    } catch {
      aiAnalysis = "AI analysis encountered an error. Please try again.";
      aiSummary = "Unable to generate summary at this time.";
      keyFindings = [];
    }
  } else {
    aiAnalysis = "AI analysis is not available. Please add your OpenAI API key (OPENAI_API_KEY) to enable this feature.";
    aiSummary = "Set OPENAI_API_KEY in environment secrets to enable AI-powered report analysis.";
    keyFindings = [];
  }

  await db.update(medicalReportsTable)
    .set({ aiAnalysis, aiSummary, keyFindings })
    .where(eq(medicalReportsTable.id, id));

  res.json({ reportId: id, aiAnalysis, aiSummary, keyFindings });
});

export default router;
