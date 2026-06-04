import { Router, type IRouter } from "express";
import { requireAuth } from "../middlewares/auth";
import { getOpenAI, isAIAvailable } from "../lib/openaiClient";

const router: IRouter = Router();

const AI_UNAVAILABLE = "AI features require OPENAI_API_KEY to be set in environment secrets.";

// ─── Translation ──────────────────────────────────────────────────
router.post("/ai/translate", requireAuth, async (req, res): Promise<void> => {
  const { text, targetLanguage, sourceLanguage } = req.body;

  if (!text || !targetLanguage) {
    res.status(400).json({ error: "text and targetLanguage are required" });
    return;
  }

  if (!isAIAvailable()) {
    res.json({
      translatedText: text,
      detectedLanguage: sourceLanguage ?? null,
      targetLanguage,
      note: AI_UNAVAILABLE,
    });
    return;
  }

  try {
    const openai = getOpenAI();
    const systemPrompt = `You are a medical translation assistant. Translate the given text to ${targetLanguage}.
Keep medical terminology accurate. Return only the translated text — no explanations, no quotes.`;

    const response = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      max_completion_tokens: 1024,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: sourceLanguage ? `Translate from ${sourceLanguage}: ${text}` : text },
      ],
    });

    res.json({
      translatedText: response.choices[0]?.message?.content?.trim() ?? text,
      detectedLanguage: sourceLanguage ?? null,
      targetLanguage,
    });
  } catch (err) {
    req.log.error({ err }, "Translation failed");
    res.status(500).json({ error: "Translation failed. Please try again." });
  }
});

// ─── Speech to Text ────────────────────────────────────────────────
router.post("/ai/speech-to-text", requireAuth, async (req, res): Promise<void> => {
  const { audioBase64, mimeType, language } = req.body;

  if (!audioBase64 || !mimeType) {
    res.status(400).json({ error: "audioBase64 and mimeType are required" });
    return;
  }

  if (!isAIAvailable()) {
    res.status(503).json({ error: AI_UNAVAILABLE });
    return;
  }

  try {
    const openai = getOpenAI();
    const audioBuffer = Buffer.from(audioBase64, "base64");

    const ext = mimeType.includes("wav") ? "wav" : mimeType.includes("mp3") ? "mp3" : mimeType.includes("ogg") ? "ogg" : "webm";
    const file = new File([audioBuffer], `audio.${ext}`, { type: mimeType });

    const transcription = await openai.audio.transcriptions.create({
      file,
      model: "whisper-1",
      language: language ?? undefined,
      response_format: "json",
    });

    res.json({
      transcript: transcription.text,
      detectedLanguage: language ?? null,
      confidence: null,
    });
  } catch (err) {
    req.log.error({ err }, "Speech-to-text failed");
    res.status(500).json({ error: "Transcription failed. Please check audio format and try again." });
  }
});

export default router;
