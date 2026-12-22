/**
 * 英語テロップ配列とタイムスタンプから、YouTube Studio等でそのまま使える
 * 多言語 .srt 字幕ファイル（英語・繁体字・韓国語・タイ語・簡体字）を一括生成する Netlify Function
 */

const { ok, badRequest, methodNotAllowed, parseBody, json } = require('./_lib-endo/helpers');

function formatSrtTime(sec) {
  const safe = Math.max(0, Number(sec) || 0);
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000);
  const pad = (n, len = 2) => String(n).padStart(len, '0');
  return `${pad(hours)}:${pad(mins)}:${pad(secs)},${pad(ms, 3)}`;
}

function buildSrtContent(lines, timings) {
  return lines.map((text, idx) => {
    const t = timings[idx] || { start: idx * 2.5, end: (idx + 1) * 2.5 };
    return `${idx + 1}\n${formatSrtTime(t.start)} --> ${formatSrtTime(t.end)}\n${String(text || '').trim()}\n`;
  }).join('\n');
}

const TRANSLATION_PROMPT = `You are a professional subtitle translator for vertical travel & nature documentary Shorts (YouTube Shorts, Reels, TikTok).
Translate the given array of English subtitle lines into 4 target languages:
- zh_tw: Traditional Chinese (Taiwan/Hong Kong natural phrasing)
- ko: Korean (natural, concise subtitle phrasing)
- th: Thai (natural, concise subtitle phrasing)
- zh_cn: Simplified Chinese (natural, concise subtitle phrasing)

Strict rules:
1. Keep each translated array the EXACT same length and order as the input "lines" array.
2. Keep subtitles concise, natural, and easy to read on mobile screens.
3. Preserve numbers, dates, prices, and place names accurately.
4. Return ONLY valid JSON in the exact shape:
{
  "zh_tw": ["...", "..."],
  "ko": ["...", "..."],
  "th": ["...", "..."],
  "zh_cn": ["...", "..."]
}`;

async function translateWithOpenAI(apiKey, lines) {
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: 'gpt-4o-mini',
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: TRANSLATION_PROMPT },
        { role: 'user', content: JSON.stringify({ lines }) }
      ]
    })
  });
  if (!res.ok) throw new Error(`OpenAI HTTP ${res.status}`);
  const data = await res.json();
  return JSON.parse(data.choices[0].message.content);
}

async function translateWithGemini(apiKey, lines) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: `${TRANSLATION_PROMPT}\n\nInput:\n${JSON.stringify({ lines })}` }] }],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json'
      }
    })
  });
  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
  const data = await res.json();
  return JSON.parse(data.candidates[0].content.parts[0].text);
}

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return ok({ ok: true });
  if (event.httpMethod !== 'POST') return methodNotAllowed();

  try {
    const body = parseBody(event);
    const { lines, timings } = body || {};
    if (!Array.isArray(lines) || lines.length === 0) {
      return badRequest('lines（字幕配列）が必要です');
    }

    const safeTimings = Array.isArray(timings) && timings.length === lines.length
      ? timings
      : lines.map((_, idx) => ({ start: idx * 2.5, end: (idx + 1) * 2.5 }));

    const openaiKey = process.env.OPENAI_API_KEY || process.env.OPEN_AI_API;
    const geminiKey = process.env.GEMINI_API_KEY;

    let translated = null;
    if (openaiKey) {
      try {
        translated = await translateWithOpenAI(openaiKey, lines);
      } catch (err) {
        console.warn('[generate-multilang-srt] OpenAI失敗、Geminiへフォールバック:', err.message);
      }
    }
    if (!translated && geminiKey) {
      try {
        translated = await translateWithGemini(geminiKey, lines);
      } catch (err) {
        console.warn('[generate-multilang-srt] Gemini失敗:', err.message);
      }
    }

    const pickLines = (key) => (
      translated && Array.isArray(translated[key]) && translated[key].length === lines.length
        ? translated[key]
        : lines
    );

    const srtFiles = {
      en: buildSrtContent(lines, safeTimings),
      'zh-TW': buildSrtContent(pickLines('zh_tw'), safeTimings),
      ko: buildSrtContent(pickLines('ko'), safeTimings),
      th: buildSrtContent(pickLines('th'), safeTimings),
      'zh-CN': buildSrtContent(pickLines('zh_cn'), safeTimings)
    };

    return ok({
      ok: true,
      translated: Boolean(translated),
      srtFiles
    });
  } catch (error) {
    console.error('[generate-multilang-srt] error:', error);
    return json(500, { error: error.message || '多言語SRTの生成に失敗しました' });
  }
};
