/**
 * インバウンド英語POVモードで日本語（漢字・ひらがな・カタカナ）が入力された場合に、
 * 音声・テロップの両方を自然なネイティブ英語へ1対1自動翻訳するモジュール。
 * ※日本語が混ざったまま英語TTSへ送られる事故（中国語読み混在）を100%防止する。
 */

const JAPANESE_CHAR_REGEX = /[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]/;

function containsJapanese(text) {
  return JAPANESE_CHAR_REGEX.test(String(text || ''));
}

const EN_TRANSLATE_PROMPT = `You are a native English documentary scriptwriter for vertical first-person POV travel Shorts (TikTok / Reels / YouTube Shorts) hosted by Masatoshi Endo (a Japanese Forestry Ph.D. guiding rural northern Japan's Oku-Nihon Silver Route).

Translate each Japanese segment in the input "segments" array into natural, punchy, spoken English suitable for both English voice narration and on-screen vertical captions.

STRICT RULES:
1. Keep the EXACT same array length and 1-to-1 order as the input "segments".
2. Output 100% natural English ONLY. ZERO Japanese characters (no kanji, no hiragana, no katakana).
3. Keep each segment concise and natural for spoken narration (avoid stiff literal translation).
4. Convert Japanese prices/numbers naturally into spoken English (e.g., "3〜5千万円" -> "30 to 50 million yen", "90%" -> "90 percent" or "90%").
5. Preserve local place names in clean romanized English (e.g., 奥日本シルバールート -> Oku-Nihon Silver Route, 会津 -> Aizu, 沼沢湖 -> Lake Numazawa, 只見スキー場 -> Tadami Ski Resort).
6. Return ONLY valid JSON:
{
  "englishSegments": ["...", "..."]
}`;

async function translateSegmentsWithOpenAI(apiKey, model, segments) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: EN_TRANSLATE_PROMPT },
          { role: 'user', content: JSON.stringify({ segments }) }
        ]
      }),
      signal: controller.signal
    });
    if (!res.ok) throw new Error(`OpenAI(${model}) HTTP ${res.status}`);
    const data = await res.json();
    const parsed = JSON.parse(data.choices[0].message.content);
    if (!Array.isArray(parsed.englishSegments) || parsed.englishSegments.length !== segments.length) {
      throw new Error('Translated segment count mismatch');
    }
    return parsed.englishSegments.map(s => String(s || '').trim());
  } finally {
    clearTimeout(timer);
  }
}

async function translateSegmentsWithGemini(apiKey, segments) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: `${EN_TRANSLATE_PROMPT}\n\nInput:\n${JSON.stringify({ segments })}` }] }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json'
        }
      }),
      signal: controller.signal
    });
    if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
    const data = await res.json();
    const parsed = JSON.parse(data.candidates[0].content.parts[0].text);
    if (!Array.isArray(parsed.englishSegments) || parsed.englishSegments.length !== segments.length) {
      throw new Error('Gemini translated segment count mismatch');
    }
    return parsed.englishSegments.map(s => String(s || '').trim());
  } finally {
    clearTimeout(timer);
  }
}

/**
 * セグメント配列に日本語が含まれている場合、すべてネイティブ英語へ自動翻訳する
 * @param {string[]} segments
 * @returns {Promise<{ englishSegments: string[], wasTranslated: boolean, translatedBy: string }>}
 */
async function ensureEnglishSegments(segments) {
  const cleanSegs = (Array.isArray(segments) ? segments : [])
    .map(s => String(s || '').replace(/[#＃][^\s#＃、。！？,.\n]+/g, '').trim())
    .filter(Boolean);

  if (cleanSegs.length === 0) {
    return { englishSegments: [], wasTranslated: false, translatedBy: 'none' };
  }

  const needsTranslation = cleanSegs.some(s => containsJapanese(s));
  if (!needsTranslation) {
    return { englishSegments: cleanSegs, wasTranslated: false, translatedBy: 'direct_en' };
  }

  const openaiKey = process.env.OPENAI_API_KEY || process.env.OPEN_AI_API;
  const geminiKey = process.env.GEMINI_API_KEY;

  if (openaiKey) {
    for (const model of ['gpt-4o', 'gpt-4o-mini']) {
      try {
        const translated = await translateSegmentsWithOpenAI(openaiKey, model, cleanSegs);
        if (!translated.some(s => containsJapanese(s))) {
          return { englishSegments: translated, wasTranslated: true, translatedBy: model };
        }
      } catch (err) {
        console.warn(`[english-translator] ${model} failed:`, err.message);
      }
    }
  }

  if (geminiKey) {
    try {
      const translated = await translateSegmentsWithGemini(geminiKey, cleanSegs);
      if (!translated.some(s => containsJapanese(s))) {
        return { englishSegments: translated, wasTranslated: true, translatedBy: 'gemini-2.5-flash' };
      }
    } catch (err) {
      console.warn('[english-translator] Gemini failed:', err.message);
    }
  }

  throw new Error('日本語から英語への自動翻訳に失敗しました。音声クレジット消費を防ぐため処理を中断しました。');
}

module.exports = { ensureEnglishSegments, containsJapanese };
