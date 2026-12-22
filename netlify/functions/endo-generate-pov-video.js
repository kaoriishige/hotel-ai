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
      duration: String(duration || 5),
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
      duration: String(duration || 5),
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
      duration: String(duration || 6),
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
      duration: String(duration || 5)
    })
  }
};

const MOTION_PRESET_PROMPTS = {
  walk_forward: 'slow steady walking forward along the path, gentle footstep rhythm, natural forward perspective',
  boat_pov: 'view from a slowly moving boat on calm water, gentle water drift, subtle ripples and reflections',
  car_window: 'view looking out from a slow moving vehicle or train window, smooth lateral passing scenery',
  look_around_subtle: 'standing still and slowly panning the smartphone slightly to take in the surrounding view, calm breathing motion',
  auto: 'slow forward movement, subtle natural motion matching the scene'
};

const NEGATIVE_PROMPT = 'No drone shot, no sudden camera rotation, no morphing, no warping geometry, no artificial CGI look, no cinematic crane shot, no text overlay';

function buildPovPrompt(motionPreset, memo) {
  const presetDesc = MOTION_PRESET_PROMPTS[motionPreset] || MOTION_PRESET_PROMPTS.auto;
  const cleanMemo = String(memo || '').trim();
  const memoPart = cleanMemo ? ` Scene context: ${cleanMemo}.` : '';

  return [
    'eye-level first-person POV, handheld smartphone footage.',
    `slow forward movement, subtle natural motion, ${presetDesc}.`,
    'natural daylight, authentic smartphone wide-angle lens, subtle snow/water/wind motion, realistic texture and depth.',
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
      duration = 5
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
