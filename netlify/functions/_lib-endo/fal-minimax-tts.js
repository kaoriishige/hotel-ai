/**
 * fal.ai MiniMax Speech 2.8 HD を使用して、
 * 遠藤正俊オーナー本人のクローン音声（日本語・英語両対応）を生成するモジュール
 *
 * Netlify Functions の10秒タイムアウトを完全に回避するため、
 * Queue API（ジョブ投入 → ポーリング取得）を標準サポートします。
 */

// endo.mp3 から fal-ai/minimax/voice-clone で発行済みの遠藤正俊オーナー本人クローンVoice ID
const DEFAULT_ENDO_MINIMAX_VOICE_ID = 'voice_01a29c804793739388bc2b43c106107c_bb1aefc1967c86ad_be81f54c542c0cbfa4d0348b749546cf';
const FAL_SPEECH_ENDPOINT = 'fal-ai/minimax/speech-2.8-hd';

function getFalKey() {
  const falKey = String(process.env.FAL_API_KEY || process.env.FAL_KEY || '').trim().replace(/^["']|["']$/g, '');
  if (!falKey) throw new Error('FAL_API_KEY is not configured');
  return falKey;
}

const ALLOWED_EMOTIONS = new Set(['neutral', 'happy', 'sad', 'angry', 'fearful', 'disgusted', 'surprised']);

function pickExpressiveEmotion(text, requestedEmotion) {
  if (requestedEmotion && requestedEmotion !== 'expressive' && ALLOWED_EMOTIONS.has(requestedEmotion)) {
    return requestedEmotion;
  }
  // 'expressive'（抑揚あり・語りかけモード）：文のニュアンスから最も抑揚が出る感情を自動選択
  const s = String(text || '');
  if (/[！!？?]|すごい|驚|なんと|まさか|すごい|幻想|神秘|貸切|楽しむ/.test(s)) {
    return 'surprised';
  }
  return 'happy';
}

function buildSpeechPayload(text, language = 'ja', options = {}) {
  const voiceId = String(process.env.FAL_MINIMAX_VOICE_ID || DEFAULT_ENDO_MINIMAX_VOICE_ID).trim().replace(/^["']|["']$/g, '');
  const languageBoost = language === 'en' ? 'English' : 'Japanese';
  const isExpressive = !options.emotion || options.emotion === 'expressive';
  const emotion = pickExpressiveEmotion(text, options.emotion);
  const rawSpeed = Number(options.speed);
  const defaultSpeed = (language === 'ja' && isExpressive) ? 0.96 : 1.0;
  const speed = Number.isFinite(rawSpeed) ? Math.max(0.7, Math.min(1.3, rawSpeed)) : defaultSpeed;

  return {
    prompt: text,
    voice_setting: {
      voice_id: voiceId,
      speed,
      vol: 1.0,
      pitch: 0,
      emotion
    },
    audio_setting: {
      format: 'mp3',
      sample_rate: 32000,
      bitrate: 128000,
      channel: 1
    },
    language_boost: languageBoost,
    output_format: 'url'
  };
}

/**
 * fal.ai Queue API に音声生成ジョブを投入（約0.5〜1.5秒で即返却）
 */
async function startFalMinimaxVoiceJob(text, options = {}) {
  const falKey = getFalKey();
  const language = options.language === 'en' ? 'en' : 'ja';
  const payload = buildSpeechPayload(text, language, options);

  const res = await fetch(`https://queue.fal.run/${FAL_SPEECH_ENDPOINT}`, {
    method: 'POST',
    headers: {
      'Authorization': `Key ${falKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  });

  const rawText = await res.text();
  let data = {};
  try {
    data = JSON.parse(rawText);
  } catch {
    throw new Error(`fal.ai Queue レスポンス解析失敗 (HTTP ${res.status}): ${rawText.slice(0, 200)}`);
  }
  if (!res.ok) {
    throw new Error(`fal.ai MiniMax Queue error (HTTP ${res.status}): ${data.detail || data.message || rawText.slice(0, 200)}`);
  }

  return {
    requestId: data.request_id,
    statusUrl: data.status_url,
    responseUrl: data.response_url
  };
}

/**
 * fal.ai Queue API の音声生成ジョブ状態を確認し、完了時は音声バイナリ＋Data URLを返す
 */
async function checkFalMinimaxVoiceJob(statusUrl, responseUrl) {
  const falKey = getFalKey();
  if (!/^https:\/\/queue\.fal\.run\//i.test(statusUrl) || !/^https:\/\/queue\.fal\.run\//i.test(responseUrl)) {
    throw new Error('不正なfal.aiステータスURLです');
  }

  const statusRes = await fetch(statusUrl, {
    method: 'GET',
    headers: { 'Authorization': `Key ${falKey}` }
  });
  const statusData = await statusRes.json().catch(() => ({}));
  if (!statusRes.ok) {
    throw new Error(`fal.ai status error (HTTP ${statusRes.status}): ${statusData.detail || statusData.message || ''}`);
  }

  const status = String(statusData.status || 'IN_PROGRESS').toUpperCase();
  if (status === 'FAILED' || status === 'ERROR') {
    return { status: 'FAILED', error: statusData.error || 'fal.ai 音声生成が失敗しました' };
  }
  if (status !== 'COMPLETED') {
    return { status };
  }

  const resultRes = await fetch(responseUrl, {
    method: 'GET',
    headers: { 'Authorization': `Key ${falKey}` }
  });
  const resultData = await resultRes.json().catch(() => ({}));
  if (!resultRes.ok) {
    throw new Error(`fal.ai result error (HTTP ${resultRes.status}): ${resultData.detail || resultData.message || ''}`);
  }

  const falAudioUrl = resultData?.audio?.url || resultData?.audio_url || null;
  if (!falAudioUrl) {
    throw new Error('fal.ai MiniMax Speech 2.8 HD から音声URLが返されませんでした');
  }

  const audioRes = await fetch(falAudioUrl);
  if (!audioRes.ok) {
    throw new Error(`生成音声のダウンロードに失敗しました (HTTP ${audioRes.status})`);
  }
  const audioBuffer = Buffer.from(await audioRes.arrayBuffer());
  const contentType = resultData?.audio?.content_type || 'audio/mpeg';
  const MAX_INLINE_BYTES = 3.5 * 1024 * 1024;
  const audioDataUrl = audioBuffer.length <= MAX_INLINE_BYTES
    ? `data:${contentType};base64,${audioBuffer.toString('base64')}`
    : null;

  return {
    status: 'COMPLETED',
    audioUrl: falAudioUrl,
    audioDataUrl: audioDataUrl || falAudioUrl,
    audioBuffer,
    contentType
  };
}

/**
 * 同期版（短いテキスト・後方互換用）
 */
async function generateVoiceFromFalMinimax(text, filename, options = {}) {
  const falKey = getFalKey();
  const language = options.language === 'en' ? 'en' : 'ja';
  const payload = buildSpeechPayload(text, language, options);

  const response = await fetch(`https://fal.run/${FAL_SPEECH_ENDPOINT}`, {
    method: 'POST',
    headers: {
      'Authorization': `Key ${falKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  });

  const rawText = await response.text();
  let data = {};
  try {
    data = JSON.parse(rawText);
  } catch {
    throw new Error(`fal.ai MiniMax Speech 2.8 HD レスポンス解析失敗 (HTTP ${response.status}): ${rawText.slice(0, 200)}`);
  }
  if (!response.ok) {
    throw new Error(`fal.ai MiniMax Speech 2.8 HD error (HTTP ${response.status}): ${data.detail || data.message || rawText.slice(0, 200)}`);
  }

  const falAudioUrl = data?.audio?.url || data?.audio_url || null;
  if (!falAudioUrl) {
    throw new Error('fal.ai MiniMax Speech 2.8 HD から音声URLが返されませんでした');
  }

  const audioRes = await fetch(falAudioUrl);
  if (!audioRes.ok) {
    throw new Error(`生成音声のダウンロードに失敗しました (HTTP ${audioRes.status})`);
  }
  const audioBuffer = Buffer.from(await audioRes.arrayBuffer());
  const contentType = data?.audio?.content_type || 'audio/mpeg';
  const MAX_INLINE_BYTES = 3.5 * 1024 * 1024;
  const audioDataUrl = audioBuffer.length <= MAX_INLINE_BYTES
    ? `data:${contentType};base64,${audioBuffer.toString('base64')}`
    : null;

  if (options.returnDetails) {
    return {
      audioUrl: falAudioUrl,
      audioDataUrl: audioDataUrl || falAudioUrl,
      audioBuffer,
      contentType
    };
  }
  return falAudioUrl;
}

module.exports = {
  generateVoiceFromFalMinimax,
  startFalMinimaxVoiceJob,
  checkFalMinimaxVoiceJob,
  DEFAULT_ENDO_MINIMAX_VOICE_ID
};
