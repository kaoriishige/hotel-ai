/**
 * 制作済み動画（MP4/WebM）のクラウド自動保存・一覧取得・削除を行う Netlify Function
 * - 6MB超のMP4でも確実に保存できるよう Firebase Storage V4署名付きURL で直接PUTアップロード
 * - Firestore `endo_saved_videos` コレクションにメタデータを永続保存
 * - 削除時は Firestore ドキュメントと Firebase Storage 実ファイルの両方を削除
 */

const { getDb, getBucket } = require('./_lib-endo/firebase-admin');
const { ok, badRequest, methodNotAllowed, parseBody, json } = require('./_lib-endo/helpers');

const COLLECTION_NAME = 'endo_saved_videos';
let corsConfiguredOnce = false;

async function ensureBucketCors(bucket) {
  if (corsConfiguredOnce) return;
  try {
    await bucket.setCorsConfiguration([
      {
        origin: ['*'],
        method: ['GET', 'HEAD', 'PUT', 'POST', 'OPTIONS'],
        responseHeader: ['Content-Type', 'Content-Length', 'ETag', 'x-goog-resumable'],
        maxAgeSeconds: 3600
      }
    ]);
    corsConfiguredOnce = true;
  } catch (err) {
    console.warn('[saved-videos] setCorsConfiguration warning:', err.message);
  }
}

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return ok({ ok: true });
  if (event.httpMethod !== 'POST' && event.httpMethod !== 'GET') return methodNotAllowed();

  try {
    const body = event.httpMethod === 'POST' ? parseBody(event) : (event.queryStringParameters || {});
    const action = body.action || (event.httpMethod === 'GET' ? 'list' : '');
    const db = getDb();
    const bucket = getBucket();

    // =========================================================
    // 1. 一覧取得（最新50件）
    // =========================================================
    if (action === 'list') {
      const snap = await db.collection(COLLECTION_NAME)
        .orderBy('createdAtMs', 'desc')
        .limit(50)
        .get();
      const videos = [];
      snap.forEach(doc => {
        videos.push({ id: doc.id, ...doc.data() });
      });
      return ok({ ok: true, videos });
    }

    // =========================================================
    // 2. 直接アップロード用の署名付きURL発行（大容量MP4対応）
    // =========================================================
    if (action === 'get_upload_url') {
      const ext = (body.ext === 'webm') ? 'webm' : 'mp4';
      const contentType = ext === 'webm' ? 'video/webm' : 'video/mp4';
      const id = `vid_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const storagePath = `saved-videos/${id}.${ext}`;

      await ensureBucketCors(bucket);

      const file = bucket.file(storagePath);
      const [uploadUrl] = await file.getSignedUrl({
        version: 'v4',
        action: 'write',
        expires: Date.now() + 15 * 60 * 1000,
        contentType
      });

      return ok({
        ok: true,
        id,
        storagePath,
        contentType,
        uploadUrl
      });
    }

    // =========================================================
    // 3. アップロード完了確定＆Firestoreへメタデータ永続保存
    // =========================================================
    if (action === 'confirm_save') {
      const {
        id,
        storagePath,
        title = '',
        mode = 'ja_domestic',
        hook = '',
        script = '',
        ext = 'mp4',
        fileSizeBytes = 0
      } = body || {};

      if (!id || !storagePath || !storagePath.startsWith('saved-videos/')) {
        return badRequest('有効な id と storagePath が必要です');
      }

      const file = bucket.file(storagePath);
      let videoUrl = `https://storage.googleapis.com/${bucket.name}/${storagePath}`;
      try {
        await file.makePublic();
      } catch (pubErr) {
        console.warn('[saved-videos] makePublic fallback to signed read URL:', pubErr.message);
        const [signedReadUrl] = await file.getSignedUrl({
          version: 'v4',
          action: 'read',
          expires: Date.now() + 7 * 24 * 60 * 60 * 1000
        });
        videoUrl = signedReadUrl;
      }

      const nowMs = Date.now();
      const docData = {
        id,
        storagePath,
        videoUrl,
        title: String(title || hook || script || '無題のショート動画').slice(0, 80),
        mode: mode === 'en_inbound_pov' ? 'en_inbound_pov' : 'ja_domestic',
        hook: String(hook || '').slice(0, 200),
        script: String(script || '').slice(0, 1000),
        ext: ext === 'webm' ? 'webm' : 'mp4',
        fileSizeBytes: Number(fileSizeBytes) || 0,
        createdAtMs: nowMs,
        createdAt: new Date(nowMs).toISOString()
      };

      await db.collection(COLLECTION_NAME).doc(id).set(docData);
      return ok({ ok: true, video: docData });
    }

    // =========================================================
    // 4. 動画削除（Firestore＋Firebase Storage の両方から完全削除）
    // =========================================================
    if (action === 'delete') {
      const { id } = body || {};
      if (!id) return badRequest('削除する動画の id が必要です');

      const docRef = db.collection(COLLECTION_NAME).doc(id);
      const doc = await docRef.get();
      if (doc.exists) {
        const data = doc.data();
        if (data && data.storagePath && data.storagePath.startsWith('saved-videos/')) {
          await bucket.file(data.storagePath).delete().catch(err => {
            console.warn('[saved-videos] Storage delete warning:', err.message);
          });
        }
        await docRef.delete();
      }
      return ok({ ok: true, deletedId: id });
    }

    return badRequest(`不明な action です: ${action}`);
  } catch (error) {
    console.error('[saved-videos] error:', error);
    return json(500, { error: error.message || '動画保存処理でエラーが発生しました' });
  }
};
