import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { symptomChecksTable, doctorsTable, usersTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { requireAuth } from "../middlewares/auth";
import { getOpenAI, isAIAvailable } from "../lib/openaiClient";

const router: IRouter = Router();

function parseId(raw: string | string[]): number | null {
  const str = Array.isArray(raw) ? raw[0] : raw;
  const n = parseInt(str, 10);
  return isNaN(n) ? null : n;
}

function sanitizeUser(u: typeof usersTable.$inferSelect) {
  return { id: u.id, email: u.email, name: u.name, phone: u.phone, role: u.role, preferredLanguage: u.preferredLanguage, profilePicture: u.profilePicture, createdAt: u.createdAt };
}

const TRIAGE_SYSTEM_PROMPT = `You are IntelliCare's AI medical triage assistant. Your job is to analyze patient symptoms and provide helpful, structured responses.

IMPORTANT: You are NOT a replacement for professional medical care. Always encourage users to consult a doctor.

Given symptoms, respond with a valid JSON object (no markdown, just JSON) in this exact structure:
{
  "severity": "low" | "moderate" | "high" | "critical",
  "translatedSymptoms": "symptoms translated to English if not already in English, otherwise null",
  "immediateSteps": ["step 1", "step 2", ...],
  "recommendedSpecializations": ["Specialization1", "Specialization2", ...],
  "warningFlags": ["warning 1 if any", ...],
  "aiSummary": "A brief 2-3 sentence plain-language summary of the situation and what the patient should do"
}

Rules:
- severity: low = mild discomfort, moderate = needs attention soon, high = see doctor today, critical = emergency/call ambulance
- immediateSteps: 3-6 practical first-aid / self-care steps the patient can take right now
- recommendedSpecializations: medical specializations most relevant to these symptoms (e.g. "Cardiologist", "General Physician", "Neurologist")
- warningFlags: any symptoms that could indicate something serious requiring immediate care
- If symptoms are in a non-English language, translate them for reference
- Keep all responses in English regardless of input language`;

// AI Symptom Analysis
router.post("/symptoms/analyze", requireAuth, async (req, res): Promise<void> => {
  const { symptoms, language } = req.body;

  if (!symptoms || typeof symptoms !== "string") {
    res.status(400).json({ error: "symptoms text is required" });
    return;
  }

  let analysisResult: {
    severity: "low" | "moderate" | "high" | "critical";
    translatedSymptoms: string | null;
    immediateSteps: string[];
    recommendedSpecializations: string[];
    warningFlags: string[];
    aiSummary: string;
  };

  if (isAIAvailable()) {
    try {
      const openai = getOpenAI();
      const response = await openai.chat.completions.create({
        model: "gpt-4o-mini",
        max_completion_tokens: 1024,
        messages: [
          { role: "system", content: TRIAGE_SYSTEM_PROMPT },
          { role: "user", content: `Patient symptoms (language: ${language ?? "unknown"}): ${symptoms}` },
        ],
      });

      const content = response.choices[0]?.message?.content ?? "";
      analysisResult = JSON.parse(content);
    } catch (err) {
      req.log.error({ err }, "AI triage failed, using fallback");
      analysisResult = buildFallbackAnalysis(symptoms);
    }
  } else {
    analysisResult = buildFallbackAnalysis(symptoms);
  }

  // Save to DB
  const [check] = await db.insert(symptomChecksTable).values({
    userId: req.user!.id,
    symptomsText: symptoms,
    inputLanguage: language ?? "en",
    translatedSymptoms: analysisResult.translatedSymptoms,
    immediateSteps: analysisResult.immediateSteps,
    recommendedSpecializations: analysisResult.recommendedSpecializations,
    severity: analysisResult.severity,
    aiSummary: analysisResult.aiSummary,
    warningFlags: analysisResult.warningFlags,
  }).returning();

  // Find matching doctors
  const allDoctors = await db.select().from(doctorsTable).where(eq(doctorsTable.available, true));
  const matched = allDoctors.filter(d =>
    analysisResult.recommendedSpecializations.some(spec =>
      d.specialization.toLowerCase().includes(spec.toLowerCase()) ||
      spec.toLowerCase().includes(d.specialization.toLowerCase())
    )
  ).slice(0, 5);

  const suggestedDoctors = await Promise.all(matched.map(async (d) => {
    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, d.userId));
    return { ...d, user: user ? sanitizeUser(user) : null };
  }));

  res.json({
    id: check.id,
    severity: check.severity,
    immediateSteps: check.immediateSteps ?? [],
    recommendedSpecializations: check.recommendedSpecializations ?? [],
    aiSummary: check.aiSummary ?? "",
    warningFlags: check.warningFlags ?? [],
    translatedSymptoms: check.translatedSymptoms,
    suggestedDoctors,
  });
});

// Symptom history
router.get("/symptoms/history", requireAuth, async (req, res): Promise<void> => {
  const checks = await db.select().from(symptomChecksTable)
    .where(eq(symptomChecksTable.userId, req.user!.id));
  checks.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  res.json({ checks, total: checks.length });
});

// Get symptom check by ID
router.get("/symptoms/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseId(req.params.id);
  if (!id) { res.status(400).json({ error: "Invalid id" }); return; }

  const [check] = await db.select().from(symptomChecksTable).where(eq(symptomChecksTable.id, id));
  if (!check) { res.status(404).json({ error: "Symptom check not found" }); return; }
  if (check.userId !== req.user!.id && req.user!.role !== "admin") {
    res.status(403).json({ error: "Access denied" });
    return;
  }

  res.json(check);
});

function buildFallbackAnalysis(symptoms: string) {
  const lower = symptoms.toLowerCase();
  const isCritical = /(chest pain|can't breathe|unconscious|stroke|heart attack|severe bleeding)/i.test(lower);
  const isHigh = /(high fever|difficulty breathing|severe pain|vomiting blood)/i.test(lower);

  return {
    severity: isCritical ? "critical" as const : isHigh ? "high" as const : "moderate" as const,
    translatedSymptoms: null,
    immediateSteps: isCritical
      ? ["Call emergency services (108) immediately", "Do not leave the patient alone", "Keep the patient calm and still", "If unconscious, check breathing and pulse", "Do not give food or water"]
      : ["Rest and avoid strenuous activity", "Stay hydrated — drink plenty of water", "Monitor your temperature", "Take over-the-counter medication if needed (e.g., paracetamol for fever)", "If symptoms worsen or persist beyond 24-48 hours, consult a doctor"],
    recommendedSpecializations: ["General Physician"],
    warningFlags: isCritical ? ["Symptoms may require immediate emergency care"] : [],
    aiSummary: isAIAvailable()
      ? "Unable to complete AI analysis. Please consult a doctor for proper diagnosis."
      : "AI analysis requires an OpenAI API key. Based on your description, please consult a General Physician. If symptoms are severe or worsening, seek emergency care immediately.",
  };
}

export default router;
