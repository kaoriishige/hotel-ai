/**
 * fal.ai MiniMax Speech 2.8 HD を使用して、
 * 遠藤正俊オーナー本人のクローン音声（日本語・英語両対応）を生成するモジュール
 *
 * 料金目安: 1,000文字 $0.10（≒ 200文字のショート動画1本あたり約3円・月額固定費0円）
 */

const { getBucket } = require('./firebase-admin');

// endo.mp3 から fal-ai/minimax/voice-clone で発行済みの遠藤正俊オーナー本人クローンVoice ID
const DEFAULT_ENDO_MINIMAX_VOICE_ID = 'voice_01a29c804793739388bc2b43c106107c_bb1aefc1967c86ad_be81f54c542c0cbfa4d0348b749546cf';

/**
 * fal.ai MiniMax Speech 2.8 HD で遠藤オーナー本人のクローン音声を生成
 * @param {string} text 読み上げるテキスト
 * @param {string} filename 保存用ファイル名（例: voice_123.mp3）
 * @param {{ returnDetails?: boolean, language?: string }} [options]
 */
async function generateVoiceFromFalMinimax(text, filename, options = {}) {
  const falKey = String(process.env.FAL_API_KEY || process.env.FAL_KEY || '').trim().replace(/^["']|["']$/g, '');
  if (!falKey) {
    throw new Error('FAL_API_KEY is not configured');
  }

  const voiceId = String(process.env.FAL_MINIMAX_VOICE_ID || DEFAULT_ENDO_MINIMAX_VOICE_ID).trim().replace(/^["']|["']$/g, '');
  const language = options.language === 'en' ? 'en' : 'ja';
  const languageBoost = language === 'en' ? 'English' : 'Japanese';

  console.log(`[fal-minimax-tts] Generating Speech 2.8 HD (${languageBoost}) for: "${text.substring(0, 35)}..."`);

  const response = await fetch('https://fal.run/fal-ai/minimax/speech-2.8-hd', {
    method: 'POST',
    headers: {
      'Authorization': `Key ${falKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      prompt: text,
      voice_setting: {
        voice_id: voiceId,
        speed: 1.0,
        vol: 1.0,
        pitch: 0,
        emotion: 'neutral'
      },
      audio_setting: {
        format: 'mp3',
        sample_rate: 32000,
        bitrate: 128000,
        channel: 1
      },
      language_boost: languageBoost,
      output_format: 'url'
    })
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

  // 生成された音声バイナリを取得（ブラウザCORS回避用Data URL＋Whisper実測同期用Bufferのため）
  const audioRes = await fetch(falAudioUrl);
  if (!audioRes.ok) {
    throw new Error(`生成音声のダウンロードに失敗しました (HTTP ${audioRes.status})`);
  }
  const audioBuffer = Buffer.from(await audioRes.arrayBuffer());
  const contentType = data?.audio?.content_type || 'audio/mpeg';
  const mp3Filename = filename.replace(/\.wav$/i, '.mp3');

  const MAX_INLINE_BYTES = 3.5 * 1024 * 1024;
  const audioDataUrl = audioBuffer.length <= MAX_INLINE_BYTES
    ? `data:${contentType};base64,${audioBuffer.toString('base64')}`
    : null;

  // Firebase Storage にもバックアップ保存（失敗時は falAudioUrl / Data URL をそのまま利用）
  let audioUrl = falAudioUrl;
  try {
    const bucket = getBucket();
    const file = bucket.file(`voices/${mp3Filename}`);
    await file.save(audioBuffer, {
      metadata: {
        contentType,
        cacheControl: 'public, max-age=31536000'
      }
    });
    await file.makePublic().catch(() => {});
    audioUrl = `https://storage.googleapis.com/${bucket.name}/voices/${mp3Filename}`;
  } catch (storageErr) {
    console.warn('[fal-minimax-tts] Firebase Storage保存スキップ（fal URLを使用）:', storageErr.message);
  }

  if (options.returnDetails) {
    return {
      audioUrl,
      audioDataUrl: audioDataUrl || audioUrl,
      audioBuffer,
      contentType
    };
  }
  return audioUrl;
}

module.exports = { generateVoiceFromFalMinimax, DEFAULT_ENDO_MINIMAX_VOICE_ID };
