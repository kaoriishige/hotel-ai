/**
 * 静止画（9:16変換済み）から fal.ai Image-to-Video API で
 * 3〜5秒のリアルな一人称POV（スマホ主観）縦型9:16動画を非同期生成開始する Netlify Function
 *
 * 標準モデル: Seedance 1.5 Pro (fal-ai/bytedance/seedance/v1.5/pro/image-to-video / 720p・9:16・無音生成)
 * 切替対応: Wan 2.6 Flash / MiniMax H3 Max Turbo / Kling 2.5 Turbo Standard
 */

const { getBucket } = require('./_lib-endo/firebase-admin');
const { ok, badRequest, methodNotAllowed, parseBody, json } = require('./_lib-endo/helpers');

const FAL_MODELS = {
  'seedance-1.5-pro': {
    label: 'Seedance 1.5 Pro (標準・720p・無音)',
    endpoint: process.env.FAL_MODEL_SEEDANCE || 'fal-ai/bytedance/seedance/v1.5/pro/image-to-video',
    buildInput: ({ imageUrl, prompt, duration }) => ({
      prompt,
      image_url: imageUrl,
      aspect_ratio: '9:16',
      resolution: '720p',
      duration: String(duration || 4),
      camera_fixed: false,
      generate_audio: false
    })
  },
  'wan-2.6-flash': {
    label: 'Wan 2.6 Flash (720p・無音)',
    endpoint: process.env.FAL_MODEL_WAN || 'fal-ai/wan/v2.6/image-to-video/flash',
    buildInput: ({ imageUrl, prompt, negativePrompt, duration }) => ({
      prompt,
      negative_prompt: negativePrompt,
      image_url: imageUrl,
      aspect_ratio: '9:16',
      resolution: '720p',
      duration: String(Math.max(5, Number(duration) || 5)),
      enable_audio: false
    })
  },
  'minimax-h3-max-turbo': {
    label: 'MiniMax H3 Max Turbo (768p)',
    endpoint: process.env.FAL_MODEL_MINIMAX || 'fal-ai/minimax/hailuo-02/standard/image-to-video',
    buildInput: ({ imageUrl, prompt, duration }) => ({
      prompt,
      image_url: imageUrl,
      resolution: '768P',
      duration: String(Math.max(6, Number(duration) || 6)),
      prompt_optimizer: false
    })
  },
  'kling-2.5-turbo': {
    label: 'Kling 2.5 Turbo Standard',
    endpoint: process.env.FAL_MODEL_KLING || 'fal-ai/kling-video/v2.5-turbo/standard/image-to-video',
    buildInput: ({ imageUrl, prompt, negativePrompt, duration }) => ({
      prompt,
      negative_prompt: negativePrompt,
      image_url: imageUrl,
      aspect_ratio: '9:16',
      duration: String(Math.max(5, Number(duration) || 5))
    })
  }
};

const MOTION_PRESET_PROMPTS = {
  walk_forward: 'actively walking forward along the path holding a smartphone at eye level, clear continuous forward movement advancing deeper into the scenery, natural gentle footstep rhythm and subtle handheld camera motion',
  boat_pov: 'cruising steadily forward on a boat across the water holding a smartphone, clear forward gliding movement, visible water ripples, wake, and passing shoreline',
  car_window: 'looking out from a moving train or car window holding a smartphone, continuous smooth lateral scenery motion passing by the window, natural parallax depth',
  look_around_subtle: 'walking slowly forward while gently turning the smartphone camera from left to right to look around the surrounding landscape, natural eye-level exploration',
  auto: 'actively walking forward into the scene holding a smartphone at eye level, clear steady forward movement with natural handheld walking feel'
};

const NEGATIVE_PROMPT = 'No static still image, no frozen frame, no drone shot, no sudden spinning, no morphing, no warping geometry, no artificial CGI look, no text, no subtitles, no captions, no Japanese characters, no watermark, no lettering';

function buildPovPrompt(motionPreset, memo) {
  const presetDesc = MOTION_PRESET_PROMPTS[motionPreset] || MOTION_PRESET_PROMPTS.auto;
  // 日本語が含まれるメモはAI動画内に日本語文字が焼き込まれる原因になるため除外し、英語メモのみ使用
  const rawMemo = String(memo || '').trim();
  const hasJapanese = /[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]/.test(rawMemo);
  const memoPart = (rawMemo && !hasJapanese) ? ` Scene visual context (do not render any text): ${rawMemo}.` : '';

  return [
    'Real-life eye-level first-person POV handheld smartphone video footage.',
    `The person filming is ${presetDesc}.`,
    'Authentic smartphone wide-angle lens, natural daylight, visible natural motion in snow, water, wind, and foliage, lifelike depth and parallax.',
    memoPart,
    `${NEGATIVE_PROMPT}.`
  ].join(' ').replace(/\s+/g, ' ').trim();
}

async function uploadImageToPublicUrl(imageBase64) {
  if (typeof imageBase64 === 'string' && /^https?:\/\//i.test(imageBase64)) {
    return imageBase64;
  }

  const match = String(imageBase64 || '').match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) {
    throw new Error('imageBase64 は有効な画像 Data URL である必要があります');
  }

  const mimeType = match[1];
  const ext = mimeType.includes('png') ? 'png' : 'jpg';
  const buffer = Buffer.from(match[2], 'base64');

  try {
    const bucket = getBucket();
    const filename = `pov-frames/frame_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const file = bucket.file(filename);
    await file.save(buffer, {
      metadata: {
        contentType: mimeType,
        cacheControl: 'public, max-age=86400'
      }
    });
    await file.makePublic().catch(() => {});
    return `https://storage.googleapis.com/${bucket.name}/${filename}`;
  } catch (err) {
    console.warn('[generate-pov-video] Firebase Storage保存失敗のためData URLで送信します:', err.message);
    return imageBase64;
  }
}

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return ok({ ok: true });
  if (event.httpMethod !== 'POST') return methodNotAllowed();

  try {
    const falKey = process.env.FAL_API_KEY || process.env.FAL_KEY;
    if (!falKey) {
      return json(500, { error: 'FAL_API_KEY が設定されていません（.env / Netlify環境変数を確認してください）' });
    }

    const body = parseBody(event);
    const {
      imageBase64,
      motionPreset = 'auto',
      memo = '',
      model = 'seedance-1.5-pro',
      duration = 4
    } = body || {};

    if (!imageBase64) {
      return badRequest('imageBase64 が必要です');
    }

    const modelConfig = FAL_MODELS[model] || FAL_MODELS['seedance-1.5-pro'];
    const imageUrl = await uploadImageToPublicUrl(imageBase64);
    const prompt = buildPovPrompt(motionPreset, memo);
    const falInput = modelConfig.buildInput({
      imageUrl,
      prompt,
      negativePrompt: NEGATIVE_PROMPT,
      duration
    });

    const queueUrl = `https://queue.fal.run/${modelConfig.endpoint}`;
    const res = await fetch(queueUrl, {
      method: 'POST',
      headers: {
        'Authorization': `Key ${falKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(falInput)
    });

    const rawText = await res.text();
    let data = {};
    try {
      data = JSON.parse(rawText);
    } catch {
      throw new Error(`fal.ai レスポンス解析失敗 (HTTP ${res.status}): ${rawText.slice(0, 200)}`);
    }

    if (!res.ok) {
      throw new Error(data.detail || data.message || `fal.ai Queue エラー (HTTP ${res.status})`);
    }

    return ok({
      ok: true,
      requestId: data.request_id,
      statusUrl: data.status_url,
      responseUrl: data.response_url,
      model,
      endpoint: modelConfig.endpoint,
      prompt
    });
  } catch (error) {
    console.error('[generate-pov-video] error:', error);
    return json(500, { error: error.message || 'POV動画生成ジョブの開始に失敗しました' });
  }
};
