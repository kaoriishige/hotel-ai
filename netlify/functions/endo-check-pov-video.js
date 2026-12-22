/**
 * fal.ai Queue API の POV動画生成ジョブの状態を確認し、
 * 完了時に生成動画URL（MP4）を返す Netlify Function
 */

const { ok, badRequest, methodNotAllowed, parseBody, json } = require('./_lib-endo/helpers');

function extractVideoUrl(resultData) {
  if (!resultData || typeof resultData !== 'object') return null;
  if (resultData.video && typeof resultData.video.url === 'string') return resultData.video.url;
  if (typeof resultData.video_url === 'string') return resultData.video_url;
  if (Array.isArray(resultData.videos) && resultData.videos[0]?.url) return resultData.videos[0].url;
  if (resultData.data && resultData.data.video?.url) return resultData.data.video.url;
  return null;
}

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return ok({ ok: true });
  if (event.httpMethod !== 'POST' && event.httpMethod !== 'GET') return methodNotAllowed();

  try {
    const falKey = process.env.FAL_API_KEY || process.env.FAL_KEY;
    if (!falKey) {
      return json(500, { error: 'FAL_API_KEY が設定されていません' });
    }

    const body = event.httpMethod === 'POST' ? parseBody(event) : (event.queryStringParameters || {});
    const { statusUrl, responseUrl, requestId } = body || {};

    if (!statusUrl || !responseUrl) {
      return badRequest('statusUrl と responseUrl が必要です');
    }

    // セキュリティチェック：fal.run ドメインのみ許可
    if (!/^https:\/\/queue\.fal\.run\//i.test(statusUrl) || !/^https:\/\/queue\.fal\.run\//i.test(responseUrl)) {
      return badRequest('不正なステータスURLです');
    }

    const statusRes = await fetch(statusUrl, {
      method: 'GET',
      headers: {
        'Authorization': `Key ${falKey}`
      }
    });

    const statusData = await statusRes.json().catch(() => ({}));
    if (!statusRes.ok) {
      throw new Error(statusData.detail || statusData.message || `fal.ai ステータス確認エラー (HTTP ${statusRes.status})`);
    }

    const status = String(statusData.status || 'IN_PROGRESS').toUpperCase();
    if (status === 'COMPLETED') {
      const resultRes = await fetch(responseUrl, {
        method: 'GET',
        headers: {
          'Authorization': `Key ${falKey}`
        }
      });
      const resultData = await resultRes.json().catch(() => ({}));
      if (!resultRes.ok) {
        throw new Error(resultData.detail || resultData.message || `fal.ai 結果取得エラー (HTTP ${resultRes.status})`);
      }

      const videoUrl = extractVideoUrl(resultData);
      if (!videoUrl) {
        throw new Error('fal.ai の完了レスポンスから動画URLを取得できませんでした');
      }

      return ok({
        ok: true,
        status: 'COMPLETED',
        requestId,
        videoUrl
      });
    }

    if (status === 'FAILED' || status === 'ERROR') {
      return ok({
        ok: false,
        status: 'FAILED',
        requestId,
        error: statusData.error || 'fal.ai 動画生成が失敗しました'
      });
    }

    return ok({
      ok: true,
      status,
      requestId,
      queuePosition: statusData.queue_position ?? null
    });
  } catch (error) {
    console.error('[check-pov-video] error:', error);
    return json(500, { error: error.message || 'POV動画生成の状態確認に失敗しました' });
  }
};
