// Speech to text through Whisper. Works with OpenAI's hosted Whisper or any
// self-hosted server that speaks the same /audio/transcriptions API
// (for example faster-whisper-server or whisper.cpp's server) via WHISPER_BASE_URL.
import { getSecret, getSettings } from "./config.js";

export const whisperReady = () => {
  const { baseUrl } = getSettings().whisper;
  // A self-hosted endpoint usually needs no key.
  return Boolean(getSecret("OPENAI_API_KEY")) || !/api\.openai\.com/.test(baseUrl);
};

const EXT = { "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "mp4", "audio/mpeg": "mp3", "audio/wav": "wav", "audio/x-wav": "wav", "audio/x-m4a": "m4a" };

export async function transcribe(buffer, mimeType = "audio/webm") {
  const { baseUrl, model } = getSettings().whisper;
  const key = getSecret("OPENAI_API_KEY");
  const type = mimeType.split(";")[0].trim();
  const form = new FormData();
  form.append("file", new Blob([buffer], { type }), `speech.${EXT[type] || "webm"}`);
  form.append("model", model);
  form.append("response_format", "json");
  // Vocabulary hint improves recognition of finance terms and tickers.
  form.append("prompt", "Investing conversation: Buffett, Berkshire, intrinsic value, margin of safety, T-bills, REIT, cap rate, vending machines, Bitcoin, Ethereum, Binance, S&P 500.");

  const res = await fetch(`${baseUrl.replace(/\/$/, "")}/audio/transcriptions`, {
    method: "POST",
    headers: key ? { Authorization: `Bearer ${key}` } : {},
    body: form,
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Whisper responded ${res.status}${detail ? `: ${detail.slice(0, 200)}` : ""}`);
  }
  const data = await res.json();
  return String(data.text || "").trim();
}
