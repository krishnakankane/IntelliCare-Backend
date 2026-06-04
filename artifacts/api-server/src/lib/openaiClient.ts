import OpenAI from "openai";
import { logger } from "./logger";

let _client: OpenAI | null = null;

export function getOpenAI(): OpenAI {
  if (_client) return _client;
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    logger.warn("OPENAI_API_KEY not set — AI features will return placeholder responses");
    // Return a client that will fail gracefully
  }
  _client = new OpenAI({ apiKey: apiKey || "placeholder" });
  return _client;
}

export function isAIAvailable(): boolean {
  return !!process.env.OPENAI_API_KEY;
}
