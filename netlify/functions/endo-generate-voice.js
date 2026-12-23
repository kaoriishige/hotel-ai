const { generateVoiceFromText } = require('./_lib-endo/gemini-tts');
const { generateVoiceFromCartesia } = require('./_lib-endo/cartesia-tts');
const { generateVoiceFromFalMinimax, startFalMinimaxVoiceJob, checkFalMinimaxVoiceJob } = require('./_lib-endo/fal-minimax-tts');
const { resolveJapaneseReading, resolveJapaneseProsodyHybrid } = require('./_lib-endo/reading-resolver');
const { ensureEnglishSegments } = require('./_lib-endo/english-translator');
const { alignSubtitlesWithWhisper } = require('./_lib-endo/whisper-aligner');
const { getDb } = require('./_lib-endo/firebase-admin');
const { ok, badRequest, methodNotAllowed, parseBody, json } = require('./_lib-endo/helpers');
const { z } = require('zod');

const schema = z.object({
  action: z.enum(['sync', 'start', 'poll', 'start_batch', 'poll_batch']).optional().default('sync'),
  text: z.string().optional(),
  language: z.enum(['ja', 'en']).optional().default('ja'),
  emotion: z.enum(['expressive', 'neutral', 'happy', 'sad', 'angry', 'fearful', 'disgusted', 'surprised']).optional().default('expressive'),
  speed: z.number().min(0.7).max(1.3).optional().default(1.0),
  subtitleSegments: z.array(z.string()).optional(),
  segmentReadings: z.array(z.string()).optional(),
  spokenTextOverride: z.string().optional(),
  statusUrl: z.string().optional(),
  responseUrl: z.string().optional(),
  requestId: z.string().optional(),
  jobs: z.array(z.object({
    index: z.number(),
    requestId: z.string().optional(),
    statusUrl: z.string(),
    responseUrl: z.string()
  })).optional(),
  submissionId: z.string().optional(),
  voiceName: z.string().optional().default('Charon')
});

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return ok({ ok: true });
  if (event.httpMethod !== 'POST') return methodNotAllowed();

  try {
    const payload = schema.parse(parseBody(event));
    const language = payload.language === 'en' ? 'en' : 'ja';
    const hasFalKey = Boolean(process.env.FAL_API_KEY || process.env.FAL_KEY);

    // =========================================================
    // バッチ・ポーリング確認（action === 'poll_batch'）：セグメント別音声の並列確認
    // =========================================================
    if (payload.action === 'poll_batch') {
      if (!Array.isArray(payload.jobs) || payload.jobs.length === 0) {
        return badRequest('jobs 配列が必要です');
      }
      const results = await Promise.all(payload.jobs.map(async (job) => {
        try {
          const checked = await checkFalMinimaxVoiceJob(job.statusUrl, job.responseUrl);
          if (checked.status === 'COMPLETED') {
            return {
              index: job.index,
              status: 'COMPLETED',
              audioUrl: checked.audioUrl,
              audioDataUrl: checked.audioDataUrl
            };
          }
          if (checked.status === 'FAILED') {
            return { index: job.index, status: 'FAILED', error: checked.error || '音声生成失敗' };
          }
          return { index: job.index, status: checked.status };
        } catch (err) {
          return { index: job.index, status: 'FAILED', error: err.message };
        }
      }));
      return ok({ ok: true, results });
    }

    // =========================================================
    // ポーリング確認（action === 'poll'）：10秒タイムアウト完全回避
    // =========================================================
    if (payload.action === 'poll') {
      if (!payload.statusUrl || !payload.responseUrl) {
        return badRequest('statusUrl と responseUrl が必要です');
      }
      const checked = await checkFalMinimaxVoiceJob(payload.statusUrl, payload.responseUrl);
      if (checked.status === 'FAILED') {
        return json(500, { error: checked.error || '音声生成が失敗しました' });
      }
      if (checked.status !== 'COMPLETED') {
        return ok({ ok: true, status: checked.status, requestId: payload.requestId });
      }

      // 完了時は Whisper 実測タイムスタンプを算出して返却（最大6秒制限で安全）
      let subtitleTimings = null;
      let timingAlignedBy = 'fallback';
      if (checked.audioBuffer && Array.isArray(payload.subtitleSegments) && payload.subtitleSegments.length > 0) {
        const aligned = await alignSubtitlesWithWhisper(
          checked.audioBuffer,
          payload.subtitleSegments,
          payload.segmentReadings || [],
          language,
          checked.contentType || 'audio/mpeg'
        );
        if (aligned && Array.isArray(aligned.timings) && aligned.timings.length === payload.subtitleSegments.length) {
          subtitleTimings = aligned.timings;
          timingAlignedBy = aligned.alignedBy;
        }
      }

      return ok({
        ok: true,
        status: 'COMPLETED',
        audioUrl: checked.audioUrl,
        audioDataUrl: checked.audioDataUrl,
        ttsProvider: 'fal-minimax-speech-2.8-hd',
        subtitleTimings,
        timingAlignedBy
      });
    }

    if (!payload.text || !payload.text.trim()) {
      return badRequest('Text is required');
    }

    const filename = `voice_${payload.submissionId || Date.now()}_${payload.voiceName}_${language}.wav`;

    // 英語モード時は日本語が混ざっていれば自動で100%ネイティブ英語へ翻訳（中国語誤読事故を完全防止）
    let spokenText;
    let segmentReadings = [];
    let translatedSegments = null;
    let resolvedBy;
    let checkedReadings = [];
    let remainingKanjiCount = 0;

    if (language === 'en') {
      const rawSegs = (Array.isArray(payload.subtitleSegments) && payload.subtitleSegments.length > 0 && !payload.spokenTextOverride)
        ? payload.subtitleSegments
        : [String(payload.spokenTextOverride || payload.text)];
      const enResult = await ensureEnglishSegments(rawSegs);
      translatedSegments = enResult.englishSegments;
      segmentReadings = enResult.englishSegments;
      spokenText = enResult.englishSegments.join(' ').trim();
      resolvedBy = enResult.wasTranslated ? `auto_en(${enResult.translatedBy})` : 'english_direct';
    } else if (payload.spokenTextOverride && payload.spokenTextOverride.trim()) {
      spokenText = payload.spokenTextOverride.trim();
      resolvedBy = 'manual_hiragana';
    } else {
      // MiniMax Speech 2.8 HD は一般的な漢字を残す方が抑揚・イントネーションが格段に豊かになるためハイブリッド読みを使用
      const resolved = hasFalKey
        ? await resolveJapaneseProsodyHybrid(payload.text, payload.subtitleSegments)
        : await resolveJapaneseReading(payload.text, payload.subtitleSegments);
      spokenText = resolved.spokenText;
      segmentReadings = resolved.segmentReadings || [];
      resolvedBy = resolved.resolvedBy;
      checkedReadings = resolved.checkedReadings || [];
      remainingKanjiCount = resolved.remainingKanjiCount || 0;
    }
    console.log(`[generate-voice] action=${payload.action} lang=${language} resolvedBy=${resolvedBy} (remainingKanji=${remainingKanjiCount}, segs=${segmentReadings.length})`);

    // =========================================================
    // セグメント別並列ジョブ開始（action === 'start_batch' & FAL_API_KEYあり）
    // テロップ1枚ごとに音声を生成して実測尺で連結するため、テロップと音声のズレが0.000秒になる
    // =========================================================
    if (payload.action === 'start_batch' && hasFalKey && Array.isArray(payload.subtitleSegments) && payload.subtitleSegments.length > 0) {
      const textsToSpeak = (language === 'en' && Array.isArray(translatedSegments) && translatedSegments.length === payload.subtitleSegments.length)
        ? translatedSegments
        : ((language === 'ja' && segmentReadings.length === payload.subtitleSegments.length)
          ? segmentReadings
          : payload.subtitleSegments.map(s => String(s || '').replace(/[#＃][^\s#＃、。！？,.\n]+/g, '').trim()));

      const jobs = await Promise.all(textsToSpeak.map(async (segText, index) => {
        const cleanSeg = String(segText || '').trim();
        if (!cleanSeg) return null;
        const job = await startFalMinimaxVoiceJob(cleanSeg, {
          language,
          emotion: payload.emotion,
          speed: payload.speed
        });
        return {
          index,
          requestId: job.requestId,
          statusUrl: job.statusUrl,
          responseUrl: job.responseUrl
        };
      }));

      return ok({
        ok: true,
        status: 'PENDING_BATCH',
        jobs: jobs.filter(Boolean),
        ttsProvider: 'fal-minimax-speech-2.8-hd',
        spokenText,
        segmentReadings,
        translatedSegments,
        readingResolvedBy: resolvedBy,
        checkedReadings,
        remainingKanjiCount
      });
    }

    // =========================================================
    // 非同期ジョブ開始（action === 'start' & FAL_API_KEYあり）
    // =========================================================
    if (payload.action === 'start' && hasFalKey) {
      const job = await startFalMinimaxVoiceJob(spokenText, {
        language,
        emotion: payload.emotion,
        speed: payload.speed
      });
      return ok({
        ok: true,
        status: 'PENDING',
        requestId: job.requestId,
        statusUrl: job.statusUrl,
        responseUrl: job.responseUrl,
        ttsProvider: 'fal-minimax-speech-2.8-hd',
        spokenText,
        segmentReadings,
        translatedSegments,
        readingResolvedBy: resolvedBy,
        checkedReadings,
        remainingKanjiCount
      });
    }

    // 音声生成優先順位:
    // 1. fal.ai MiniMax Speech 2.8 HD（遠藤正俊オーナー本人クローン声・日本語/英語対応・従量課金約3円/本）
    // 2. Cartesia API（設定がある場合）
    // 3. Gemini TTS（フォールバック）
    let audioUrl;
    let audioDataUrl = null;
    let audioBuffer = null;
    let audioContentType = 'audio/wav';
    let ttsProvider = 'gemini';

    if (process.env.FAL_API_KEY || process.env.FAL_KEY) {
      const result = await generateVoiceFromFalMinimax(spokenText, filename, {
        returnDetails: true,
        language,
        emotion: payload.emotion,
        speed: payload.speed
      });
      audioUrl = result.audioUrl;
      audioDataUrl = result.audioDataUrl;
      audioBuffer = result.audioBuffer || null;
      audioContentType = result.contentType || 'audio/mpeg';
      ttsProvider = 'fal-minimax-speech-2.8-hd';
    } else if (process.env.CARTESIA_API_KEY && process.env.CARTESIA_VOICE_ID) {
      const result = await generateVoiceFromCartesia(spokenText, filename, { returnDetails: true, language });
      audioUrl = result.audioUrl;
      audioDataUrl = result.audioDataUrl;
      audioBuffer = result.audioBuffer || null;
      audioContentType = 'audio/wav';
      ttsProvider = 'cartesia';
    } else {
      audioUrl = await generateVoiceFromText(spokenText, filename, payload.voiceName);
      ttsProvider = 'gemini';
    }

    // Whisper API で実際の音声波形からテロップの実測タイムスタンプを算出
    let subtitleTimings = null;
    let timingAlignedBy = 'fallback';
    if (audioBuffer && Array.isArray(payload.subtitleSegments) && payload.subtitleSegments.length > 0) {
      const aligned = await alignSubtitlesWithWhisper(audioBuffer, payload.subtitleSegments, segmentReadings, language, audioContentType);
      if (aligned && Array.isArray(aligned.timings) && aligned.timings.length === payload.subtitleSegments.length) {
        subtitleTimings = aligned.timings;
        timingAlignedBy = aligned.alignedBy;
      }
    }

    // submissionIdがある場合はFirestoreの該当ドキュメントを更新
    if (payload.submissionId) {
      const db = getDb();
      const docRef = db.collection('submissions').doc(payload.submissionId);
      const doc = await docRef.get();
      if (doc.exists) {
        await docRef.update({
          voiceUrl: audioUrl,
          voiceName: payload.voiceName,
          // チャンネル個別の設定にも反映
          'channelSettings.instagram.voiceUrl': audioUrl
        });
      }
    }

    return ok({
      ok: true,
      audioUrl,
      audioDataUrl,
      ttsProvider,
      spokenText,
      segmentReadings,
      subtitleTimings,
      timingAlignedBy,
      readingResolvedBy: resolvedBy,
      checkedReadings,
      remainingKanjiCount
    });
  } catch (error) {
    console.error('Error generating voice:', error);
    if (error.name === 'ZodError') {
      return badRequest(error.issues.map(issue => issue.message).join(', '));
    }
    return json(500, { error: error.message || 'Failed to generate voice' });
  }
};
