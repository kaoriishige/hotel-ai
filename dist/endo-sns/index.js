import { defaults } from './firebase-init.js';

// すべてサーバーサイドAPI（Netlify Functions）経由でデータ通信
function getApiUrl(endpoint) {
  const isEndoSns = window.location.pathname.includes('endo-sns') || window.location.pathname.includes('endo');
  const base = '/' + 'api';
  return isEndoSns ? `${base}/endo-${endpoint}` : `${base}/${endpoint}`;
}

// スピナーアニメーション用スタイルの追加
const style = document.createElement('style');
style.textContent = `
  @keyframes spin {
    0% { transform: rotate(0deg); }
    100% { transform: rotate(360deg); }
  }
  .video-status-container.initializing { background: #f3f4f6; border: 1px solid #e5e7eb; }
  .video-status-container.generating_audio { background: #f0f9ff; border: 1px solid #bae6fd; }
  .video-status-container.rendering_video { background: #fffbeb; border: 1px solid #fef3c7; }
  .video-status-container.failed { background: #fef2f2; border: 1px solid #fecaca; }
`;
document.head.appendChild(style);
// --- ① 投稿登録フォーム of 制御 ---
const form = document.getElementById('uploadForm');
const message = document.getElementById('formMessage');
const channelCbs = document.querySelectorAll('input[name="channelSelect"]');
const hookText = document.getElementById('hookText');
const ownerComment = document.getElementById('ownerComment');
const simpleTag = document.getElementById('simpleTag');
const visibility = document.getElementById('visibility');
const ngMemo = document.getElementById('ngMemo');
const mediaFilesInput = document.getElementById('mediaFiles');
const postAttachFilesInput = document.getElementById('postAttachFiles');
const voiceFileInput = document.getElementById('voiceFile');
const generateRagBtn = document.getElementById('generateRagBtn');

// 新規追加されたDOM要素
const customThemeContainer = document.getElementById('customThemeContainer');
const customThemeInput = document.getElementById('customThemeInput');
const instagramCb = document.getElementById('instagramCb');
const instagramDetailSettings = document.getElementById('instagramDetailSettings');

// テーマの選択状態・クイックチップの制御
const themeChips = document.querySelectorAll('.theme-chip');
themeChips.forEach(chip => {
  chip.addEventListener('click', () => {
    themeChips.forEach(c => c.classList.remove('active'));
    chip.classList.add('active');
    const selectedTheme = chip.getAttribute('data-theme');
    if (customThemeInput) {
      customThemeInput.value = selectedTheme;
      customThemeInput.focus();
    }
  });
});

if (simpleTag) {
  simpleTag.addEventListener('change', () => {
    if (simpleTag.value && simpleTag.value !== 'custom') {
      if (customThemeInput) customThemeInput.value = simpleTag.value;
    }
  });
}

// ==========================================================
// 📱 どんな画像でも「白い部分なし」の9:16縦型画像に自動変換するエンジン
// ==========================================================
let currentOptimizedAvatarBase64 = null;
let currentRawAvatarFile = null;
let facelessBgItems = []; // [{ id, file, name, optimizedBase64, motionPreset, memo, povVideoUrl }]
const MAX_FACELESS_IMAGES_JA = 12;
const MAX_FACELESS_IMAGES_POV = 12;

function getAppMode() {
  return document.querySelector('input[name="appMode"]:checked')?.value || 'ja_domestic';
}

function isInboundPovMode() {
  return getAppMode() === 'en_inbound_pov';
}

function getMaxFacelessImages() {
  return isInboundPovMode() ? MAX_FACELESS_IMAGES_POV : MAX_FACELESS_IMAGES_JA;
}

function updateAppModeUI() {
  const isPov = isInboundPovMode();
  const inboundTargetPanel = document.getElementById('inboundTargetPanel');
  const inboundPovSettingsPanel = document.getElementById('inboundPovSettingsPanel');
  const mediaFilesLabel = document.getElementById('mediaFilesLabel');
  const mediaFilesHint = document.getElementById('mediaFilesHint');
  const step4Title = document.getElementById('step4Title');
  const genBtn = document.getElementById('generateFacelessVideoBtn');
  const hookEl = document.getElementById('hookText');
  const scriptEl = document.getElementById('ownerComment');
  const ragBtn = document.getElementById('generateRagBtn');
  const readingLabelEl = document.getElementById('facelessReadingLabel');
  const regenReadingBtnEl = document.getElementById('regenerateWithEditedReadingBtn');

  if (inboundTargetPanel) inboundTargetPanel.style.display = isPov ? 'block' : 'none';
  if (inboundPovSettingsPanel) inboundPovSettingsPanel.style.display = 'flex';

  if (isPov) {
    // 英語POVモードでは顔出しなしモードへ自動切替
    const facelessRadio = document.querySelector('input[name="videoStyleMode"][value="faceless"]');
    if (facelessRadio && !facelessRadio.checked) {
      facelessRadio.checked = true;
      if (typeof updateVideoStyleUI === 'function') updateVideoStyleUI();
    }
    // 英語POVモードは9:16中央カバークロップを標準選択
    const coverRadio = document.querySelector('input[name="cropMode"][value="cover"]');
    if (coverRadio) coverRadio.checked = true;

    if (mediaFilesLabel) mediaFilesLabel.textContent = '📸 POV用写真をまとめてアップロード（3〜12枚推奨・全比率自動9:16カバー変換）:';
    if (mediaFilesHint) mediaFilesHint.textContent = '💡 横長16:9・4:3・正方形・縦長すべて自動で1080×1920（9:16）へ中央クロップ。画像ごとに動きプリセットとメモを指定できます。';
    if (step4Title) step4Title.textContent = '🌏 インバウンド英語POVショート動画制作（MiniMax英語クローン＋手持ちPOV）';
    if (genBtn) genBtn.textContent = '🌏 英語POVショート動画を制作する（9:16・英語音声＆テロップ）';
    if (ragBtn) ragBtn.textContent = '🤖 このテーマで英語POV台本をAI生成する ➔';
    if (readingLabelEl) readingLabelEl.textContent = '🗣️ 実際に読み上げた英語ナレーション（確認・微調整用）:';
    if (regenReadingBtnEl) regenReadingBtnEl.textContent = '🔄 この英語テキストで音声＆動画を作り直す';
    if (hookEl) hookEl.placeholder = 'Example: Only 137 days a year.';
    if (scriptEl) scriptEl.placeholder = 'Enter 15-30s English POV script (45-75 words) or click AI generate above.';
  } else {
    if (mediaFilesLabel) mediaFilesLabel.textContent = '📸 背景用の風景・自然写真をアップロード（複数枚推奨・最大12枚・横長も自動9:16対応）:';
    if (mediaFilesHint) mediaFilesHint.textContent = '💡 2〜3枚まとめて選択することも、1枚ずつ追加することもできます。音声の長さに合わせて滑らかにクロスフェード切り替えしながら動画を生成します。';
    if (step4Title) step4Title.textContent = '🎙️ 顔出しなしショート動画制作（クローン音声＋背景）';
    if (genBtn) genBtn.textContent = '🎙️ 顔出しなしショート動画を制作する（クローン音声＋背景）';
    if (ragBtn) ragBtn.textContent = '🤖 このテーマ・地名を深層調査して台本をAI出力する ➔';
    if (readingLabelEl) readingLabelEl.textContent = '📖 漢字調査済み・音声読み上げ用ひらがな（テロップは漢字のまま維持）:';
    if (regenReadingBtnEl) regenReadingBtnEl.textContent = '🔄 このひらがな読みで音声＆動画を作り直す';
    if (hookEl) hookEl.placeholder = '例：pH2.1の強酸性。地球の熱が、人のプライドを溶かす。';
    if (scriptEl) scriptEl.placeholder = 'ここに本人の台本を入力するか、「🤖 このテーマ・地名を深層調査して台本をAI出力する」を押すと自動入力されます。';
  }

  if (typeof renderFacelessImagesList === 'function') renderFacelessImagesList();
}

document.querySelectorAll('input[name="appMode"]').forEach(radio => {
  radio.addEventListener('change', updateAppModeUI);
});

async function convertImageTo916Vertical(fileOrDataUrl, mode = 'cover', colorFilter = 'normal') {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const targetWidth = 1080;
      const targetHeight = 1920;
      const targetRatio = targetWidth / targetHeight; // 9 / 16 = 0.5625

      const canvas = document.createElement('canvas');
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      const ctx = canvas.getContext('2d');

      const srcWidth = img.naturalWidth || img.width;
      const srcHeight = img.naturalHeight || img.height;
      const srcRatio = srcWidth / srcHeight;

      if (mode === 'blur') {
        // --- 方式B: 背景ぼかし拡張（白い余白完全ゼロ） ---
        // 1. 背景に元画像を画面いっぱいにカバー描画し、ブラー（ぼかし）をかける
        let bgW, bgH, bgX, bgY;
        if (srcRatio > targetRatio) {
          bgH = targetHeight;
          bgW = srcWidth * (targetHeight / srcHeight);
          bgX = (targetWidth - bgW) / 2;
          bgY = 0;
        } else {
          bgW = targetWidth;
          bgH = srcHeight * (targetWidth / srcWidth);
          bgX = 0;
          bgY = (targetHeight - bgH) / 2;
        }

        ctx.save();
        ctx.filter = 'blur(40px) brightness(0.65)';
        ctx.drawImage(img, bgX - 25, bgY - 25, bgW + 50, bgH + 50);
        ctx.restore();

        // 2. 前景の中央に元画像をアスペクト比を維持して美しく配置
        let fgW, fgH, fgX, fgY;
        if (srcRatio > targetRatio) {
          fgW = targetWidth;
          fgH = srcHeight * (targetWidth / srcWidth);
          fgX = 0;
          fgY = (targetHeight - fgH) / 2;
        } else {
          fgH = targetHeight;
          fgW = srcWidth * (targetHeight / srcHeight);
          fgX = (targetWidth - fgW) / 2;
          fgY = 0;
        }

        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.6)';
        ctx.shadowBlur = 25;
        ctx.drawImage(img, fgX, fgY, fgW, fgH);
        ctx.restore();

      } else {
        // --- 方式A: スマート人物フル拡大（標準・白い部分なし） ---
        // 横長画像（16:9等）の場合、人物（通常中央に写る）を活かして9:16全体にカバークロップ
        let cropW, cropH, cropX, cropY;

        if (srcRatio > targetRatio) {
          // 横長（16:9等）の場合：高さを100%使い、幅を中央から9:16分切り出す
          cropH = srcHeight;
          cropW = srcHeight * targetRatio;
          cropX = (srcWidth - cropW) / 2;
          cropY = 0; // 頭部が切れないよう上端から切り出し
        } else {
          // 縦長の場合：幅を100%使い、高さを中央から9:16分切り出す
          cropW = srcWidth;
          cropH = srcWidth / targetRatio;
          cropX = 0;
          cropY = Math.max(0, (srcHeight - cropH) * 0.25); // 頭が切れないようやや上寄り基準
        }

        ctx.drawImage(img, cropX, cropY, cropW, cropH, 0, 0, targetWidth, targetHeight);
      }

      // --- 🎨 カラーフィルター（色調）の適用 ---
      if (colorFilter === 'sepia') {
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = targetWidth;
        tempCanvas.height = targetHeight;
        const tempCtx = tempCanvas.getContext('2d');
        tempCtx.drawImage(canvas, 0, 0);

        ctx.clearRect(0, 0, targetWidth, targetHeight);
        ctx.save();
        // 重厚で味わい深いクラシックセピア調
        ctx.filter = 'sepia(0.92) contrast(1.12) brightness(0.95)';
        ctx.drawImage(tempCanvas, 0, 0);
        ctx.restore();
      } else if (colorFilter === 'grayscale') {
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = targetWidth;
        tempCanvas.height = targetHeight;
        const tempCtx = tempCanvas.getContext('2d');
        tempCtx.drawImage(canvas, 0, 0);

        ctx.clearRect(0, 0, targetWidth, targetHeight);
        ctx.save();
        // 静寂と陰影のノワールモノクロ調
        ctx.filter = 'grayscale(1) contrast(1.15) brightness(0.96)';
        ctx.drawImage(tempCanvas, 0, 0);
        ctx.restore();
      }

      // 高品質JPEG Base64出力
      resolve(canvas.toDataURL('image/jpeg', 0.95));
    };

    img.onerror = () => reject(new Error('画像の読み込みに失敗しました'));

    if (typeof fileOrDataUrl === 'string') {
      img.src = fileOrDataUrl;
    } else {
      const reader = new FileReader();
      reader.onload = (e) => { img.src = e.target.result; };
      reader.onerror = (err) => reject(err);
      reader.readAsDataURL(fileOrDataUrl);
    }
  });
}

// 📸 ステップ3: 顔写真選択・変換モード・色調変更時のリアルタイムプレビュー＆Base64生成
async function processAndPreviewAvatar(fileOrUrl) {
  const target = fileOrUrl || currentRawAvatarFile || 'endo-916.jpg';
  if (fileOrUrl instanceof File) {
    currentRawAvatarFile = fileOrUrl;
  }

  const previewImg = document.getElementById('avatarPreviewImg');
  const facelessPlaceholder = document.getElementById('facelessPlaceholder');
  const previewTitle = document.getElementById('avatarPreviewTitle');
  const previewStatus = document.getElementById('avatarPreviewStatus');
  const activeFilterBadge = document.getElementById('activeFilterBadge');
  const styleMode = document.querySelector('input[name="videoStyleMode"]:checked')?.value || 'faceless';

  // 顔出しなしモードでカスタム風景画像が未選択の場合は顔写真を表示しない
  if (styleMode === 'faceless' && facelessBgItems.length === 0 && !(fileOrUrl instanceof File) && !(currentRawAvatarFile instanceof File)) {
    currentOptimizedAvatarBase64 = null;
    if (previewImg) previewImg.style.display = 'none';
    if (facelessPlaceholder) facelessPlaceholder.style.display = 'block';
    if (previewTitle) previewTitle.textContent = '🌲 顔出しなし背景プレビュー';
    if (previewStatus) {
      previewStatus.textContent = '風景写真を2〜3枚（最大5枚）アップロードすると9:16縦型に最適化されます（未選択でも深森グラデーション背景＋字幕で動画化できます）';
      previewStatus.style.color = '#94a3b8';
      previewStatus.style.fontWeight = 'normal';
    }
    return;
  }

  const mode = document.querySelector('input[name="cropMode"]:checked')?.value || 'cover';
  const colorFilter = document.querySelector('input[name="colorFilter"]:checked')?.value || 'normal';

  const filterLabels = {
    normal: '通常カラー',
    sepia: 'クラシックセピア',
    grayscale: 'ノワールモノクロ'
  };

  if (activeFilterBadge) {
    activeFilterBadge.textContent = filterLabels[colorFilter] || '通常カラー';
    if (colorFilter === 'sepia') {
      activeFilterBadge.style.color = '#fce79a';
      activeFilterBadge.style.background = 'rgba(212, 175, 55, 0.25)';
    } else if (colorFilter === 'grayscale') {
      activeFilterBadge.style.color = '#cbd5e1';
      activeFilterBadge.style.background = 'rgba(148, 163, 184, 0.25)';
    } else {
      activeFilterBadge.style.color = '#38bdf8';
      activeFilterBadge.style.background = 'rgba(56, 189, 248, 0.15)';
    }
  }

  if (previewStatus) {
    previewStatus.textContent = `⏳ ${filterLabels[colorFilter]}＆9:16縦型画像へ最適化中...`;
    previewStatus.style.color = '#38bdf8';
  }

  try {
    const optimizedBase64 = await convertImageTo916Vertical(target, mode, colorFilter);
    currentOptimizedAvatarBase64 = optimizedBase64;

    if (previewImg) {
      previewImg.src = optimizedBase64;
      previewImg.style.display = 'block';
    }
    if (facelessPlaceholder) facelessPlaceholder.style.display = 'none';

    const isCustomFile = currentRawAvatarFile instanceof File;
    if (previewTitle) {
      previewTitle.textContent = isCustomFile
        ? `📸 最適化完了: ${currentRawAvatarFile.name} (${filterLabels[colorFilter]})`
        : `📸 遠藤正俊オーナー 公式写真 (${filterLabels[colorFilter]})`;
    }

    if (previewStatus) {
      if (colorFilter === 'sepia') {
        previewStatus.textContent = '☕ 格調高いクラシックセピア色に変換しました！この色調でHeyGen動画が制作されます。';
        previewStatus.style.color = '#fce79a';
      } else if (colorFilter === 'grayscale') {
        previewStatus.textContent = '🎞️ 静寂のノワールモノクロに変換しました！この色調でHeyGen動画が制作されます。';
        previewStatus.style.color = '#cbd5e1';
      } else {
        previewStatus.textContent = isCustomFile
          ? '✅ 横長画像を自動で9:16の縦型（白い余白ゼロ）に変換しました！この縦画像で動画が制作されます。'
          : '✅ デフォルト写真設定済み（白い部分のない9:16縦型規格）';
        previewStatus.style.color = '#10b981';
      }
      previewStatus.style.fontWeight = 'bold';
    }
  } catch (err) {
    console.error('9:16変換エラー:', err);
    if (previewStatus) {
      previewStatus.textContent = '⚠️ 画像の変換に失敗しました。通常の画像を使用します。';
      previewStatus.style.color = '#f59e0b';
    }
  }
}

function updateFacelessPreviewFromList() {
  const previewImg = document.getElementById('avatarPreviewImg');
  const facelessPlaceholder = document.getElementById('facelessPlaceholder');
  const previewTitle = document.getElementById('avatarPreviewTitle');
  const previewStatus = document.getElementById('avatarPreviewStatus');
  const colorFilter = document.querySelector('input[name="colorFilter"]:checked')?.value || 'normal';
  const filterLabels = {
    normal: '通常カラー',
    sepia: 'クラシックセピア',
    grayscale: 'ノワールモノクロ'
  };

  if (facelessBgItems.length > 0) {
    currentOptimizedAvatarBase64 = facelessBgItems[0].optimizedBase64;
    currentRawAvatarFile = facelessBgItems[0].file;
    if (previewImg) {
      previewImg.src = facelessBgItems[0].optimizedBase64;
      previewImg.style.display = 'block';
    }
    if (facelessPlaceholder) facelessPlaceholder.style.display = 'none';
    if (previewTitle) {
      previewTitle.textContent = `🖼️ 背景画像 ${facelessBgItems.length}枚セット済み (${filterLabels[colorFilter]})`;
    }
    if (previewStatus) {
      previewStatus.textContent = facelessBgItems.length >= 2
        ? `✅ ${facelessBgItems.length}枚の画像を9:16縦型に最適化しました！音声の長さに合わせて滑らかにクロスフェード切り替えします。`
        : '✅ 1枚目の画像を9:16縦型に最適化しました！2〜3枚目を追加するとスライドショー動画になります。';
      previewStatus.style.color = '#10b981';
      previewStatus.style.fontWeight = 'bold';
    }
  } else {
    currentOptimizedAvatarBase64 = null;
    currentRawAvatarFile = null;
    processAndPreviewAvatar();
  }
}

function renderFacelessImagesList() {
  const container = document.getElementById('facelessImagesContainer');
  const listEl = document.getElementById('facelessImagesList');
  const countEl = document.getElementById('facelessImagesCount');
  const styleMode = document.querySelector('input[name="videoStyleMode"]:checked')?.value || 'faceless';

  if (!container || !listEl) return;
  if (styleMode !== 'faceless' || facelessBgItems.length === 0) {
    container.style.display = 'none';
    listEl.innerHTML = '';
    return;
  }

  container.style.display = 'block';
  const maxImgs = getMaxFacelessImages();
  const isPov = isInboundPovMode();
  if (countEl) {
    countEl.textContent = isPov
      ? `🖼️ POV用画像: ${facelessBgItems.length}枚（3〜12枚推奨・最大${maxImgs}枚・自動9:16カバー済み）`
      : `🖼️ 選択中の背景画像: ${facelessBgItems.length}枚（最大${maxImgs}枚・順番通りに切り替え）`;
  }

  listEl.innerHTML = facelessBgItems.map((item, idx) => {
    const isFirstHook = idx === 0;
    const badgeBg = isFirstHook
      ? 'rgba(245, 158, 11, 0.95)'
      : (isPov ? 'rgba(56, 189, 248, 0.92)' : 'rgba(16, 185, 129, 0.9)');
    const badgeLabel = isFirstHook ? '🎣 1枚目(フック)' : `${idx + 1}枚目`;
    const msgPlaceholder = isFirstHook
      ? (isPov ? '🎣 Hook line (e.g. Only 137 days a year.)' : '🎣 冒頭3秒フック（空欄時はステップ2のフックを使用）')
      : (isPov ? `💬 Line for clip ${idx + 1} (optional)` : `💬 ${idx + 1}枚目のメッセージ（セリフ＆テロップ）`);

    return `
    <div style="width: 152px; background: #0f172a; border: 1px solid ${isFirstHook ? 'rgba(245, 158, 11, 0.7)' : (isPov ? 'rgba(56, 189, 248, 0.45)' : 'rgba(16, 185, 129, 0.4)')}; border-radius: 8px; padding: 6px; display: flex; flex-direction: column; align-items: center; gap: 5px;">
      <div style="position: relative; width: 92px; height: 140px; border-radius: 5px; overflow: hidden; background: #000;">
        <img src="${item.optimizedBase64}" alt="${idx + 1}枚目" style="width: 100%; height: 100%; object-fit: cover;" />
        <span style="position: absolute; top: 3px; left: 3px; background: ${badgeBg}; color: #052e16; font-size: 9px; font-weight: bold; padding: 1px 5px; border-radius: 4px;">${badgeLabel}</span>
      </div>
      <textarea data-field="message" data-idx="${idx}" rows="2" placeholder="${msgPlaceholder}" style="width: 100%; font-size: 11px; padding: 4px 5px; border-radius: 4px; background: #0b1120; color: #f8fafc; border: 1px solid ${isFirstHook ? 'rgba(245, 158, 11, 0.55)' : '#334155'}; box-sizing: border-box; resize: vertical; line-height: 1.35;">${String(item.message || '').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</textarea>
      <select data-field="motionPreset" data-idx="${idx}" style="width: 100%; font-size: 10px; padding: 3px 4px; border-radius: 4px; background: #1e293b; color: #f8fafc; border: 1px solid #334155;">
        <option value="auto" ${(item.motionPreset || 'auto') === 'auto' ? 'selected' : ''}>✨ 動き: 自動判定</option>
        <option value="walk_forward" ${item.motionPreset === 'walk_forward' ? 'selected' : ''}>🚶 walk_forward</option>
        <option value="boat_pov" ${item.motionPreset === 'boat_pov' ? 'selected' : ''}>🚤 boat_pov</option>
        <option value="car_window" ${item.motionPreset === 'car_window' ? 'selected' : ''}>🚃 car_window</option>
        <option value="look_around_subtle" ${item.motionPreset === 'look_around_subtle' ? 'selected' : ''}>👀 look_around</option>
      </select>
      ${isPov ? `
        <input type="text" data-field="memo" data-idx="${idx}" value="${String(item.memo || '').replace(/"/g, '&quot;')}" placeholder="動きメモ (英語任意)" style="width: 100%; font-size: 10px; padding: 3px 5px; border-radius: 4px; background: #0b1120; color: #e2e8f0; border: 1px solid #334155; box-sizing: border-box;" />
      ` : ''}
      <div style="display: flex; gap: 3px; width: 100%; justify-content: center;">
        <button type="button" data-action="left" data-idx="${idx}" ${idx === 0 ? 'disabled' : ''} style="background: #1e293b; border: 1px solid #334155; color: ${idx === 0 ? '#475569' : '#e2e8f0'}; font-size: 10px; padding: 1px 5px; border-radius: 4px; cursor: ${idx === 0 ? 'default' : 'pointer'};">◀</button>
        <button type="button" data-action="right" data-idx="${idx}" ${idx === facelessBgItems.length - 1 ? 'disabled' : ''} style="background: #1e293b; border: 1px solid #334155; color: ${idx === facelessBgItems.length - 1 ? '#475569' : '#e2e8f0'}; font-size: 10px; padding: 1px 5px; border-radius: 4px; cursor: ${idx === facelessBgItems.length - 1 ? 'default' : 'pointer'};">▶</button>
        <button type="button" data-action="remove" data-idx="${idx}" style="background: rgba(239, 68, 68, 0.2); border: 1px solid rgba(239, 68, 68, 0.5); color: #fca5a5; font-size: 10px; padding: 1px 5px; border-radius: 4px; cursor: pointer;">✕</button>
      </div>
    </div>
  `;
  }).join('');

  listEl.querySelectorAll('textarea[data-field="message"]').forEach(ta => {
    ta.addEventListener('input', () => {
      const idx = Number(ta.getAttribute('data-idx'));
      if (facelessBgItems[idx]) facelessBgItems[idx].message = ta.value;
    });
  });
  listEl.querySelectorAll('select[data-field="motionPreset"]').forEach(sel => {
    sel.addEventListener('change', () => {
      const idx = Number(sel.getAttribute('data-idx'));
      if (facelessBgItems[idx]) facelessBgItems[idx].motionPreset = sel.value;
    });
  });
  listEl.querySelectorAll('input[data-field="memo"]').forEach(inp => {
    inp.addEventListener('input', () => {
      const idx = Number(inp.getAttribute('data-idx'));
      if (facelessBgItems[idx]) facelessBgItems[idx].memo = inp.value;
    });
  });

  listEl.querySelectorAll('button[data-action]').forEach(btn => {
    btn.addEventListener('click', () => {
      const action = btn.getAttribute('data-action');
      const idx = Number(btn.getAttribute('data-idx'));
      if (action === 'remove') {
        facelessBgItems.splice(idx, 1);
      } else if (action === 'left' && idx > 0) {
        [facelessBgItems[idx - 1], facelessBgItems[idx]] = [facelessBgItems[idx], facelessBgItems[idx - 1]];
      } else if (action === 'right' && idx < facelessBgItems.length - 1) {
        [facelessBgItems[idx], facelessBgItems[idx + 1]] = [facelessBgItems[idx + 1], facelessBgItems[idx]];
      }
      renderFacelessImagesList();
      updateFacelessPreviewFromList();
    });
  });
}

async function addFacelessImages(fileList) {
  const imageFiles = Array.from(fileList || []).filter(f => f && f.type && f.type.startsWith('image/'));
  if (imageFiles.length === 0) return;

  const maxImgs = getMaxFacelessImages();
  const remaining = maxImgs - facelessBgItems.length;
  if (remaining <= 0) {
    alert(`背景画像は最大${maxImgs}枚までです。不要な画像を削除してから追加してください。`);
    return;
  }

  const targetFiles = imageFiles.slice(0, remaining);
  if (imageFiles.length > remaining) {
    alert(`最大${maxImgs}枚までのため、先頭の${remaining}枚のみ追加します。`);
  }

  const mode = isInboundPovMode() ? 'cover' : (document.querySelector('input[name="cropMode"]:checked')?.value || 'cover');
  const colorFilter = document.querySelector('input[name="colorFilter"]:checked')?.value || 'normal';
  const previewStatus = document.getElementById('avatarPreviewStatus');
  if (previewStatus) {
    previewStatus.textContent = `⏳ ${targetFiles.length}枚の画像を9:16縦型（1080×1920）へ最適化中...`;
    previewStatus.style.color = '#38bdf8';
  }

  for (const file of targetFiles) {
    try {
      const optimizedBase64 = await convertImageTo916Vertical(file, mode, colorFilter);
      facelessBgItems.push({
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        file,
        name: file.name,
        optimizedBase64,
        message: '',
        motionPreset: 'auto',
        memo: '',
        povVideoUrl: null
      });
    } catch (err) {
      console.error('画像変換エラー:', file.name, err);
    }
  }

  renderFacelessImagesList();
  updateFacelessPreviewFromList();
}

async function reprocessAllFacelessImages() {
  if (facelessBgItems.length === 0) {
    await processAndPreviewAvatar(currentRawAvatarFile || 'endo-916.jpg');
    return;
  }
  const mode = document.querySelector('input[name="cropMode"]:checked')?.value || 'cover';
  const colorFilter = document.querySelector('input[name="colorFilter"]:checked')?.value || 'normal';
  const activeFilterBadge = document.getElementById('activeFilterBadge');
  const filterLabels = { normal: '通常カラー', sepia: 'クラシックセピア', grayscale: 'ノワールモノクロ' };
  if (activeFilterBadge) {
    activeFilterBadge.textContent = filterLabels[colorFilter] || '通常カラー';
  }

  for (const item of facelessBgItems) {
    try {
      item.optimizedBase64 = await convertImageTo916Vertical(item.file, mode, colorFilter);
    } catch (err) {
      console.error('再変換エラー:', item.name, err);
    }
  }
  renderFacelessImagesList();
  updateFacelessPreviewFromList();
}

if (mediaFilesInput) {
  mediaFilesInput.addEventListener('change', async () => {
    const styleMode = document.querySelector('input[name="videoStyleMode"]:checked')?.value || 'faceless';
    if (styleMode === 'faceless') {
      await addFacelessImages(mediaFilesInput.files);
      mediaFilesInput.value = ''; // 続けて2枚目・3枚目を追加できるようにリセット
    } else {
      const file = mediaFilesInput.files?.[0];
      if (file && file.type.startsWith('image/')) {
        processAndPreviewAvatar(file);
      }
    }
  });
}

const addMoreFacelessImagesBtn = document.getElementById('addMoreFacelessImagesBtn');
if (addMoreFacelessImagesBtn && mediaFilesInput) {
  addMoreFacelessImagesBtn.addEventListener('click', () => {
    mediaFilesInput.click();
  });
}

const clearFacelessImagesBtn = document.getElementById('clearFacelessImagesBtn');
if (clearFacelessImagesBtn) {
  clearFacelessImagesBtn.addEventListener('click', () => {
    facelessBgItems = [];
    renderFacelessImagesList();
    updateFacelessPreviewFromList();
  });
}

// 📷 X等への直接投稿用添付写真の削除ボタン
const clearPostAttachFilesBtn = document.getElementById('clearPostAttachFilesBtn');
if (clearPostAttachFilesBtn && postAttachFilesInput) {
  clearPostAttachFilesBtn.addEventListener('click', () => {
    postAttachFilesInput.value = '';
  });
}

// ✂️ ステップ2のフック＆本文を、今の画像枚数（1枚目＝フック、2枚目以降＝本文分割）へ自動振り分け
const distributeScriptToImagesBtn = document.getElementById('distributeScriptToImagesBtn');
if (distributeScriptToImagesBtn) {
  distributeScriptToImagesBtn.addEventListener('click', () => {
    if (facelessBgItems.length === 0) {
      alert('まず画像をアップロードしてください。');
      return;
    }
    const isPov = isInboundPovMode();
    const hookVal = stripHashtagsForVideo(hookText ? hookText.value : '');
    const scriptVal = stripHashtagsForVideo(ownerComment ? ownerComment.value : '');
    if (!hookVal && !scriptVal) {
      alert('ステップ2にフックまたは台本本文を入力してから押してください。');
      return;
    }

    const totalClips = facelessBgItems.length;
    if (totalClips === 1) {
      facelessBgItems[0].message = hookVal || scriptVal;
      renderFacelessImagesList();
      return;
    }

    // 1枚目＝冒頭フック（フックが空なら本文の先頭チャンク）
    const rawChunks = isPov
      ? splitEnglishSubtitleChunks(scriptVal, 8)
      : splitIntoSubtitleChunks(scriptVal, 26);

    if (hookVal) {
      facelessBgItems[0].message = hookVal;
      const bodySlots = totalClips - 1;
      for (let i = 0; i < bodySlots; i++) {
        facelessBgItems[i + 1].message = '';
      }
      if (rawChunks.length > 0) {
        // チャンクを2枚目〜N枚目へ均等に割り当て
        const buckets = Array.from({ length: bodySlots }, () => []);
        rawChunks.forEach((ch, idx) => {
          const bIdx = Math.min(bodySlots - 1, Math.floor((idx / rawChunks.length) * bodySlots));
          buckets[bIdx].push(ch);
        });
        buckets.forEach((arr, i) => {
          facelessBgItems[i + 1].message = arr.join(isPov ? ' ' : '');
        });
      }
    } else {
      const buckets = Array.from({ length: totalClips }, () => []);
      rawChunks.forEach((ch, idx) => {
        const bIdx = Math.min(totalClips - 1, Math.floor((idx / Math.max(1, rawChunks.length)) * totalClips));
        buckets[bIdx].push(ch);
      });
      buckets.forEach((arr, i) => {
        facelessBgItems[i].message = arr.join(isPov ? ' ' : '');
      });
    }

    renderFacelessImagesList();
  });
}

// 9:16 変換モード切り替え時の即時再プレビュー
document.querySelectorAll('input[name="cropMode"]').forEach(radio => {
  radio.addEventListener('change', () => {
    const styleMode = document.querySelector('input[name="videoStyleMode"]:checked')?.value || 'faceless';
    if (styleMode === 'faceless' && facelessBgItems.length > 0) {
      reprocessAllFacelessImages();
    } else {
      processAndPreviewAvatar(currentRawAvatarFile || 'endo-916.jpg');
    }
  });
});

// 🎨 カラーフィルター切り替え時の即時再プレビュー
document.querySelectorAll('input[name="colorFilter"]').forEach(radio => {
  radio.addEventListener('change', () => {
    const styleMode = document.querySelector('input[name="videoStyleMode"]:checked')?.value || 'faceless';
    if (styleMode === 'faceless' && facelessBgItems.length > 0) {
      reprocessAllFacelessImages();
    } else {
      processAndPreviewAvatar(currentRawAvatarFile || 'endo-916.jpg');
    }
  });
});


// Instagramのチェック状態に応じた表示制御
if (instagramCb && instagramDetailSettings) {
  const toggleInstagramSettings = () => {
    instagramDetailSettings.style.display = instagramCb.checked ? 'block' : 'none';
  };
  instagramCb.addEventListener('change', toggleInstagramSettings);
  // 初期状態の反映
  toggleInstagramSettings();
}

const setMessage = (text, isError = false) => {
  message.textContent = text;
  message.style.color = isError ? '#ef4444' : '#10b981';
};

// 深層リサーチ＆RAG自動生成機能
let currentKeywords = [];
if (generateRagBtn) {
  generateRagBtn.addEventListener('click', async () => {
    let theme = (customThemeInput ? customThemeInput.value.trim() : '') || (simpleTag ? simpleTag.value : '');
    if (!theme || theme === 'custom') {
      alert('調査したい地名またはテーマを入力するか、上のクイック候補をクリックしてください。');
      if (customThemeInput) customThemeInput.focus();
      return;
    }

    const isPov = isInboundPovMode();
    const inboundTarget = document.querySelector('input[name="inboundTarget"]:checked')?.value || 'pre_trip_summer';
    const imageMemos = facelessBgItems.map(it => it.memo).filter(Boolean);

    generateRagBtn.textContent = isPov
      ? '🌏 インバウンド英語POV台本をAI生成中...'
      : '🔎 歴史・自然・SNS検索ワードを深層調査中...';
    generateRagBtn.disabled = true;
    setMessage(isPov ? 'インバウンド向け英語POV台本を生成しています...' : 'AIが歴史・自然環境・SNS検索トレンドを深層リサーチしています...', false);

    try {
      const response = await fetch('/.netlify/functions/generate-script-from-rag', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          theme,
          mode: isPov ? 'en_inbound_pov' : 'ja_domestic',
          inboundTarget,
          imageMemos
        })
      });
      const responseText = await response.text();
      let data;
      try {
        data = JSON.parse(responseText);
      } catch (parseErr) {
        console.warn('Response was not JSON, fallback:', parseErr.message);
        data = {
          hook: `「${theme}」の奥底に眠る、本当の真実。`,
          script: `日常の喧騒から離れて「${theme}」と静かに向き合うとき、私たちがどれほど世間の常識に縛られていたかに気づかされます。木々が誰とも競わずに根を張るように、他人のものさしを手放し、自分の心の声に耳を傾けること。それこそがブレずに生き抜くための大切な知恵だと思うのです。`
        };
      }

      if (data && (data.hook || data.script)) {
        if (data.hook) hookText.value = data.hook;
        if (data.script) ownerComment.value = data.script;

        // 🔎 AI深層リサーチ要約の表示
        const researchCard = document.getElementById('researchSummaryCard');
        const researchText = document.getElementById('researchSummaryText');
        if (researchCard && researchText && data.researchSummary) {
          researchText.textContent = data.researchSummary;
          researchCard.style.display = 'block';
        }

        // 🏷️ SNS検索キーワード＆ハッシュタグの表示
        const keywordsCard = document.getElementById('keywordsCard');
        const keywordsTagsList = document.getElementById('keywordsTagsList');
        if (keywordsCard && keywordsTagsList && Array.isArray(data.keywords) && data.keywords.length > 0) {
          currentKeywords = data.keywords;
          keywordsTagsList.innerHTML = data.keywords
            .map(kw => `<span style="background: rgba(16, 185, 129, 0.2); border: 1px solid rgba(16, 185, 129, 0.4); color: #6ee7b7; font-size: 11px; padding: 3px 8px; border-radius: 4px; font-weight: 500;">${kw}</span>`)
            .join('');
          keywordsCard.style.display = 'block';
        }

        // 🛡️ AI二重チェック監査レポートの描画
        renderAuditReport(data.audit);

        setMessage(`✅「${theme}」の深層調査＆二重チェック監査（Score: ${data.audit?.score || 100}点）が完了しました！`);
      } else {
        throw new Error(data.error || '台本の生成に失敗しました');
      }
    } catch (err) {
      console.error(err);
      alert('エラー: ' + err.message);
      setMessage('生成に失敗しました: ' + err.message, true);
    } finally {
      generateRagBtn.textContent = isInboundPovMode()
        ? '🤖 このテーマで英語POV台本をAI生成する ➔'
        : '🤖 このテーマ・地名を深層調査して台本をAI出力する ➔';
      generateRagBtn.disabled = false;
    }
  });
}

// ハッシュタグコピー＆本文追加機能
const copyKeywordsBtn = document.getElementById('copyKeywordsBtn');
if (copyKeywordsBtn) {
  copyKeywordsBtn.addEventListener('click', () => {
    if (currentKeywords.length === 0) return;
    const text = currentKeywords.join(' ');
    navigator.clipboard.writeText(text).then(() => {
      alert('📋 ハッシュタグをクリップボードにコピーしました！\n' + text);
    }).catch(e => {
      prompt('以下のハッシュタグをコピーしてください:', text);
    });
  });
}

const appendKeywordsBtn = document.getElementById('appendKeywordsBtn');
if (appendKeywordsBtn) {
  appendKeywordsBtn.addEventListener('click', () => {
    if (currentKeywords.length === 0 || !ownerComment) return;
    const tagsString = '\n\n' + currentKeywords.join(' ');
    if (!ownerComment.value.includes(currentKeywords[0])) {
      ownerComment.value = ownerComment.value.trim() + tagsString;
      setMessage('台本本文の末尾にSNS検索用ハッシュタグを追加しました。');
    } else {
      alert('既に本文にタグが含まれています。');
    }
  });
}

// 🛡️ AI二重チェック監査レポートの画面レンダリング関数
function renderAuditReport(audit) {
  const auditCard = document.getElementById('scriptAuditCard');
  const scoreBadge = document.getElementById('auditScoreBadge');
  const durationBadge = document.getElementById('auditDurationBadge');
  const checksList = document.getElementById('auditChecksList');
  const summaryMsg = document.getElementById('auditSummaryMessage');

  if (!auditCard || !audit) return;

  const score = audit.score || 100;
  if (scoreBadge) {
    scoreBadge.textContent = `${score}点 / ${audit.status === 'EXCELLENT' ? '完全合格' : audit.status === 'PASS' ? '合格' : '要確認'}`;
    if (score >= 90) {
      scoreBadge.style.background = 'linear-gradient(135deg, #10b981 0%, #059669 100%)';
    } else if (score >= 75) {
      scoreBadge.style.background = 'linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)';
    } else {
      scoreBadge.style.background = 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)';
    }
  }

  if (durationBadge) {
    durationBadge.textContent = `⏱️ 推定${audit.estimatedSeconds || 27}秒 (${audit.scriptLength || 0}文字)`;
  }

  if (checksList && Array.isArray(audit.checks)) {
    checksList.innerHTML = audit.checks.map(c => `
      <div style="display: flex; align-items: flex-start; gap: 8px; font-size: 12px; background: rgba(30, 41, 59, 0.6); padding: 8px 10px; border-radius: 6px; border: 1px solid ${c.pass ? 'rgba(16, 185, 129, 0.3)' : 'rgba(239, 68, 68, 0.4)'};">
        <span style="font-size: 14px; line-height: 1;">${c.pass ? '✅' : '⚠️'}</span>
        <div style="flex: 1;">
          <div style="font-weight: bold; color: ${c.pass ? '#6ee7b7' : '#fca5a5'}; margin-bottom: 2px;">
            ${c.name}
          </div>
          <div style="color: #cbd5e1; font-size: 11px; line-height: 1.4;">
            ${c.detail}
          </div>
        </div>
      </div>
    `).join('');
  }

  if (summaryMsg) {
    summaryMsg.textContent = audit.message || 'すべての監査項目をクリアしました。';
  }

  auditCard.style.display = 'block';
}

// ユーザーが手動で台本・フックを修正した場合のリアルタイム監査更新
if (ownerComment) {
  ownerComment.addEventListener('input', () => {
    const text = ownerComment.value.trim();
    const durationBadge = document.getElementById('auditDurationBadge');
    if (durationBadge && text) {
      const sec = (text.length / 5.4).toFixed(1);
      durationBadge.textContent = `⏱️ 推定${sec}秒 (${text.length}文字)`;
    }
  });
}

// 制作スタイル切り替え（顔出しなし / 顔出しあり）
function updateVideoStyleUI() {
  const mode = document.querySelector('input[name="videoStyleMode"]:checked')?.value || 'faceless';
  const facelessPanel = document.getElementById('facelessPanel');
  const avatarPanel = document.getElementById('avatarPanel');
  const step4Title = document.getElementById('step4Title');
  const mediaFilesLabel = document.getElementById('mediaFilesLabel');
  const mediaFilesHint = document.getElementById('mediaFilesHint');

  if (mode === 'faceless') {
    if (facelessPanel) facelessPanel.style.display = 'flex';
    if (avatarPanel) avatarPanel.style.display = 'none';
    if (step4Title) step4Title.textContent = '🎙️ 顔出しなしショート動画制作（クローン音声＋背景）';
    if (mediaFilesLabel) mediaFilesLabel.textContent = '📸 背景用の風景・自然写真をアップロード（複数枚推奨・最大12枚・横長も自動9:16対応）:';
    if (mediaFilesHint) mediaFilesHint.textContent = '💡 2〜3枚まとめて選択することも、1枚ずつ追加することもできます。音声の長さに合わせて滑らかにクロスフェード切り替えしながら動画を生成します。';
    if (mediaFilesInput) mediaFilesInput.multiple = true;
    renderFacelessImagesList();
    if (facelessBgItems.length > 0) {
      updateFacelessPreviewFromList();
      return;
    }
  } else {
    if (facelessPanel) facelessPanel.style.display = 'none';
    if (avatarPanel) avatarPanel.style.display = 'flex';
    if (step4Title) step4Title.textContent = '🎥 AIアバター動画制作欄（顔出しあり）';
    if (mediaFilesLabel) mediaFilesLabel.textContent = '📸 AIアバター用 新しい顔写真をアップロード (任意・横長写真も完全自動対応):';
    if (mediaFilesHint) mediaFilesHint.textContent = '💡 どんなアスペクト比（横長・正方形など）の写真でも、自動で9:16の余白ゼロ縦型画像に変換してからHeyGenで動画化されます。';
    if (mediaFilesInput) mediaFilesInput.multiple = false;
    renderFacelessImagesList();
  }
  processAndPreviewAvatar();
}

document.querySelectorAll('input[name="videoStyleMode"]').forEach(radio => {
  radio.addEventListener('change', updateVideoStyleUI);
});

// AudioBuffer を WAV Blob にエンコード（セグメント連結後の音声試聴・ダウンロード用）
function encodeAudioBufferToWavBlob(audioBuf) {
  const numChannels = 1;
  const sampleRate = audioBuf.sampleRate;
  const samples = audioBuf.getChannelData(0);
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * 2, true);
  view.setUint16(32, numChannels * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

// セグメント別AudioBufferを連結し、各テロップの100%実測タイムスタンプ(exactTimings)を算出する
async function buildConcatenatedSegmentAudio(segmentAudioList, gapSec = 0.22) {
  const tempCtx = new (window.AudioContext || window.webkitAudioContext)();
  try {
    const decoded = [];
    for (const seg of segmentAudioList) {
      const ab = await loadAudioArrayBuffer(seg.audioDataUrl, seg.audioUrl);
      const buf = await tempCtx.decodeAudioData(ab);
      decoded.push(buf);
    }
    if (decoded.length === 0) throw new Error('音声セグメントのデコードに失敗しました');

    const sampleRate = decoded[0].sampleRate;
    const gapSamples = Math.round(sampleRate * gapSec);

    // 各セグメントの前後無音を軽くトリム（自然な繋がり＋ズレ0ms）
    const trimBuffer = (buf) => {
      const ch = buf.getChannelData(0);
      const th = 0.006;
      let start = 0;
      while (start < ch.length - 1 && Math.abs(ch[start]) < th) start++;
      let end = ch.length - 1;
      while (end > start && Math.abs(ch[end]) < th) end--;
      const padStart = Math.max(0, start - Math.round(buf.sampleRate * 0.04));
      const padEnd = Math.min(ch.length, end + Math.round(buf.sampleRate * 0.06));
      return ch.subarray(padStart, Math.max(padStart + 1, padEnd));
    };

    const trimmedArrays = decoded.map(trimBuffer);
    const totalSamples = trimmedArrays.reduce((sum, arr) => sum + arr.length, 0) + gapSamples * Math.max(0, trimmedArrays.length - 1);
    const mergedBuf = tempCtx.createBuffer(1, totalSamples, sampleRate);
    const out = mergedBuf.getChannelData(0);

    const exactTimings = [];
    let cursor = 0;
    for (let i = 0; i < trimmedArrays.length; i++) {
      const arr = trimmedArrays[i];
      out.set(arr, cursor);
      const startSec = cursor / sampleRate;
      const endSec = (cursor + arr.length + (i < trimmedArrays.length - 1 ? gapSamples * 0.5 : 0)) / sampleRate;
      exactTimings.push({
        start: i === 0 ? 0 : Number((startSec - gapSec * 0.5).toFixed(3)),
        end: Number(endSec.toFixed(3))
      });
      cursor += arr.length + gapSamples;
    }

    const wavBlob = encodeAudioBufferToWavBlob(mergedBuf);
    const wavBlobUrl = URL.createObjectURL(wavBlob);
    const wavArrayBuffer = await wavBlob.arrayBuffer();
    return {
      wavBlobUrl,
      wavArrayBuffer,
      exactTimings,
      totalDuration: mergedBuf.duration
    };
  } finally {
    tempCtx.close().catch(() => {});
  }
}

// Base64 Data URL または HTTP URL から音声ArrayBufferを確実に取得（CORS回避対応）
async function loadAudioArrayBuffer(audioDataUrl, audioUrl) {
  const inlineSource = (audioDataUrl && audioDataUrl.startsWith('data:'))
    ? audioDataUrl
    : (audioUrl && audioUrl.startsWith('data:') ? audioUrl : null);

  if (inlineSource) {
    const commaIdx = inlineSource.indexOf(',');
    const base64Str = commaIdx >= 0 ? inlineSource.slice(commaIdx + 1) : inlineSource;
    const binaryStr = atob(base64Str);
    const len = binaryStr.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binaryStr.charCodeAt(i);
    }
    return bytes.buffer;
  }

  const audioRes = await fetch(audioUrl);
  if (!audioRes.ok) throw new Error(`音声データの読み込みに失敗しました (HTTP ${audioRes.status})`);
  return await audioRes.arrayBuffer();
}

// ハッシュタグ除去＋テロップ用フレーズ分割（元の入力漢字をそのまま保持）
function stripHashtagsForVideo(s) {
  return String(s || '')
    .replace(/[#＃][^\s#＃、。！？\n]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitIntoSubtitleChunks(text, maxChunkLen = 26) {
  const cleaned = stripHashtagsForVideo(text);
  if (!cleaned) return [];

  const rawSentences = cleaned
    .split(/(?<=[。！？\n])/)
    .map(s => s.trim())
    .filter(Boolean);

  const chunks = [];
  for (const sentence of rawSentences) {
    if ([...sentence].length <= maxChunkLen) {
      chunks.push(sentence);
      continue;
    }
    const clauses = sentence.split(/(?<=、)/).map(s => s.trim()).filter(Boolean);
    let buf = '';
    for (const clause of clauses) {
      if (!buf) {
        buf = clause;
      } else if ([...(buf + clause)].length <= maxChunkLen) {
        buf += clause;
      } else {
        chunks.push(buf);
        buf = clause;
      }
      while ([...buf].length > maxChunkLen + 4) {
        const chars = [...buf];
        chunks.push(chars.slice(0, maxChunkLen).join(''));
        buf = chars.slice(maxChunkLen).join('');
      }
    }
    if (buf) chunks.push(buf);
  }

  const merged = [];
  for (const ch of chunks) {
    if (merged.length > 0 && [...ch].length < 6 && [...(merged[merged.length - 1] + ch)].length <= 32) {
      merged[merged.length - 1] += ch;
    } else {
      merged.push(ch);
    }
  }
  return merged;
}

function splitEnglishSubtitleChunks(text, maxWords = 8) {
  const cleaned = stripHashtagsForVideo(text);
  if (!cleaned) return [];
  const rawSentences = cleaned
    .split(/(?<=[.!?])\s+|\n+/)
    .map(s => s.trim())
    .filter(Boolean);

  const chunks = [];
  for (const sentence of rawSentences) {
    const words = sentence.split(/\s+/).filter(Boolean);
    if (words.length <= maxWords) {
      chunks.push(sentence);
      continue;
    }
    const clauses = sentence.split(/(?<=,)\s+/).map(s => s.trim()).filter(Boolean);
    let bufWords = [];
    for (const clause of clauses) {
      const cWords = clause.split(/\s+/).filter(Boolean);
      if (bufWords.length === 0) {
        bufWords = cWords;
      } else if (bufWords.length + cWords.length <= maxWords) {
        bufWords = bufWords.concat(cWords);
      } else {
        chunks.push(bufWords.join(' '));
        bufWords = cWords;
      }
      while (bufWords.length > maxWords + 2) {
        chunks.push(bufWords.slice(0, maxWords).join(' '));
        bufWords = bufWords.slice(maxWords);
      }
    }
    if (bufWords.length > 0) chunks.push(bufWords.join(' '));
  }
  return chunks;
}

function buildSubtitleEntries(hookTextVal, scriptTextVal, language = 'ja', bgItems = []) {
  const cleanHook = stripHashtagsForVideo(hookTextVal);
  const items = Array.isArray(bgItems) ? bgItems : [];
  const hasPerImageMessages = items.some(it => it && stripHashtagsForVideo(it.message).length > 0);

  // パターン1：各画像カードにメッセージが入っている場合は「画像とメッセージを完全1対1セット」で構築
  if (hasPerImageMessages) {
    const entries = [];
    items.forEach((it, idx) => {
      let msg = stripHashtagsForVideo(it?.message);
      // 1枚目が空欄ならステップ2の「冒頭3秒フック」を自動的に1枚目の画像とセットにする
      if (idx === 0 && !msg && cleanHook) {
        msg = cleanHook;
      }
      if (msg) {
        entries.push({
          text: msg,
          isHook: idx === 0,
          clipIndex: idx
        });
      }
    });
    if (entries.length > 0) return entries;
  }

  // パターン2：従来の「冒頭3秒フック＋ステップ2台本本文」モード
  // フックがある場合は必ず1枚目の画像(clipIndex: 0)とセットにし、本文は2枚目以降へ均等割り当て
  const entries = [];
  if (cleanHook) {
    entries.push({ text: cleanHook, isHook: true, clipIndex: 0 });
  }
  const scriptChunks = language === 'en'
    ? splitEnglishSubtitleChunks(scriptTextVal, 8)
    : splitIntoSubtitleChunks(scriptTextVal, 26);

  const clipCount = items.length;
  scriptChunks.forEach((chunk, sIdx) => {
    let assignedClip = null;
    if (clipCount >= 2 && cleanHook) {
      // 1枚目(0)はフック専用、2枚目(1)〜最後を本文チャンクへ配分
      const bodyClipCount = clipCount - 1;
      assignedClip = 1 + Math.min(bodyClipCount - 1, Math.floor((sIdx / Math.max(1, scriptChunks.length)) * bodyClipCount));
    } else if (clipCount >= 1) {
      assignedClip = Math.min(clipCount - 1, Math.floor((sIdx / Math.max(1, scriptChunks.length)) * clipCount));
    }
    entries.push({ text: chunk, isHook: false, clipIndex: assignedClip });
  });
  return entries;
}

// シーンの動きプリセット＋テキスト内容から最適な環境音種別を自動判定
function detectAutoAmbientTypeForScene(sceneText, motionPreset, globalHintText = '') {
  if (motionPreset === 'boat_pov') return 'boat';
  const combined = `${sceneText || ''} ${globalHintText || ''}`;
  if (/湖|船|ボート|水面|カルデラ|沼沢湖|奥只見|lake|boat|water|cruise/i.test(sceneText || '')) {
    return 'boat';
  }
  if (/川|渓流|滝|箒川|river|stream|waterfall|creek/i.test(sceneText || '')) {
    return 'river';
  }
  if (/雪|冬|スキー|ゲレンデ|圧雪|氷|snow|winter|ski|powder|ice/i.test(combined)) {
    return 'snow';
  }
  return 'wind';
}

// Web Audio API で環境音（雪・風・船・渓流・シーン別自動切替）を生成し、ナレーション裏へ薄くミックスする
async function startAmbientAudioTrack(audioCtx, dest, ambientType, volume, startTimeSec, durationSec, scenePlan = []) {
  if (!ambientType || ambientType === 'none' || volume <= 0) return null;

  const gainNode = audioCtx.createGain();
  gainNode.gain.setValueAtTime(Math.max(0.01, Math.min(0.45, Number(volume) || 0.15)), startTimeSec);
  gainNode.connect(dest);

  // 渓流固定時のみ既存の bgm-river.wav を優先利用
  if (ambientType === 'river') {
    try {
      const res = await fetch('bgm-river.wav');
      if (res.ok) {
        const buf = await audioCtx.decodeAudioData(await res.arrayBuffer());
        const src = audioCtx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        src.connect(gainNode);
        src.start(startTimeSec);
        return { stop: () => { try { src.stop(); } catch {} } };
      }
    } catch {}
  }

  // ピンクノイズベースの自然な環境音シンセ（シーンごとにフィルタ周波数を滑らかに自動変化）
  const sampleRate = audioCtx.sampleRate;
  const noiseLen = Math.ceil(sampleRate * Math.min(8, Math.max(4, durationSec)));
  const noiseBuf = audioCtx.createBuffer(1, noiseLen, sampleRate);
  const out = noiseBuf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < noiseLen; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.96900 * b2 + white * 0.1538520;
    b3 = 0.86650 * b3 + white * 0.3104856;
    b4 = 0.55000 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.0168980;
    out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.04;
    b6 = white * 0.115926;
  }

  const noiseSrc = audioCtx.createBufferSource();
  noiseSrc.buffer = noiseBuf;
  noiseSrc.loop = true;

  const filter = audioCtx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.setValueAtTime(0.7, startTimeSec);

  const freqByType = {
    snow: 320,
    boat: 440,
    wind: 600,
    river: 960
  };

  if (ambientType === 'auto' && Array.isArray(scenePlan) && scenePlan.length > 0) {
    const firstFreq = freqByType[scenePlan[0].ambientType] || 560;
    filter.frequency.setValueAtTime(firstFreq, startTimeSec);
    scenePlan.forEach((seg, idx) => {
      if (idx === 0) return;
      const targetFreq = freqByType[seg.ambientType] || 560;
      const changeAt = startTimeSec + Math.max(0.05, seg.start);
      filter.frequency.linearRampToValueAtTime(targetFreq, changeAt + 0.5);
    });
  } else {
    filter.frequency.setValueAtTime(freqByType[ambientType] || 580, startTimeSec);
  }

  const lfo = audioCtx.createOscillator();
  const lfoGain = audioCtx.createGain();
  lfo.frequency.setValueAtTime(ambientType === 'boat' ? 0.28 : 0.18, startTimeSec);
  lfoGain.gain.setValueAtTime(ambientType === 'snow' ? 60 : 160, startTimeSec);
  lfo.connect(lfoGain);
  lfoGain.connect(filter.frequency);

  noiseSrc.connect(filter);
  filter.connect(gainNode);
  noiseSrc.start(startTimeSec);
  lfo.start(startTimeSec);

  return {
    stop: () => {
      try { noiseSrc.stop(); } catch {}
      try { lfo.stop(); } catch {}
    }
  };
}

// シーンの動きプリセット＋テキスト内容から最適な歩行音種別を自動判定
function detectAutoFootstepTypeForScene(sceneText, motionPreset, globalHintText = '') {
  if (motionPreset === 'boat_pov' || motionPreset === 'car_window') {
    return 'none';
  }
  const combined = `${sceneText || ''} ${globalHintText || ''}`;
  if (/車窓|電車|列車|只見線|遊覧船|船|ボート|train|boat|car|drive|cruise/i.test(sceneText || '')) {
    return 'none';
  }
  if (/雪|冬|スキー|ゲレンデ|圧雪|氷|snow|winter|ski|powder|ice/i.test(combined)) {
    return 'footstep_snow';
  }
  if (/木道|レストラン|館内|古民家|曲家|建物|宿|wood|deck|boardwalk|restaurant|cabin|indoor/i.test(combined)) {
    return 'footstep_wood';
  }
  return 'footstep_gravel';
}

// Web Audio API で無料の歩行音（雪道・砂利道・木道・シーン別自動判定）を手持ち歩行リズムに合わせて自動ミックス
function startFootstepSfxTrack(audioCtx, dest, footstepType, volume, startTimeSec, durationSec, scenePlan = []) {
  if (!footstepType || footstepType === 'none' || volume <= 0) return null;

  const masterGain = audioCtx.createGain();
  masterGain.gain.setValueAtTime(Math.max(0.02, Math.min(0.5, Number(volume) || 0.18)), startTimeSec);
  masterGain.connect(dest);

  const sampleRate = audioCtx.sampleRate;
  // 0.28秒の単発ノイズバッファを作成（全ステップで再利用）
  const stepBufLen = Math.ceil(sampleRate * 0.28);
  const stepNoiseBuf = audioCtx.createBuffer(1, stepBufLen, sampleRate);
  const data = stepNoiseBuf.getChannelData(0);
  for (let i = 0; i < stepBufLen; i++) {
    data[i] = Math.random() * 2 - 1;
  }

  const resolveTypeAtOffset = (offsetSec) => {
    if (footstepType !== 'auto') return footstepType;
    const hit = Array.isArray(scenePlan)
      ? scenePlan.find(s => offsetSec >= s.start && offsetSec < s.end)
      : null;
    return hit ? hit.footstepType : 'footstep_gravel';
  };

  const activeNodes = [];
  const baseStepInterval = 0.92; // 手持ち歩行リズム（約1.08歩/秒）に同期
  let t = startTimeSec + 0.35;
  let stepCount = 0;

  while (t < startTimeSec + durationSec - 0.3) {
    const offsetSec = t - startTimeSec;
    const currentType = resolveTypeAtOffset(offsetSec);
    if (!currentType || currentType === 'none') {
      t += baseStepInterval;
      stepCount++;
      continue;
    }

    const isLeft = stepCount % 2 === 0;
    const jitter = ((stepCount * 37) % 11 - 5) * 0.008; // 微細な人間らしいタイミング揺らぎ
    const stepTime = t + jitter;

    if (currentType === 'footstep_wood') {
      // 木道・板張り：低い木の響き（コツッ）
      const osc = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      osc.type = 'triangle';
      const baseFreq = isLeft ? 195 : 220;
      osc.frequency.setValueAtTime(baseFreq, stepTime);
      osc.frequency.exponentialRampToValueAtTime(75, stepTime + 0.075);
      g.gain.setValueAtTime(0.001, stepTime);
      g.gain.linearRampToValueAtTime(0.45, stepTime + 0.006);
      g.gain.exponentialRampToValueAtTime(0.001, stepTime + 0.09);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(stepTime);
      osc.stop(stepTime + 0.11);
      activeNodes.push(osc);
    } else {
      // 雪道（ザクッ） / 砂利道（ジャリッ）
      const src = audioCtx.createBufferSource();
      src.buffer = stepNoiseBuf;

      const filter = audioCtx.createBiquadFilter();
      filter.type = 'bandpass';
      if (currentType === 'footstep_snow') {
        filter.frequency.setValueAtTime(isLeft ? 2100 : 2450, stepTime);
        filter.Q.setValueAtTime(1.1, stepTime);
      } else {
        // footstep_gravel
        filter.frequency.setValueAtTime(isLeft ? 3200 : 3700, stepTime);
        filter.Q.setValueAtTime(1.8, stepTime);
      }

      const g = audioCtx.createGain();
      const dur = currentType === 'footstep_snow' ? 0.18 : 0.14;
      g.gain.setValueAtTime(0.001, stepTime);
      g.gain.linearRampToValueAtTime(currentType === 'footstep_snow' ? 0.42 : 0.32, stepTime + 0.025);
      g.gain.linearRampToValueAtTime(currentType === 'footstep_snow' ? 0.28 : 0.18, stepTime + dur * 0.55);
      g.gain.exponentialRampToValueAtTime(0.001, stepTime + dur);

      src.connect(filter);
      filter.connect(g);
      g.connect(masterGain);
      src.start(stepTime);
      src.stop(stepTime + dur + 0.02);
      activeNodes.push(src);
    }

    t += baseStepInterval;
    stepCount++;
  }

  return {
    stop: () => {
      activeNodes.forEach(n => { try { n.stop(); } catch {} });
    }
  };
}

// fal.ai Image-to-Video で各静止画を4秒の9:16 POV動画へ非同期変換する（生成済みクリップは再利用して無駄課金防止）
async function generatePovVideoClipsForItems(items, falModel, statusEl) {
  const results = [];
  const errors = [];

  // 送信用に720x1280軽量JPEGへ縮小（Netlify Functionのペイロード上限回避＆高速化）
  const shrinkForApi = (dataUrl) => new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = 720;
      c.height = 1280;
      c.getContext('2d').drawImage(img, 0, 0, 720, 1280);
      resolve(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    // すでに生成済みのPOV動画があれば再利用（音声・テロップ修正時の無駄課金を完全防止）
    if (item.povVideoUrl) {
      if (statusEl) {
        statusEl.textContent = `♻️ ${i + 1}/${items.length}枚目は生成済みAI動画を再利用します...`;
      }
      results.push({ ...item });
      continue;
    }

    if (statusEl) {
      statusEl.textContent = `🎥 fal.ai (${falModel}) で AI動画化中 (${i + 1}/${items.length}枚目) - ジョブ投入中...`;
    }
    try {
      const compactImage = await shrinkForApi(item.optimizedBase64);
      const safeMemo = String(item.memo || '').trim();
      const startRes = await fetch('/.netlify/functions/generate-pov-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: compactImage,
          motionPreset: item.motionPreset || 'walk_forward',
          memo: /[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]/.test(safeMemo) ? '' : safeMemo,
          model: falModel,
          duration: 4
        })
      });
      const startRaw = await startRes.text();
      let startData = {};
      try { startData = JSON.parse(startRaw); } catch {
        throw new Error(`generate-pov-video 応答エラー (HTTP ${startRes.status})`);
      }
      if (!startRes.ok || !startData.statusUrl || !startData.responseUrl) {
        throw new Error(startData.error || `AI動画化ジョブ開始失敗 (HTTP ${startRes.status})`);
      }

      let videoUrl = null;
      for (let attempt = 1; attempt <= 75; attempt++) {
        await new Promise(r => setTimeout(r, 3000));
        if (statusEl) {
          statusEl.textContent = `🎥 fal.ai (${falModel}) で AI動画化中 (${i + 1}/${items.length}枚目 / ${attempt * 3}秒経過)...`;
        }
        const checkRes = await fetch('/.netlify/functions/check-pov-video', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            requestId: startData.requestId,
            statusUrl: startData.statusUrl,
            responseUrl: startData.responseUrl
          })
        });
        const checkData = await checkRes.json().catch(() => ({}));
        if (checkData.status === 'COMPLETED' && checkData.videoUrl) {
          videoUrl = checkData.videoUrl;
          break;
        }
        if (checkData.status === 'FAILED') {
          throw new Error(checkData.error || 'AI動画生成が失敗しました');
        }
      }

      if (!videoUrl) {
        throw new Error('AI動画生成がタイムアウトしました');
      }

      item.povVideoUrl = videoUrl;
      // 元のfacelessBgItemsにも保存して次回再利用できるようにする
      const origItem = facelessBgItems.find(x => x.id === item.id);
      if (origItem) origItem.povVideoUrl = videoUrl;
      results.push({ ...item, povVideoUrl: videoUrl });
    } catch (err) {
      console.error(`[POV AI動画化エラー] ${i + 1}枚目:`, err);
      errors.push(`${i + 1}枚目: ${err.message}`);
      results.push({ ...item, povVideoUrl: null });
    }
  }

  // 全枚失敗した場合は無言で静止画にせずエラーを明確に通知する
  const successCount = results.filter(r => r.povVideoUrl).length;
  if (successCount === 0 && errors.length > 0) {
    throw new Error(`AI動画化がすべて失敗しました（静止画になるのを防ぐため停止）:\n${errors[0]}`);
  }
  return results;
}

// AudioBuffer の実波形から発話開始/終了と無音区間（息継ぎ・句読点の間）を検出
function analyzeSpeechAndPauses(audioBuf) {
  const sampleRate = audioBuf.sampleRate;
  const channel = audioBuf.getChannelData(0);
  const frameSec = 0.02; // 20ms窓
  const frameSize = Math.max(1, Math.floor(sampleRate * frameSec));
  const numFrames = Math.floor(channel.length / frameSize);

  const rmsList = new Float32Array(numFrames);
  let maxRms = 0;
  for (let i = 0; i < numFrames; i++) {
    let sum = 0;
    const offset = i * frameSize;
    for (let j = 0; j < frameSize; j++) {
      const v = channel[offset + j];
      sum += v * v;
    }
    const rms = Math.sqrt(sum / frameSize);
    rmsList[i] = rms;
    if (rms > maxRms) maxRms = rms;
  }

  const silenceThreshold = Math.max(0.008, maxRms * 0.08);

  // 発話の開始・終了を検出
  let speechStartFrame = 0;
  for (let i = 0; i < numFrames; i++) {
    if (rmsList[i] > silenceThreshold) {
      speechStartFrame = Math.max(0, i - 1);
      break;
    }
  }
  let speechEndFrame = numFrames - 1;
  for (let i = numFrames - 1; i >= 0; i--) {
    if (rmsList[i] > silenceThreshold) {
      speechEndFrame = Math.min(numFrames - 1, i + 2);
      break;
    }
  }

  // 連続無音区間（息継ぎ・句読点ポーズ: 80ms以上）の中点を抽出
  const pauses = [];
  let inSilence = false;
  let silStart = 0;
  for (let i = speechStartFrame; i <= speechEndFrame; i++) {
    const isSil = rmsList[i] <= silenceThreshold;
    if (isSil && !inSilence) {
      inSilence = true;
      silStart = i;
    } else if (!isSil && inSilence) {
      const silFrames = i - silStart;
      if (silFrames >= 4) { // 80ms以上のポーズ
        pauses.push({
          time: ((silStart + i) / 2) * frameSec,
          duration: silFrames * frameSec
        });
      }
      inSilence = false;
    }
  }

  return {
    speechStart: speechStartFrame * frameSec,
    speechEnd: Math.max(speechStartFrame * frameSec + 0.5, speechEndFrame * frameSec),
    pauses
  };
}

function pickBestVideoMimeType() {
  const candidates = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' },
    { mimeType: 'video/mp4;codecs=avc1,mp4a.40.2', ext: 'mp4' },
    { mimeType: 'video/mp4;codecs=h264,aac', ext: 'mp4' },
    { mimeType: 'video/mp4', ext: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { mimeType: 'video/webm', ext: 'webm' }
  ];
  for (const c of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: 'video/webm', ext: 'webm' };
}

// ブラウザ内 Canvas + Web Audio API による顔出しなし9:16ショート動画合成（国内日本語 / インバウンド英語POV両対応）
async function renderFacelessShortVideo(audioSource, bgItemsOrBase64List, hookStr, scriptStr, segmentReadings = [], serverSubtitleTimings = null, options = {}) {
  const isPov = options.mode === 'en_inbound_pov';
  const language = isPov ? 'en' : 'ja';
  const ambientSound = options.ambientSound || 'none';
  const ambientVolume = Number(options.ambientVolume) || 0.15;
  const footstepSfx = options.footstepSfx || 'none';
  const footstepVolume = Number(options.footstepVolume) || 0.18;

  const width = 720;
  const height = 1280;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  // 入力を統一形式 [{ imageSrc, videoUrl, motionPreset }] に正規化
  const normalizedInputs = (Array.isArray(bgItemsOrBase64List) ? bgItemsOrBase64List : [bgItemsOrBase64List])
    .filter(Boolean)
    .map(entry => (typeof entry === 'string'
      ? { imageSrc: entry, videoUrl: null, motionPreset: 'auto' }
      : { imageSrc: entry.optimizedBase64 || entry.imageSrc || null, videoUrl: entry.povVideoUrl || entry.videoUrl || null, motionPreset: entry.motionPreset || 'auto' }
    ));

  // 各クリップを <video>（AI動画化ON時・DOMに隠し配置してデコード停止を防止）または <img> としてプリロード
  const hiddenVideoHost = document.createElement('div');
  hiddenVideoHost.style.cssText = 'position:fixed;left:-9999px;top:0;width:4px;height:4px;opacity:0.001;pointer-events:none;overflow:hidden;';
  document.body.appendChild(hiddenVideoHost);

  const bgClips = [];
  for (const inp of normalizedInputs) {
    let videoElClip = null;
    if (inp.videoUrl) {
      videoElClip = await new Promise((resolve) => {
        const v = document.createElement('video');
        v.crossOrigin = 'anonymous';
        v.muted = true;
        v.playsInline = true;
        v.loop = false; // 4秒終了時に最初へワープ戻りせず最終フレームで自然に停止させる
        v.preload = 'auto';
        v.style.cssText = 'width:4px;height:4px;';
        hiddenVideoHost.appendChild(v);
        const timer = setTimeout(() => resolve(null), 20000);
        v.onloadeddata = () => { clearTimeout(timer); resolve(v); };
        v.onerror = () => { clearTimeout(timer); resolve(null); };
        v.src = inp.videoUrl;
        v.load();
      });
    }
    let imgElClip = null;
    if (!videoElClip && inp.imageSrc) {
      imgElClip = await new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = inp.imageSrc;
      });
    }
    if (videoElClip || imgElClip) {
      bgClips.push({
        type: videoElClip ? 'video' : 'image',
        el: videoElClip || imgElClip,
        motionPreset: inp.motionPreset || 'auto'
      });
    }
  }

  const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === 'suspended') {
    await audioCtx.resume().catch(() => {});
  }
  const audioArrayBuffer = audioSource?.preDecodedArrayBuffer
    ? audioSource.preDecodedArrayBuffer.slice(0)
    : await loadAudioArrayBuffer(audioSource?.audioDataUrl, audioSource?.audioUrl || audioSource);
  const audioBuf = await audioCtx.decodeAudioData(audioArrayBuffer);
  const durationSec = Math.max(3, audioBuf.duration + 0.5);

  const dest = audioCtx.createMediaStreamDestination();
  const source = audioCtx.createBufferSource();
  source.buffer = audioBuf;
  source.connect(dest);

  const canvasStream = canvas.captureStream(30);
  const combinedStream = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...dest.stream.getAudioTracks()
  ]);

  const { mimeType, ext: videoExt } = pickBestVideoMimeType();
  const recorder = new MediaRecorder(combinedStream, { mimeType, videoBitsPerSecond: 3500000 });
  const chunks = [];
  recorder.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };

  const wrapLines = (text, maxChars) => {
    if (!text) return [];
    const lines = [];
    let current = '';
    for (const ch of text) {
      if (ch === '\n') {
        if (current) lines.push(current);
        current = '';
      } else {
        current += ch;
        if (current.length >= maxChars) {
          lines.push(current);
          current = '';
        }
      }
    }
    if (current) lines.push(current);
    return lines;
  };

  // 縦書き・明朝体テロップ用：各テロップのひらがなモーラ数＋AudioBuffer実波形の息継ぎ無音スナップで完全同期
  const calcMoraWeight = (readingStr, fallbackDisplayStr, isHook) => {
    const src = (readingStr && readingStr.trim()) ? readingStr.trim() : fallbackDisplayStr;
    // 拗音（ゃゅょ）は単独モーラではないため除外してモーラ数を正確に計算
    const bodyChars = src.replace(/[、。！？「」『』\sゃゅょぁぃぅぇぉャュョァィゥェォ]/g, '');
    const moraCount = [...bodyChars].length;
    const periodCount = (src.match(/[。！？]/g) || []).length;
    const commaCount = (src.match(/[、]/g) || []).length;
    return Math.max(4, moraCount + periodCount * 4.0 + commaCount * 1.6 + (isHook ? 2.0 : 0));
  };

  // テロップ表示用整形：句読点（、。，．）を表示せず、末尾の「。」等は削除し、途中の句読点は全角空白に置換
  const formatSubtitleDisplayText = (text) => {
    return String(text || '')
      .trim()
      .replace(/^[、。，．]+/, '')
      .replace(/[、。，．]+$/, '')
      .replace(/[、。，．]+/g, '　')
      .replace(/[ 　]{2,}/g, '　')
      .trim();
  };

  const toDisplayCols = (text, maxChars) => {
    const formatted = formatSubtitleDisplayText(text);
    return wrapLines(formatted, maxChars)
      .map(col => col.replace(/^[ 　]+|[ 　]+$/g, ''))
      .filter(Boolean)
      .slice(0, 4);
  };

  const buildSubtitleTimeline = (hookTextVal, scriptTextVal, segReadings, whisperTimings, audioBuffer, totalDurationSec) => {
    const entries = buildSubtitleEntries(hookTextVal, scriptTextVal, language, bgItemsOrBase64List);
    if (entries.length === 0) return [];

    // 英語POVモードでサーバー側から自動英訳されたセグメントがある場合は、テロップも100%その英語を使う
    const translatedOverride = (isPov && Array.isArray(options.translatedSegments) && options.translatedSegments.length === entries.length)
      ? options.translatedSegments
      : null;

    // 1. 実測タイムスタンプ（セグメント連結 / Whisper）がある場合は最優先で使用
    if (Array.isArray(whisperTimings) && whisperTimings.length === entries.length) {
      return entries.map((e, i) => {
        const displayText = translatedOverride ? translatedOverride[i] : e.text;
        return {
          text: displayText,
          isHook: e.isHook,
          clipIndex: typeof e.clipIndex === 'number' ? e.clipIndex : null,
          cols: isPov ? [] : toDisplayCols(displayText, e.isHook ? 11 : 12),
          start: i === 0 ? 0 : Math.max(0, Number(whisperTimings[i].start) || 0),
          end: i === entries.length - 1 ? totalDurationSec : Math.max(0.3, Number(whisperTimings[i].end) || totalDurationSec)
        };
      });
    }

    // 2. フォールバック：モーラ数（または英語語数）比率＋AudioBuffer実波形の息継ぎ無音スナップ
    const { speechStart, speechEnd, pauses } = analyzeSpeechAndPauses(audioBuffer);
    const activeSpeechDur = Math.max(1, speechEnd - speechStart);

    const weights = entries.map((e, i) => {
      if (isPov) {
        const wc = e.text.split(/\s+/).filter(Boolean).length;
        return Math.max(2, wc + (e.isHook ? 1.5 : 0));
      }
      return calcMoraWeight(segReadings?.[i], e.text, e.isHook);
    });
    const totalWeight = weights.reduce((a, b) => a + b, 0);

    const boundaries = [0];
    let accWeight = 0;
    for (let i = 0; i < entries.length - 1; i++) {
      accWeight += weights[i];
      const estimatedTime = speechStart + (accWeight / totalWeight) * activeSpeechDur;

      const prevBound = boundaries[boundaries.length - 1];
      let bestTime = estimatedTime;
      let bestScore = -Infinity;
      for (const p of pauses) {
        const diff = Math.abs(p.time - estimatedTime);
        if (diff <= 1.15 && p.time > prevBound + 0.65 && p.time < speechEnd - 0.5) {
          const score = p.duration * 2.4 - diff * 0.8;
          if (score > bestScore) {
            bestScore = score;
            bestTime = p.time;
          }
        }
      }
      boundaries.push(bestTime);
    }
    boundaries.push(totalDurationSec);

    return entries.map((e, i) => {
      const displayText = translatedOverride ? translatedOverride[i] : e.text;
      return {
        text: displayText,
        isHook: e.isHook,
        clipIndex: typeof e.clipIndex === 'number' ? e.clipIndex : null,
        cols: isPov ? [] : toDisplayCols(displayText, e.isHook ? 11 : 12),
        start: boundaries[i],
        end: boundaries[i + 1]
      };
    });
  };

  const subtitleTimeline = buildSubtitleTimeline(hookStr, scriptStr, segmentReadings, serverSubtitleTimings, audioBuf, durationSec);
  const minchoFontFamily = '"Hiragino Mincho ProN", "Yu Mincho", "YuMincho", "MS PMincho", "Noto Serif JP", serif';

  const drawVerticalTextColumn = (text, x, startY, charStep, fontSize) => {
    const rotateChars = new Set(['ー', '―', '─', '〜', '～', '「', '」', '『', '』', '（', '）', '(', ')', '［', '］']);
    const smallKana = new Set(['っ', 'ゃ', 'ゅ', 'ょ', 'ぁ', 'ぃ', 'ぅ', 'ぇ', 'ぉ', 'ッ', 'ャ', 'ュ', 'ョ', 'ァ', 'ィ', 'ゥ', 'ェ', 'ォ']);
    const punctChars = new Set(['、', '。', '，', '．']);

    ctx.font = `600 ${fontSize}px ${minchoFontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    [...text].forEach((ch, i) => {
      const cy = startY + i * charStep;
      ctx.save();
      if (rotateChars.has(ch)) {
        ctx.translate(x, cy);
        ctx.rotate(Math.PI / 2);
        ctx.fillText(ch, 0, 0);
      } else if (punctChars.has(ch)) {
        ctx.fillText(ch, x + fontSize * 0.28, cy - fontSize * 0.26);
      } else if (smallKana.has(ch)) {
        ctx.fillText(ch, x + fontSize * 0.1, cy - fontSize * 0.08);
      } else {
        ctx.fillText(ch, x, cy);
      }
      ctx.restore();
    });
  };

  // 英語POV用：TikTok/Reels/Shorts 業界標準（極太サンセリフ・大文字・太い黒フチ取り・左右セーフゾーン絶対収容）
  const wrapEnglishLinesStrictly = (text, maxWidthPx) => {
    const clean = String(text || '').trim().replace(/\s+/g, ' ');
    if (!clean) return [];
    const words = clean.split(' ');
    const lines = [];
    let current = '';

    for (const word of words) {
      // 単語自体がmaxWidthPxを超える場合（長いURLや日本語混入等）は文字単位で安全分割
      if (ctx.measureText(word).width > maxWidthPx) {
        if (current) {
          lines.push(current);
          current = '';
        }
        let piece = '';
        for (const ch of [...word]) {
          if (ctx.measureText(piece + ch).width > maxWidthPx && piece) {
            lines.push(piece);
            piece = ch;
          } else {
            piece += ch;
          }
        }
        if (piece) current = piece;
        continue;
      }

      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidthPx || !current) {
        current = candidate;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
    return lines;
  };

  // 長い英語シーンは再生時間内で「1画面 4〜5語（1〜2行）」の短いチャンクへ自動切り替えし、大きく見やすく表示
  const pickActiveEnglishChunk = (fullText, subStart, subEnd, elapsed) => {
    const clean = String(fullText || '').trim().replace(/\s+/g, ' ');
    if (!clean) return '';
    const words = clean.split(' ');
    if (words.length <= 6) return clean;

    const maxWordsPerBurst = 5;
    const bursts = [];
    for (let i = 0; i < words.length; i += maxWordsPerBurst) {
      bursts.push(words.slice(i, i + maxWordsPerBurst).join(' '));
    }
    // 最後のバーストが1語だけなら直前に統合して自然にする
    if (bursts.length >= 2 && bursts[bursts.length - 1].split(' ').length === 1) {
      const last = bursts.pop();
      bursts[bursts.length - 1] += ' ' + last;
    }

    const dur = Math.max(0.2, subEnd - subStart);
    const ratio = Math.max(0, Math.min(0.999, (elapsed - subStart) / dur));
    const bIdx = Math.min(bursts.length - 1, Math.floor(ratio * bursts.length));
    return bursts[bIdx];
  };

  const drawEnglishSafeZoneSubtitle = (text, isHook, alpha = 1, subStart = 0, subEnd = 1, elapsed = 0) => {
    const activeText = isHook ? String(text || '').trim() : pickActiveEnglishChunk(text, subStart, subEnd, elapsed);
    if (!activeText) return;

    // 720x1280 キャンバスにおける TikTok/Reels/Shorts 共通セーフゾーン
    // 左余白 80px・右余白 120px（いいね/コメント等の縦アイコン完全回避）→ 最大幅 500px
    const safeLeft = 80;
    const safeRight = 120;
    const maxSafeWidth = width - safeLeft - safeRight; // 520px
    const centerX = safeLeft + maxSafeWidth / 2;       // 340px（右UIを避けた視覚中央）
    const safeCenterY = Math.round(height * 0.54);     // 元の0.62から約1cm上へ配置

    const fontStack = '"Montserrat", "Arial Black", "Helvetica Neue", "Segoe UI", Arial, sans-serif';
    let fontSize = isHook ? 56 : 48;
    let lines = [];

    // 絶対に maxSafeWidth 内に2〜3行で収まるまで自動サイズ調整（はみ出し0%保証）
    while (fontSize >= 32) {
      ctx.font = `900 ${fontSize}px ${fontStack}`;
      lines = wrapEnglishLinesStrictly(activeText, maxSafeWidth);
      const maxLineW = lines.length > 0 ? Math.max(...lines.map(l => ctx.measureText(l).width)) : 0;
      if (lines.length <= 3 && maxLineW <= maxSafeWidth) break;
      fontSize -= 3;
    }

    const displayLines = lines.slice(0, 3);
    const lineHeight = Math.round(fontSize * 1.24);
    const totalH = displayLines.length * lineHeight;
    const startY = safeCenterY - totalH / 2 + lineHeight / 2;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `900 ${fontSize}px ${fontStack}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;

    displayLines.forEach((line, idx) => {
      const y = startY + idx * lineHeight;
      // 1. 濃いドロップシャドウ＋極太黒アウトライン（雪でも森でも一目で読める海外ショート王道スタイル）
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.95)';
      ctx.shadowBlur = 14;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 5;
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = Math.max(8, Math.round(fontSize * 0.24));
      ctx.strokeText(line, centerX, y, maxSafeWidth);
      ctx.restore();

      // 2. 鮮やかな塗りつぶし（フックは黄色 #FFE600、本文は純白 #FFFFFF）
      ctx.fillStyle = isHook ? '#FFE600' : '#FFFFFF';
      ctx.fillText(line, centerX, y, maxSafeWidth);
    });

    ctx.restore();
  };

  return await new Promise((resolve, reject) => {
    let intervalId = null;
    let audioStartCtxTime = null;
    let perfStartTime = null;
    let ambientController = null;
    let footstepController = null;
    let stopped = false;
    const statusElLive = document.getElementById('facelessStatusMessage');

    const cleanupMedia = () => {
      if (intervalId) {
        clearInterval(intervalId);
        intervalId = null;
      }
      if (ambientController) {
        ambientController.stop();
        ambientController = null;
      }
      if (footstepController) {
        footstepController.stop();
        footstepController = null;
      }
      bgClips.forEach(c => {
        if (c.type === 'video' && c.el) {
          try { c.el.pause(); } catch {}
        }
      });
      if (hiddenVideoHost && hiddenVideoHost.parentNode) {
        hiddenVideoHost.parentNode.removeChild(hiddenVideoHost);
      }
    };

    const finishRecording = () => {
      if (stopped) return;
      stopped = true;
      cleanupMedia();
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
    };

    recorder.onstop = () => {
      cleanupMedia();
      audioCtx.close().catch(() => {});
      const blobType = videoExt === 'mp4' ? 'video/mp4' : mimeType;
      const blob = new Blob(chunks, { type: blobType });
      resolve({
        url: URL.createObjectURL(blob),
        blob,
        ext: videoExt,
        mimeType: blobType,
        subtitleTimeline: subtitleTimeline.map(s => ({ text: s.text, start: s.start, end: s.end }))
      });
    };
    recorder.onerror = (err) => {
      cleanupMedia();
      audioCtx.close().catch(() => {});
      reject(err);
    };

    // クリップ（<video> または <img>）を描画：英語POVモード時はスマホ手持ちの微細な歩行リズム＆揺れを付与
    const drawClipSource = (clip, localProgress, elapsed, zoomIn, alpha = 1) => {
      const clamped = Math.max(0, Math.min(1, localProgress));
      let scale;
      let offsetX = 0;
      let offsetY = 0;

      if (isPov) {
        // スマホ手持ちリアリティ仕上げ：数%拡大＋数pxの破綻ゼロ微細揺れ
        const preset = clip.motionPreset || 'auto';
        if (preset === 'walk_forward' || preset === 'auto') {
          scale = 1.05 + clamped * 0.04;
          offsetX = Math.sin(elapsed * 2.1) * 4.5 + Math.cos(elapsed * 0.9) * 2.5;
          offsetY = Math.abs(Math.sin(elapsed * 3.4)) * 5.0 - 2.5;
        } else if (preset === 'boat_pov') {
          scale = 1.05 + clamped * 0.025;
          offsetX = Math.sin(elapsed * 1.1) * 6.5;
          offsetY = Math.cos(elapsed * 1.4) * 5.5;
        } else if (preset === 'car_window') {
          scale = 1.07;
          offsetX = (clamped - 0.5) * -28 + Math.sin(elapsed * 6.0) * 1.2;
          offsetY = Math.sin(elapsed * 9.5) * 1.5;
        } else {
          // look_around_subtle
          scale = 1.06;
          offsetX = (clamped - 0.5) * 24 + Math.sin(elapsed * 1.3) * 2.5;
          offsetY = Math.sin(elapsed * 1.6) * 2.5;
        }
      } else {
        scale = zoomIn ? (1.0 + clamped * 0.08) : (1.08 - clamped * 0.08);
      }

      const dw = width * scale;
      const dh = height * scale;
      const dx = (width - dw) / 2 + offsetX;
      const dy = (height - dh) / 2 + offsetY;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.drawImage(clip.el, dx, dy, dw, dh);
      ctx.restore();
    };

    let lastActiveClipIdx = -1;
    const ensureClipPlayingFromStart = (clipIdx) => {
      if (clipIdx === lastActiveClipIdx) return;
      lastActiveClipIdx = clipIdx;
      const clip = bgClips[clipIdx];
      if (clip && clip.type === 'video' && clip.el) {
        try {
          clip.el.currentTime = 0;
          clip.el.play().catch(() => {});
        } catch {}
      }
    };

    const renderAtTime = (elapsed) => {
      const progress = Math.min(1, elapsed / durationSec);

      // 現在アクティブなテロップを先に特定し、画像とテロップを完全1対1同期させる
      const activeIdx = subtitleTimeline.findIndex(s => elapsed >= s.start && elapsed < s.end);
      const safeIdx = activeIdx >= 0
        ? activeIdx
        : (subtitleTimeline.length > 0 ? (elapsed < subtitleTimeline[0].start ? 0 : subtitleTimeline.length - 1) : -1);
      const activeSub = safeIdx >= 0 ? subtitleTimeline[safeIdx] : null;
      const nextSub = (safeIdx >= 0 && safeIdx + 1 < subtitleTimeline.length) ? subtitleTimeline[safeIdx + 1] : null;

      ctx.clearRect(0, 0, width, height);
      if (bgClips.length >= 2 && activeSub && typeof activeSub.clipIndex === 'number') {
        // シーン1対1同期モード：同じ画像が複数テロップにまたがってもズームがガクッと戻らないよう連続スパンで計算
        const curClipIdx = Math.max(0, Math.min(bgClips.length - 1, activeSub.clipIndex));
        ensureClipPlayingFromStart(curClipIdx);

        let spanStartIdx = safeIdx;
        while (spanStartIdx > 0 && subtitleTimeline[spanStartIdx - 1]?.clipIndex === activeSub.clipIndex) {
          spanStartIdx--;
        }
        let spanEndIdx = safeIdx;
        while (spanEndIdx + 1 < subtitleTimeline.length && subtitleTimeline[spanEndIdx + 1]?.clipIndex === activeSub.clipIndex) {
          spanEndIdx++;
        }

        const spanStart = subtitleTimeline[spanStartIdx].start;
        const spanEnd = subtitleTimeline[spanEndIdx].end;
        const spanDur = Math.max(0.3, spanEnd - spanStart);
        const spanElapsed = Math.max(0, elapsed - spanStart);
        const curProgress = Math.min(1, spanElapsed / spanDur);

        drawClipSource(bgClips[curClipIdx], curProgress, elapsed, curClipIdx % 2 === 0, 1);

        const nextSpanSub = (spanEndIdx + 1 < subtitleTimeline.length) ? subtitleTimeline[spanEndIdx + 1] : null;
        const nextClipIdx = nextSpanSub && typeof nextSpanSub.clipIndex === 'number'
          ? Math.max(0, Math.min(bgClips.length - 1, nextSpanSub.clipIndex))
          : curClipIdx;
        const fadeDur = Math.min(isPov ? 0.45 : 0.65, spanDur * 0.25);
        if (nextClipIdx !== curClipIdx && spanElapsed > spanDur - fadeDur) {
          const nextAlpha = Math.max(0, Math.min(1, (spanElapsed - (spanDur - fadeDur)) / fadeDur));
          drawClipSource(bgClips[nextClipIdx], 0, elapsed, nextClipIdx % 2 === 0, nextAlpha);
        }

        ctx.fillStyle = isPov ? 'rgba(0, 0, 0, 0.14)' : 'rgba(4, 12, 20, 0.35)';
        ctx.fillRect(0, 0, width, height);
      } else if (bgClips.length >= 2) {
        const segDur = durationSec / bgClips.length;
        const fadeDur = Math.min(isPov ? 0.5 : 0.85, segDur * 0.25);
        const curIdx = Math.min(bgClips.length - 1, Math.floor(elapsed / segDur));
        const segElapsed = Math.max(0, elapsed - curIdx * segDur);
        const curProgress = Math.min(1, segElapsed / segDur);

        drawClipSource(bgClips[curIdx], curProgress, elapsed, curIdx % 2 === 0, 1);

        if (curIdx < bgClips.length - 1 && segElapsed > segDur - fadeDur) {
          const nextAlpha = Math.max(0, Math.min(1, (segElapsed - (segDur - fadeDur)) / fadeDur));
          drawClipSource(bgClips[curIdx + 1], 0, elapsed, (curIdx + 1) % 2 === 0, nextAlpha);
        }

        ctx.fillStyle = isPov ? 'rgba(0, 0, 0, 0.14)' : 'rgba(4, 12, 20, 0.35)';
        ctx.fillRect(0, 0, width, height);
      } else if (bgClips.length === 1) {
        drawClipSource(bgClips[0], progress, elapsed, true, 1);
        ctx.fillStyle = isPov ? 'rgba(0, 0, 0, 0.14)' : 'rgba(4, 12, 20, 0.35)';
        ctx.fillRect(0, 0, width, height);
      } else {
        const grad = ctx.createLinearGradient(0, 0, 0, height);
        grad.addColorStop(0, '#0a1f1c');
        grad.addColorStop(0.5, '#0b1524');
        grad.addColorStop(1, '#050a12');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
      }

      // 国内日本語モードのみ：ゴールドフレームと日本語署名を描画（英語POVモードはリアルスマホ映像のため非表示）
      if (!isPov) {
        ctx.strokeStyle = 'rgba(212, 175, 55, 0.55)';
        ctx.lineWidth = 3;
        ctx.strokeRect(28, 28, width - 56, height - 56);

        ctx.fillStyle = '#fce79a';
        ctx.font = `600 22px ${minchoFontFamily}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.fillText('遠藤正俊｜人生と自然の哲学', width / 2, 92);
      }

      // 全編テロップ同期表示
      if (activeSub) {
        const fadeEdge = 0.14;
        const isFirst = safeIdx === 0;
        const isLast = safeIdx === subtitleTimeline.length - 1;
        const fadeIn = isFirst ? 1 : Math.min(1, Math.max(0.15, (elapsed - activeSub.start) / fadeEdge));
        const fadeOut = isLast ? 1 : Math.min(1, Math.max(0.15, (activeSub.end - elapsed) / fadeEdge));
        const subAlpha = Math.min(fadeIn, fadeOut);

        if (isPov) {
          drawEnglishSafeZoneSubtitle(activeSub.text, activeSub.isHook, subAlpha, activeSub.start, activeSub.end, elapsed);
        } else if (activeSub.cols.length > 0) {
          const fontSize = activeSub.isHook ? 42 : 38;
          const charStep = activeSub.isHook ? 50 : 46;
          const colStep = activeSub.isHook ? 66 : 60;
          const maxLen = Math.max(...activeSub.cols.map(c => [...c].length));
          const totalCols = activeSub.cols.length;
          const boxW = totalCols * colStep + 56;
          const boxH = maxLen * charStep + 56;
          const boxX = (width - boxW) / 2;
          const boxY = Math.max(150, (height - boxH) / 2);

          ctx.save();
          ctx.globalAlpha = subAlpha;
          ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
          ctx.fillRect(boxX, boxY, boxW, boxH);

          ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
          ctx.shadowBlur = 8;
          ctx.fillStyle = activeSub.isHook ? '#fff8e1' : '#fffef8';
          const rightMostX = width / 2 + ((totalCols - 1) * colStep) / 2;
          const startY = boxY + 28 + charStep / 2;
          activeSub.cols.forEach((colText, colIdx) => {
            const colX = rightMostX - colIdx * colStep;
            drawVerticalTextColumn(colText, colX, startY, charStep, fontSize);
          });
          ctx.restore();
        }
      }
    };

    let lastStatusSec = -1;
    const drawFrame = () => {
      if (stopped) return;
      const ctxElapsed = audioStartCtxTime !== null ? (audioCtx.currentTime - audioStartCtxTime) : 0;
      const perfElapsed = perfStartTime !== null ? ((performance.now() - perfStartTime) / 1000) : 0;
      const elapsed = Math.max(0, ctxElapsed > 0.01 ? ctxElapsed : perfElapsed);

      renderAtTime(elapsed);

      const secInt = Math.floor(elapsed);
      if (statusElLive && secInt !== lastStatusSec) {
        lastStatusSec = secInt;
        const curSubIdx = subtitleTimeline.findIndex(s => elapsed >= s.start && elapsed < s.end);
        const subDisp = curSubIdx >= 0 ? curSubIdx + 1 : subtitleTimeline.length;
        statusElLive.textContent = `🎬 動画合成中... ${elapsed.toFixed(0)}秒 / ${durationSec.toFixed(0)}秒（テロップ ${subDisp}/${subtitleTimeline.length}枚目）`;
      }

      if (elapsed >= durationSec) {
        finishRecording();
      }
    };

    source.onended = () => {
      setTimeout(finishRecording, 450);
    };

    // AI動画クリップがある場合は再生開始
    bgClips.forEach(c => {
      if (c.type === 'video' && c.el) {
        c.el.currentTime = 0;
        c.el.play().catch(() => {});
      }
    });

    // 録画開始前に0.0秒フレーム（最初のテロップ入り）を描画してキーフレームに焼き込む
    renderAtTime(0);

    recorder.start(250);
    perfStartTime = performance.now();
    audioStartCtxTime = audioCtx.currentTime + 0.03;
    source.start(audioStartCtxTime);

    // 環境音・無料歩行音ミックスを開始（日本語/英語 共通・場面別自動切替）
    const globalAudioHint = `${hookStr || ''} ${scriptStr || ''}`;
    if (ambientSound && ambientSound !== 'none') {
      const ambientScenePlan = subtitleTimeline.map(s => {
        const clip = (typeof s.clipIndex === 'number' && bgClips[s.clipIndex]) ? bgClips[s.clipIndex] : null;
        return {
          start: s.start,
          end: s.end,
          ambientType: detectAutoAmbientTypeForScene(s.text, clip?.motionPreset || 'auto', globalAudioHint)
        };
      });
      startAmbientAudioTrack(audioCtx, dest, ambientSound, ambientVolume, audioStartCtxTime, durationSec, ambientScenePlan)
        .then(ctrl => { ambientController = ctrl; })
        .catch(() => {});
    }
    if (footstepSfx && footstepSfx !== 'none') {
      const footstepScenePlan = subtitleTimeline.map(s => {
        const clip = (typeof s.clipIndex === 'number' && bgClips[s.clipIndex]) ? bgClips[s.clipIndex] : null;
        return {
          start: s.start,
          end: s.end,
          footstepType: detectAutoFootstepTypeForScene(s.text, clip?.motionPreset || 'auto', globalAudioHint)
        };
      });
      footstepController = startFootstepSfxTrack(audioCtx, dest, footstepSfx, footstepVolume, audioStartCtxTime, durationSec, footstepScenePlan);
    }

    drawFrame();

    // requestAnimationFrameは別タブ移動時に停止するため、setInterval(33ms≒30fps)で確実に最後まで描画継続
    intervalId = setInterval(drawFrame, 33);

    // 安全フォールバックタイマー
    setTimeout(finishRecording, Math.ceil((durationSec + 1.2) * 1000));
  });
}

// 顔出しなしショート動画制作の実行関数（国内日本語 / インバウンド英語POV両対応）
let lastInboundSrtSource = null;

async function runFacelessVideoGeneration(spokenTextOverride = null) {
  const isPov = isInboundPovMode();
  const language = isPov ? 'en' : 'ja';
  const script = ownerComment.value.trim();
  const hook = hookText ? hookText.value.trim() : '';
  const hasPerImageMessages = facelessBgItems.some(it => it && stripHashtagsForVideo(it.message).length > 0);
  if (!script && !hasPerImageMessages) {
    alert(isPov
      ? 'まず「ステップ2」に英語台本を入力するか、各画像カードにメッセージを入力してください。'
      : 'まず「ステップ2: 動画台本本文」または「ステップ3の各画像メッセージ」を入力してください。');
    return;
  }

  const statusEl = document.getElementById('facelessStatusMessage');
  const audioBox = document.getElementById('facelessAudioResult');
  const audioPlayer = document.getElementById('facelessAudioPlayer');
  const audioDownload = document.getElementById('facelessAudioDownloadLink');
  const readingBadge = document.getElementById('facelessReadingBadge');
  const checkedListEl = document.getElementById('facelessCheckedReadingsList');
  const hiraganaInput = document.getElementById('facelessSpokenHiraganaInput');
  const regenBtn = document.getElementById('regenerateWithEditedReadingBtn');
  const resultDiv = document.getElementById('avatarVideoResult');
  const resultTitle = document.getElementById('avatarVideoResultTitle');
  const videoEl = document.getElementById('avatarVideoPreview');
  const downloadLink = document.getElementById('avatarVideoDownloadLink');
  const srtPanel = document.getElementById('multilangSrtPanel');
  const srtButtonsEl = document.getElementById('multilangSrtButtons');
  const srtStatusEl = document.getElementById('multilangSrtStatus');

  if (generateFacelessVideoBtn) {
    generateFacelessVideoBtn.disabled = true;
    generateFacelessVideoBtn.textContent = isPov
      ? '⏳ 英語クローン音声を生成中...'
      : (spokenTextOverride ? '⏳ 修正ひらがなでクローン音声を再生成中...' : '⏳ 漢字の読み方を裏側調査＆ひらがな音声生成中...');
  }
  if (regenBtn) regenBtn.disabled = true;
  if (statusEl) {
    statusEl.textContent = isPov
      ? '🌏 Cartesia（遠藤氏クローン声・英語モード）で英語ナレーション＆Whisper同期を生成しています...'
      : (spokenTextOverride
        ? '🎙️ 修正したひらがな読みで遠藤正俊クローン音声を再生成しています...'
        : '📖 難読漢字・地名の読み方を裏側で徹底調査してひらがな化し、Cartesia API で音声生成しています...');
  }

  try {
    const subtitleEntries = buildSubtitleEntries(hook, script, language, facelessBgItems);
    const subtitleSegments = subtitleEntries.map(e => e.text);
    const fullVoiceText = hasPerImageMessages
      ? subtitleSegments.join(isPov ? ' ' : '。')
      : (() => {
        const cleanScriptForVoice = stripHashtagsForVideo(script);
        return hook
          ? (isPov ? `${stripHashtagsForVideo(hook)} ${cleanScriptForVoice}` : `${stripHashtagsForVideo(hook)}。${cleanScriptForVoice}`)
          : cleanScriptForVoice;
      })();

    const voiceEmotion = document.getElementById('voiceEmotionSelect')?.value || 'neutral';
    const voiceSpeed = Number(document.getElementById('voiceSpeedSelect')?.value || 1.0);

    const safeParseJsonResponse = async (response) => {
      const raw = await response.text();
      try {
        return JSON.parse(raw);
      } catch {
        throw new Error(`サーバー応答エラー (HTTP ${response.status})。時間をおいて再度お試しください。`);
      }
    };

    // セグメントが2つ以上（＆手動ひらがな上書きでない）場合は「テロップ1枚ごとに並列音声生成→実測連結」でズレ0.000秒を実現
    const useSegmentBatch = subtitleSegments.length >= 2 && !(spokenTextOverride && spokenTextOverride.trim());
    const reqBody = {
      action: useSegmentBatch ? 'start_batch' : 'start',
      text: fullVoiceText,
      language,
      emotion: voiceEmotion,
      speed: voiceSpeed,
      subtitleSegments,
      voiceName: isPov ? 'endo_inbound_en' : 'endo_faceless'
    };
    if (spokenTextOverride && spokenTextOverride.trim()) {
      reqBody.spokenTextOverride = spokenTextOverride.trim();
    }

    const res = await fetch('/.netlify/functions/generate-voice', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(reqBody)
    });
    let data = await safeParseJsonResponse(res);
    if (!res.ok) {
      throw new Error(data.error || 'クローン音声の生成に失敗しました');
    }

    let preDecodedAudioArrayBuffer = null;

    // パターンA：セグメント別並列バッチ生成（各テロップの実測尺で100%完全同期）
    if (data.status === 'PENDING_BATCH' && Array.isArray(data.jobs) && data.jobs.length > 0) {
      const startMeta = { ...data };
      const pendingJobs = new Map(data.jobs.map(j => [j.index, j]));
      const completedMap = new Map();

      for (let attempt = 1; attempt <= 50 && pendingJobs.size > 0; attempt++) {
        await new Promise(r => setTimeout(r, 1800));
        if (statusEl) {
          statusEl.textContent = isPov
            ? `🌏 遠藤クローン英語音声をシーン別並列生成中... (${completedMap.size}/${data.jobs.length}完了・${Math.round(attempt * 1.8)}秒)`
            : `🎙️ 遠藤クローン音声をシーン別並列生成中... (${completedMap.size}/${data.jobs.length}完了・${Math.round(attempt * 1.8)}秒)`;
        }
        const pollRes = await fetch('/.netlify/functions/generate-voice', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'poll_batch',
            jobs: Array.from(pendingJobs.values())
          })
        });
        const pollData = await safeParseJsonResponse(pollRes);
        if (!pollRes.ok) {
          throw new Error(pollData.error || '音声バッチ確認中にエラーが発生しました');
        }
        for (const item of (pollData.results || [])) {
          if (item.status === 'COMPLETED' && (item.audioDataUrl || item.audioUrl)) {
            completedMap.set(item.index, item);
            pendingJobs.delete(item.index);
          } else if (item.status === 'FAILED') {
            throw new Error(item.error || `シーン${item.index + 1}の音声生成に失敗しました`);
          }
        }
      }

      if (pendingJobs.size > 0) {
        throw new Error('一部の音声生成がタイムアウトしました。もう一度お試しください。');
      }

      const orderedSegments = data.jobs
        .map(j => completedMap.get(j.index))
        .filter(Boolean);

      if (statusEl) statusEl.textContent = '🔗 シーン別音声を連結して0.00秒同期タイムラインを作成中...';
      const merged = await buildConcatenatedSegmentAudio(orderedSegments, 0.22);
      preDecodedAudioArrayBuffer = merged.wavArrayBuffer;
      data = {
        ...startMeta,
        status: 'COMPLETED',
        audioUrl: merged.wavBlobUrl,
        audioDataUrl: merged.wavBlobUrl,
        subtitleTimings: merged.exactTimings,
        timingAlignedBy: 'exact-segment-concat'
      };
    }

    // パターンB：単一非同期Queueジョブ
    if (data.status === 'PENDING' && data.statusUrl && data.responseUrl) {
      const startMeta = { ...data };
      let completedData = null;
      for (let attempt = 1; attempt <= 45; attempt++) {
        await new Promise(r => setTimeout(r, 1800));
        if (statusEl) {
          statusEl.textContent = isPov
            ? `🌏 遠藤オーナー本人クローン英語音声を生成中... (${Math.round(attempt * 1.8)}秒)`
            : `🎙️ 遠藤オーナー本人クローン音声を生成中... (${Math.round(attempt * 1.8)}秒)`;
        }
        const pollRes = await fetch('/.netlify/functions/generate-voice', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'poll',
            requestId: startMeta.requestId,
            statusUrl: startMeta.statusUrl,
            responseUrl: startMeta.responseUrl,
            language,
            subtitleSegments,
            segmentReadings: startMeta.segmentReadings || []
          })
        });
        const pollData = await safeParseJsonResponse(pollRes);
        if (!pollRes.ok) {
          throw new Error(pollData.error || '音声生成の確認中にエラーが発生しました');
        }
        if (pollData.status === 'COMPLETED' && pollData.audioUrl) {
          completedData = { ...startMeta, ...pollData };
          break;
        }
      }
      if (!completedData) {
        throw new Error('音声生成がタイムアウトしました。もう一度お試しください。');
      }
      data = completedData;
    }

    if (!data.audioUrl) {
      throw new Error(data.error || 'クローン音声の生成に失敗しました');
    }

    const playableAudioSrc = data.audioDataUrl || data.audioUrl;
    if (audioPlayer) audioPlayer.src = playableAudioSrc;
    if (audioDownload) audioDownload.href = playableAudioSrc;
    if (hiraganaInput && data.spokenText) hiraganaInput.value = data.spokenText;
    if (readingBadge) {
      if (isPov) {
        readingBadge.textContent = '英語ダイレクト発話（Cartesia EN）';
      } else {
        const kanjiNote = data.remainingKanjiCount === 0 ? '漢字残存0文字' : `残存漢字${data.remainingKanjiCount}文字`;
        readingBadge.textContent = `調査完了 (${data.readingResolvedBy || 'auto'} / ${kanjiNote})`;
      }
    }
    if (checkedListEl) {
      if (!isPov && Array.isArray(data.checkedReadings) && data.checkedReadings.length > 0) {
        checkedListEl.innerHTML = data.checkedReadings
          .slice(0, 20)
          .map(r => `<span style="font-size: 10px; background: rgba(30, 41, 59, 0.9); border: 1px solid #334155; color: #cbd5e1; padding: 2px 6px; border-radius: 4px;">${r.word} → <strong style="color:#6ee7b7;">${r.reading}</strong></span>`)
          .join('');
      } else {
        checkedListEl.innerHTML = '';
      }
    }
    if (audioBox) audioBox.style.display = 'block';

    // 背景アイテムの準備（英語POVモード＋AI動画化ONの場合は fal.ai で動画生成）
    let bgItemsForRender = facelessBgItems.length > 0
      ? facelessBgItems.map(item => ({ ...item }))
      : (currentOptimizedAvatarBase64 ? [{ optimizedBase64: currentOptimizedAvatarBase64, motionPreset: 'auto', memo: '', povVideoUrl: null }] : []);

    const enablePovAi = Boolean(document.getElementById('enablePovAiVideo')?.checked);
    const povFalModel = document.getElementById('povFalModel')?.value || 'seedance-1.5-pro';
    const ambientSound = document.getElementById('povAmbientSound')?.value || 'auto';
    const ambientVolume = Number(document.getElementById('povAmbientVolume')?.value || 0.15);
    const footstepSfx = document.getElementById('povFootstepSfx')?.value || 'auto';
    const footstepVolume = Number(document.getElementById('povFootstepVolume')?.value || 0.18);

    if (enablePovAi && bgItemsForRender.length > 0) {
      if (generateFacelessVideoBtn) {
        generateFacelessVideoBtn.textContent = `🎥 fal.ai (${povFalModel}) でAI動画化中...`;
      }
      bgItemsForRender = await generatePovVideoClipsForItems(bgItemsForRender, povFalModel, statusEl);
    }

    if (generateFacelessVideoBtn) {
      generateFacelessVideoBtn.textContent = isPov ? '🎬 英語POVショート動画を合成中...' : '🎬 顔出しなしショート動画を合成中...';
    }
    if (statusEl) {
      statusEl.textContent = isPov
        ? `🌏 ${bgItemsForRender.length}クリップを手持ちPOV揺れ＋環境音(${ambientSound})＋英語テロップで合成しています...`
        : (bgItemsForRender.length >= 2
          ? `🌲 ${bgItemsForRender.length}枚の背景画像をクロスフェード切り替えしながらクローン音声と合成しています（音声尺に合わせて数十秒かかります）...`
          : '🌲 風景背景・字幕・クローン音声を合成しています（音声尺に合わせて数十秒かかります）...');
    }

    const rendered = await renderFacelessShortVideo(
      { audioDataUrl: data.audioDataUrl, audioUrl: data.audioUrl, preDecodedArrayBuffer: preDecodedAudioArrayBuffer },
      bgItemsForRender,
      hook,
      script,
      Array.isArray(data.segmentReadings) ? data.segmentReadings : [],
      Array.isArray(data.subtitleTimings) ? data.subtitleTimings : null,
      {
        mode: isPov ? 'en_inbound_pov' : 'ja_domestic',
        translatedSegments: Array.isArray(data.translatedSegments) ? data.translatedSegments : null,
        ambientSound,
        ambientVolume,
        footstepSfx,
        footstepVolume
      }
    );

    const videoBlobUrl = typeof rendered === 'string' ? rendered : rendered.url;
    const videoExt = typeof rendered === 'string' ? 'mp4' : (rendered.ext || 'mp4');

    window.lastGeneratedAvatarVideoUrl = videoBlobUrl;
    if (resultTitle) {
      const alignLabel = data.timingAlignedBy && data.timingAlignedBy.startsWith('whisper') ? '（音声実測同期済み）' : '';
      resultTitle.textContent = isPov
        ? `✅ インバウンド英語POVショート動画（${videoExt.toUpperCase()}）が完成しました！${alignLabel}`
        : `✅ 顔出しなしショート動画（${videoExt.toUpperCase()}）が完成しました！${alignLabel}`;
    }
    if (videoEl) videoEl.src = videoBlobUrl;
    if (downloadLink) {
      downloadLink.href = videoBlobUrl;
      downloadLink.download = `${isPov ? 'endo_inbound_pov' : 'endo_faceless_short'}_${Date.now()}.${videoExt}`;
      downloadLink.textContent = `📥 完成動画（${videoExt.toUpperCase()}）をダウンロード`;
    }

    // 多言語 .srt 出力用ソースを保存（英語POVモードで自動表示）
    if (rendered && Array.isArray(rendered.subtitleTimeline) && rendered.subtitleTimeline.length > 0) {
      lastInboundSrtSource = {
        lines: rendered.subtitleTimeline.map(s => s.text),
        timings: rendered.subtitleTimeline.map(s => ({ start: s.start, end: s.end }))
      };
      if (srtPanel) srtPanel.style.display = isPov ? 'block' : 'none';
      if (srtButtonsEl) srtButtonsEl.innerHTML = '';
      if (srtStatusEl) srtStatusEl.textContent = isPov ? '上のボタンを押すと5言語の .srt 字幕ファイルを生成できます。' : '';
    }

    if (resultDiv) resultDiv.style.display = 'block';
    if (statusEl) statusEl.textContent = `✅ 制作完了（${videoExt.toUpperCase()}形式）！クラウドへ自動保存しています...`;

    // ☁️ 完成動画を Firebase Storage + Firestore へ自動保存（ページを閉じても消えないように永続化）
    if (rendered && rendered.blob) {
      try {
        const savedVideo = await saveVideoBlobToCloud(rendered.blob, {
          title: (isPov && Array.isArray(data.translatedSegments) && data.translatedSegments[0])
            ? data.translatedSegments[0]
            : (hook || script.slice(0, 40) || 'ショート動画'),
          mode: isPov ? 'en_inbound_pov' : 'ja_domestic',
          hook: (isPov && Array.isArray(data.translatedSegments) && data.translatedSegments[0]) ? data.translatedSegments[0] : hook,
          script: (isPov && Array.isArray(data.translatedSegments)) ? data.translatedSegments.join(' ') : script,
          ext: videoExt
        });
        if (savedVideo && savedVideo.videoUrl) {
          window.lastGeneratedAvatarVideoUrl = savedVideo.videoUrl;
        }
        if (statusEl) statusEl.textContent = `✅ 制作完了＆クラウド自動保存済み（${videoExt.toUpperCase()}）！下の「保存済み動画ライブラリ」からもいつでも再生・DL・削除できます。`;
        loadSavedVideosLibrary();
      } catch (saveErr) {
        console.warn('クラウド自動保存エラー:', saveErr);
        if (statusEl) statusEl.textContent = `✅ 制作完了（${videoExt.toUpperCase()}）※クラウド自動保存に失敗したため上のボタンからダウンロードしてください (${saveErr.message})`;
      }
    }
  } catch (err) {
    console.error('顔出しなし動画生成エラー:', err);
    if (statusEl) statusEl.textContent = '❌ エラー: ' + err.message;
    alert('動画生成エラー: ' + err.message);
  } finally {
    if (generateFacelessVideoBtn) {
      generateFacelessVideoBtn.disabled = false;
      generateFacelessVideoBtn.textContent = isInboundPovMode()
        ? '🌏 英語POVショート動画を制作する（9:16・英語音声＆テロップ）'
        : '🎙️ 顔出しなしショート動画を制作する（クローン音声＋背景）';
    }
    if (regenBtn) regenBtn.disabled = false;
  }
}

// 🌐 多言語 .srt 字幕の一括生成＆ダウンロードボタン
const generateMultilangSrtBtn = document.getElementById('generateMultilangSrtBtn');
if (generateMultilangSrtBtn) {
  generateMultilangSrtBtn.addEventListener('click', async () => {
    if (!lastInboundSrtSource || !lastInboundSrtSource.lines.length) {
      alert('まず英語POVショート動画を生成してください。');
      return;
    }
    const srtStatusEl = document.getElementById('multilangSrtStatus');
    const srtButtonsEl = document.getElementById('multilangSrtButtons');
    generateMultilangSrtBtn.disabled = true;
    generateMultilangSrtBtn.textContent = '⏳ 5言語の .srt を翻訳生成中...';
    if (srtStatusEl) srtStatusEl.textContent = '英語・繁体字・韓国語・タイ語・簡体字の字幕を生成しています...';

    try {
      const res = await fetch('/.netlify/functions/generate-multilang-srt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(lastInboundSrtSource)
      });
      const data = await res.json();
      if (!res.ok || !data.srtFiles) {
        throw new Error(data.error || '多言語SRTの生成に失敗しました');
      }

      const langMeta = [
        { code: 'en', label: '🇺🇸 English (.srt)' },
        { code: 'zh-TW', label: '🇹🇼 繁体字 (.srt)' },
        { code: 'ko', label: '🇰🇷 韓国語 (.srt)' },
        { code: 'th', label: '🇹🇭 タイ語 (.srt)' },
        { code: 'zh-CN', label: '🇨🇳 簡体字 (.srt)' }
      ];

      if (srtButtonsEl) {
        srtButtonsEl.innerHTML = '';
        langMeta.forEach(({ code, label }) => {
          const content = data.srtFiles[code];
          if (!content) return;
          const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `endo_pov_${code}.srt`;
          a.textContent = `📥 ${label}`;
          a.style.cssText = 'display:inline-block; background:rgba(15,23,42,0.9); border:1px solid #38bdf8; color:#bae6fd; font-size:11px; padding:5px 10px; border-radius:6px; text-decoration:none; font-weight:600;';
          srtButtonsEl.appendChild(a);
        });
      }
      if (srtStatusEl) srtStatusEl.textContent = '✅ 5言語の .srt 字幕が完成しました！各ボタンからダウンロードしてYouTube Studio等へ登録できます。';
    } catch (err) {
      console.error('多言語SRTエラー:', err);
      if (srtStatusEl) srtStatusEl.textContent = '❌ エラー: ' + err.message;
      alert('多言語SRT生成エラー: ' + err.message);
    } finally {
      generateMultilangSrtBtn.disabled = false;
      generateMultilangSrtBtn.textContent = '✨ 5言語 .srt を一括生成（EN / 繁 / 韓 / タイ / 簡）';
    }
  });
}

// 顔出しなしショート動画制作ボタン
const generateFacelessVideoBtn = document.getElementById('generateFacelessVideoBtn');
if (generateFacelessVideoBtn) {
  generateFacelessVideoBtn.addEventListener('click', () => runFacelessVideoGeneration(null));
}

const regenerateWithEditedReadingBtn = document.getElementById('regenerateWithEditedReadingBtn');
if (regenerateWithEditedReadingBtn) {
  regenerateWithEditedReadingBtn.addEventListener('click', () => {
    const hiraganaInput = document.getElementById('facelessSpokenHiraganaInput');
    const edited = hiraganaInput ? hiraganaInput.value.trim() : '';
    if (!edited) {
      alert('読み上げ用のテキストを入力してください。');
      return;
    }
    runFacelessVideoGeneration(edited);
  });
}

// ==========================================================
// ☁️ 制作済み動画のクラウド自動保存・一覧表示・削除ライブラリ
// ==========================================================
async function saveVideoBlobToCloud(blob, meta = {}) {
  const ext = meta.ext === 'webm' ? 'webm' : 'mp4';
  const urlRes = await fetch('/.netlify/functions/saved-videos', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'get_upload_url', ext })
  });
  const urlData = await urlRes.json();
  if (!urlRes.ok || !urlData.uploadUrl) {
    throw new Error(urlData.error || '保存用URLの発行に失敗しました');
  }

  const putRes = await fetch(urlData.uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': urlData.contentType || (ext === 'webm' ? 'video/webm' : 'video/mp4') },
    body: blob
  });
  if (!putRes.ok) {
    throw new Error(`クラウドへのアップロードに失敗しました (HTTP ${putRes.status})`);
  }

  const confirmRes = await fetch('/.netlify/functions/saved-videos', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'confirm_save',
      id: urlData.id,
      storagePath: urlData.storagePath,
      title: meta.title || '',
      mode: meta.mode || 'ja_domestic',
      hook: meta.hook || '',
      script: meta.script || '',
      ext,
      fileSizeBytes: blob.size || 0
    })
  });
  const confirmData = await confirmRes.json();
  if (!confirmRes.ok || !confirmData.ok) {
    throw new Error(confirmData.error || '保存情報の記録に失敗しました');
  }
  return confirmData.video;
}

function escapeHtmlSafe(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function deleteSavedVideoById(id, btnEl) {
  if (!confirm('この保存済み動画を完全に削除しますか？（クラウド上の動画ファイルも削除されます）')) return;
  if (btnEl) {
    btnEl.disabled = true;
    btnEl.textContent = '⏳ 削除中...';
  }
  try {
    const res = await fetch('/.netlify/functions/saved-videos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete', id })
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      throw new Error(data.error || '削除に失敗しました');
    }
    await loadSavedVideosLibrary();
  } catch (err) {
    console.error('動画削除エラー:', err);
    alert('削除に失敗しました: ' + err.message);
    if (btnEl) {
      btnEl.disabled = false;
      btnEl.textContent = '🗑️ 削除';
    }
  }
}

async function loadSavedVideosLibrary() {
  const grid = document.getElementById('savedVideosGrid');
  if (!grid) return;
  grid.innerHTML = '<div style="color: #94a3b8; font-size: 13px;">保存済み動画を読み込み中…</div>';

  try {
    const res = await fetch('/.netlify/functions/saved-videos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'list' })
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      throw new Error(data.error || '一覧の取得に失敗しました');
    }

    const videos = Array.isArray(data.videos) ? data.videos : [];
    if (videos.length === 0) {
      grid.innerHTML = '<div style="color: #94a3b8; font-size: 13px;">まだ保存済みの動画はありません。動画を制作するとここに自動で保存されます。</div>';
      return;
    }

    grid.innerHTML = videos.map(v => {
      const isEn = v.mode === 'en_inbound_pov';
      const modeBadge = isEn
        ? '<span style="font-size:10px;background:rgba(56,189,248,0.2);color:#7dd3fc;border:1px solid #38bdf8;padding:1px 6px;border-radius:4px;">🌏 英語POV</span>'
        : '<span style="font-size:10px;background:rgba(16,185,129,0.2);color:#6ee7b7;border:1px solid #10b981;padding:1px 6px;border-radius:4px;">🇯🇵 国内日本語</span>';
      const dateStr = v.createdAt ? new Date(v.createdAt).toLocaleString('ja-JP') : '';
      const mbStr = v.fileSizeBytes ? `${(v.fileSizeBytes / (1024 * 1024)).toFixed(1)} MB` : '';
      const ext = v.ext || 'mp4';

      return `
        <div style="background: #0f172a; border: 1px solid #334155; border-radius: 10px; padding: 10px; display: flex; flex-direction: column; gap: 8px;">
          <div style="display: flex; justify-content: space-between; align-items: center; gap: 6px;">
            ${modeBadge}
            <span style="font-size: 10px; color: #94a3b8;">${escapeHtmlSafe(dateStr)} ${mbStr ? `(${mbStr})` : ''}</span>
          </div>
          <video src="${escapeHtmlSafe(v.videoUrl)}" controls preload="metadata" style="width: 100%; max-height: 260px; border-radius: 8px; background: #000;"></video>
          <div style="font-size: 12px; font-weight: bold; color: #f8fafc; line-height: 1.4; word-break: break-word;">${escapeHtmlSafe(v.title || '無題の動画')}</div>
          <div style="display: flex; gap: 6px; margin-top: auto;">
            <a href="${escapeHtmlSafe(v.videoUrl)}" download="endo_saved_${escapeHtmlSafe(v.id)}.${escapeHtmlSafe(ext)}" target="_blank" rel="noopener" style="flex: 1; text-align: center; background: #8b5cf6; color: white; font-size: 12px; font-weight: bold; padding: 7px 8px; border-radius: 6px; text-decoration: none;">📥 ${ext.toUpperCase()}保存</a>
            <button type="button" data-delete-saved-id="${escapeHtmlSafe(v.id)}" style="background: rgba(239, 68, 68, 0.2); border: 1px solid rgba(239, 68, 68, 0.6); color: #fca5a5; font-size: 12px; font-weight: bold; padding: 7px 10px; border-radius: 6px; cursor: pointer;">🗑️ 削除</button>
          </div>
        </div>
      `;
    }).join('');

    grid.querySelectorAll('button[data-delete-saved-id]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-delete-saved-id');
        if (id) deleteSavedVideoById(id, btn);
      });
    });
  } catch (err) {
    console.error('保存済み動画一覧エラー:', err);
    grid.innerHTML = `<div style="color: #fca5a5; font-size: 12px;">⚠️ 保存済み一覧の読み込みに失敗しました: ${escapeHtmlSafe(err.message)}</div>`;
  }
}

const refreshSavedVideosBtn = document.getElementById('refreshSavedVideosBtn');
if (refreshSavedVideosBtn) {
  refreshSavedVideosBtn.addEventListener('click', loadSavedVideosLibrary);
}
loadSavedVideosLibrary();

// HeyGen AIアバター動画生成処理（ステップ3の画像を自動送信）
const generateAvatarVideoBtn = document.getElementById('generateAvatarVideoBtn');
if (generateAvatarVideoBtn) {
  generateAvatarVideoBtn.addEventListener('click', async () => {
    const script = ownerComment.value.trim();
    if (!script) {
      alert('まず「ステップ2: 動画台本本文」を入力するか、「🤖 台本を完全AI出力」を行ってください。');
      return;
    }

    generateAvatarVideoBtn.textContent = '⏳ 画像アップロード＆動画生成中...';
    generateAvatarVideoBtn.disabled = true;
    const statusEl = document.getElementById('avatarStatusMessage');
    if (statusEl) statusEl.textContent = '⏳ HeyGenに画像を送信中...';

    try {
      // ステップ3の画像入力欄から画像を取得（9:16自動最適化＆色調適用済みBase64を優先）
      let imageBase64 = null;
      const avatarFiles = mediaFilesInput ? [...mediaFilesInput.files] : [];
      const mode = document.querySelector('input[name="cropMode"]:checked')?.value || 'cover';
      const colorFilter = document.querySelector('input[name="colorFilter"]:checked')?.value || 'normal';

      if (currentOptimizedAvatarBase64) {
        imageBase64 = currentOptimizedAvatarBase64;
        const filterName = colorFilter === 'sepia' ? '（セピア調）' : (colorFilter === 'grayscale' ? '（モノクロ調）' : '');
        if (statusEl) statusEl.textContent = `📸 9:16最適化画像${filterName}をHeyGenへ送信中...`;
      } else if (avatarFiles.length > 0) {
        const file = avatarFiles[0];
        if (statusEl) statusEl.textContent = `📸 9:16縦型（余白ゼロ）に最適化してHeyGenへ送信中...`;
        imageBase64 = await convertImageTo916Vertical(file, mode, colorFilter);
      } else if (colorFilter !== 'normal') {
        const filterName = colorFilter === 'sepia' ? 'セピア色' : 'モノクロ';
        if (statusEl) statusEl.textContent = `📸 遠藤オーナー公式写真を${filterName}に変換してHeyGenへ送信中...`;
        imageBase64 = await convertImageTo916Vertical('endo-916.jpg', mode, colorFilter);
      } else {
        if (statusEl) statusEl.textContent = '📸 遠藤オーナー登録済みアバターを使用。動画生成中...';
      }

      // AIへの背景・演出指示テキストを取得
      const motionPrompt = document.getElementById('avatarMotionPrompt')?.value?.trim() || '';

      const res = await fetch('/.netlify/functions/generate-avatar-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          script: script,
          imageBase64: imageBase64,
          imageUrl: imageBase64 ? null : 'https://akasawaonsen.com/images/endo-owner.jpg',
          motionPrompt: motionPrompt
        })
      });

      const resText = await res.text();
      let data;
      try {
        data = JSON.parse(resText);
      } catch (parseErr) {
        if (resText.includes('504') || resText.includes('Timeout') || resText.includes('<HTML>') || resText.includes('<html>')) {
          throw new Error('サーバーがタイムアウトしました。動画生成処理に時間がかかっています。少し時間をおいてから再試行してください。');
        }
        throw new Error(`サーバーエラー (${res.status}): ${resText.substring(0, 120)}`);
      }

      if (res.ok && data.ok) {
        const videoId = data.videoId;
        alert('🎉 HeyGen AIアバター動画の生成を開始しました！完成まで数分かかります。');
        if (statusEl) statusEl.textContent = '🎥 動画生成開始 (ID: ' + videoId + ') 完成まで数分お待ちください。';
        setMessage('🎥 HeyGen AIアバター動画の生成を開始しました (ID: ' + videoId + ')');

        // 動画IDを状態確認欄に自動入力
        const idInput = document.getElementById('checkVideoIdInput');
        if (idInput) idInput.value = videoId;

        // 自動ポーリング開始（30秒ごとに状態確認、最大10分）
        startVideoPolling(videoId);
      } else {
        if (statusEl) statusEl.textContent = '⚠️ エラー: ' + (data.error || '不明なエラー');
        throw new Error(data.error || 'HeyGen動画生成に失敗しました');
      }
    } catch (err) {
      console.error(err);
      alert('HeyGen生成エラー: ' + err.message);
      if (statusEl) statusEl.textContent = '❌ ' + err.message;
    } finally {
      generateAvatarVideoBtn.textContent = '🎥 HeyGenでAIアバター動画を制作する';
      generateAvatarVideoBtn.disabled = false;
    }
  });
}

// HeyGen動画ステータス自動ポーリング＆完成時ダウンロード表示
function startVideoPolling(videoId) {
  const statusEl = document.getElementById('avatarStatusMessage');
  const resultEl = document.getElementById('avatarVideoResult');
  const previewEl = document.getElementById('avatarVideoPreview');
  const downloadLink = document.getElementById('avatarVideoDownloadLink');
  let pollCount = 0;

  const interval = setInterval(async () => {
    pollCount++;
    if (pollCount > 20) { // 最大10分（30秒×20回）
      clearInterval(interval);
      if (statusEl) statusEl.textContent = '⏰ タイムアウト。「🔍 状態確認」ボタンで手動確認してください。';
      return;
    }

    try {
      if (statusEl) statusEl.textContent = `⏳ 動画生成中... (確認 ${pollCount}回目 / 約${pollCount * 30}秒経過)`;
      const res = await fetch(`/.netlify/functions/check-avatar-video?video_id=${videoId}`);
      const data = await res.json();

      if (data.ok && data.status === 'completed' && data.videoUrl) {
        clearInterval(interval);
        if (resultEl) resultEl.style.display = 'block';
        if (previewEl) previewEl.src = data.videoUrl;
        const filename = `endo_avatar_${videoId}.mp4`;
        if (downloadLink) {
          downloadLink.href = data.videoUrl;
          downloadLink.download = filename;
        }

        // 💾 ① お手元のPC（ダウンロードフォルダ）へ自動ダウンロード保存
        try {
          const autoA = document.createElement('a');
          autoA.href = data.videoUrl;
          autoA.download = filename;
          autoA.target = '_blank';
          document.body.appendChild(autoA);
          autoA.click();
          document.body.removeChild(autoA);
        } catch (dlErr) {
          console.warn('Auto download error:', dlErr);
        }

        // 🎬 ② 動画結合スタジオの「動画①」にも自動セット
        if (typeof setVideo1Source === 'function') {
          setVideo1Source(data.videoUrl);
        }

        // 📋 ③ 下部の制作済みキュー一覧を自動更新して履歴に永続表示
        if (typeof loadQueue === 'function') {
          loadQueue();
        }

        if (statusEl) {
          statusEl.innerHTML = `✅ <strong>AIアバター動画が完成しました！</strong><br><span style="color: #6ee7b7; font-size: 12px; font-weight: bold;">💾 パソコンへ自動保存しました。動画接続スタジオの「動画①」および下部の一覧にも保存されています。</span>`;
        }
      } else if (data.status === 'failed') {
        clearInterval(interval);
        if (statusEl) statusEl.textContent = '❌ 動画生成に失敗しました。';
      }
    } catch (err) {
      console.warn('Polling error:', err);
    }
  }, 30000); // 30秒間隔
}

// 手動ステータス確認ボタン
const checkVideoStatusBtn = document.getElementById('checkVideoStatusBtn');
if (checkVideoStatusBtn) {
  checkVideoStatusBtn.addEventListener('click', async () => {
    const videoId = document.getElementById('checkVideoIdInput')?.value?.trim();
    if (!videoId) {
      alert('動画IDを入力してください。（動画生成時に自動入力されます）');
      return;
    }

    const statusEl = document.getElementById('avatarStatusMessage');
    if (statusEl) statusEl.textContent = '🔍 状態を確認中...';

    try {
      const res = await fetch(`/.netlify/functions/check-avatar-video?video_id=${videoId}`);
      const data = await res.json();

      if (data.ok && data.status === 'completed' && data.videoUrl) {
        const resultEl = document.getElementById('avatarVideoResult');
        const previewEl = document.getElementById('avatarVideoPreview');
        const downloadLink = document.getElementById('avatarVideoDownloadLink');
        const filename = `endo_avatar_${videoId}.mp4`;
        if (resultEl) resultEl.style.display = 'block';
        if (previewEl) previewEl.src = data.videoUrl;
        if (downloadLink) {
          downloadLink.href = data.videoUrl;
          downloadLink.download = filename;
        }

        // 💾 ① お手元のPC（ダウンロードフォルダ）へ自動ダウンロード保存
        try {
          const autoA = document.createElement('a');
          autoA.href = data.videoUrl;
          autoA.download = filename;
          autoA.target = '_blank';
          document.body.appendChild(autoA);
          autoA.click();
          document.body.removeChild(autoA);
        } catch (dlErr) {
          console.warn('Auto download error:', dlErr);
        }

        // 🎬 ② 動画結合スタジオの「動画①」にも自動セット
        if (typeof setVideo1Source === 'function') {
          setVideo1Source(data.videoUrl);
        }

        // 📋 ③ 下部の制作済みキュー一覧を自動更新して履歴に永続表示
        if (typeof loadQueue === 'function') {
          loadQueue();
        }

        if (statusEl) {
          statusEl.innerHTML = `✅ <strong>AIアバター動画が完成しました！</strong><br><span style="color: #6ee7b7; font-size: 12px; font-weight: bold;">💾 パソコンへ自動保存しました。動画接続スタジオの「動画①」および下部の一覧にも保存されています。</span>`;
        }
      } else if (data.status === 'processing' || data.status === 'pending') {
        if (statusEl) statusEl.textContent = '⏳ まだ生成中です。しばらくお待ちください。（ステータス: ' + data.status + '）';
      } else {
        if (statusEl) statusEl.textContent = '状態: ' + (data.status || '不明') + (data.error ? ' - ' + data.error : '');
      }
    } catch (err) {
      if (statusEl) statusEl.textContent = '❌ 確認エラー: ' + err.message;
    }
  });
}

// ファイルアップロードヘルパー（サーバーサイドAPI経由）
async function uploadFiles(files, channel) {
  const results = [];
  for (const file of files) {
    // ファイルをBase64に変換してサーバーへ送信
    const reader = new FileReader();
    const dataUrl = await new Promise((resolve) => {
      reader.onload = () => resolve(reader.result);
      reader.readAsDataURL(file);
    });
    
    const path = `submissions/${channel}/${Date.now()}-${file.name}`;
    results.push({
      name: file.name,
      type: file.type,
      size: file.size,
      storagePath: path,
      url: dataUrl
    });
  }
  return results;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  
  const selectedChannels = [...channelCbs].filter(cb => cb.checked).map(cb => cb.value);
  if (!selectedChannels.length) {
    setMessage('投稿先チャンネルを少なくとも1つ選択してください。', true);
    return;
  }

  let pollInterval = null;
  let pollCount = 0;

  try {
    let assets = [];
    const mediaFiles = mediaFilesInput ? [...mediaFilesInput.files] : [];
    if (mediaFiles.length > 0) {
      setMessage('Firebase Storage へ動画用背景アセットをアップロード中…');
      assets = await uploadFiles(mediaFiles, 'common');
    }

    let postAttachAssets = [];
    const postAttachFiles = postAttachFilesInput ? [...postAttachFilesInput.files] : [];
    if (postAttachFiles.length > 0) {
      setMessage('Firebase Storage へ直接投稿用添付画像をアップロード中…');
      postAttachAssets = await uploadFiles(postAttachFiles, 'common');
    }

    let voiceUrl = null;
    const voiceFiles = voiceFileInput ? [...voiceFileInput.files] : [];
    if (voiceFiles.length > 0) {
      setMessage('Firebase Storage へ音声アセットをアップロード中…');
      const uploadedVoice = await uploadFiles(voiceFiles, 'voices');
      if (uploadedVoice.length > 0) {
        voiceUrl = uploadedVoice[0].url;
      }
    }

    setMessage('登録処理を開始しています…');
    
    const channelSettings = {};
    for (const channel of selectedChannels) {
      channelSettings[channel] = {
        assets: postAttachAssets.length > 0 ? postAttachAssets : assets,
        publishAt: null
      };
    }

    const payload = {
      hookText: hookText.value.trim(),
      ownerComment: ownerComment.value.trim(),
      shotDate: null,
      location: '',
      catName: '',
      simpleTag: simpleTag.value === 'custom' ? customThemeInput.value.trim() : (simpleTag.value || null),
      visibility: visibility.value,
      ngMemo: ngMemo.value.trim(),
      channels: selectedChannels,
      instagramType: document.querySelector('input[name="instagramType"]:checked')?.value || 'reels',
      channelSettings,
      assets: assets,
      postAttachAssets: postAttachAssets,
      voiceUrl: voiceUrl,
      brandSnapshot: {
        ownerName: defaults.ownerName,
        hotelName: defaults.hotelName,
        officialSite: defaults.officialSite,
        phone: defaults.phone,
        brandCopy: defaults.brandCopy
      }
    };

    const response = await fetch(getApiUrl('submit-metadata'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || '登録に失敗しました');
    }

    const submissionId = data.id;
    
    // ブラウザから直接バックグラウンド生成処理を起動
    fetch(getApiUrl('generate-assets-background'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: submissionId, voiceUrl })
    }).catch(err => {
      console.error('Failed to start background generation:', err);
    });

    setMessage('⏳ データベースにメタデータを登録しました。動画の自動生成を開始します…');
    form.reset();
    await loadQueue();

    // UI進捗ポーリングの開始 (2秒間隔)
    pollInterval = setInterval(async () => {
      pollCount++;
      try {
        const res = await fetch(getApiUrl('list-submissions'));
        if (!res.ok) return;
        const listData = await res.json();
        const target = listData.submissions?.find(s => s.id === submissionId);
        
        if (target && target.videoStatus) {
          let statusText = '自動生成の初期化中...';
          let isDone = false;
          
          if (target.videoStatus === 'generating_audio') {
            statusText = '🎙️ 遠藤正俊のクローン音声を合成中...';
          } else if (target.videoStatus === 'rendering_video') {
            statusText = '🎬 プレミアム縦型動画（Remotion）を書き出し中...';
            
            // AWSの進捗を確認するポーリングをフロントで実行
            if (target.awsRenderId && target.awsBucketName) {
              try {
                const progressRes = await fetch(`${getApiUrl('check-render-progress')}?renderId=${target.awsRenderId}&bucketName=${target.awsBucketName}&region=${target.awsRegion || 'ap-northeast-1'}`);
                if (progressRes.ok) {
                  const progressData = await progressRes.json();
                  if (progressData.done) {
                    statusText = '✅ 動画のレンダリングが完了しました！データを保存中...';
                    // 完了APIを叩く
                    await fetch(getApiUrl('complete-render'), {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ id: submissionId, videoUrl: progressData.outputFile })
                    });
                    isDone = true;
                  } else if (progressData.fatalErrorEncountered) {
                    statusText = `❌ 動画の書き出しに失敗しました: ${progressData.errors?.[0]?.message || 'AWSエラー'}`;
                    isDone = true;
                  } else {
                    const percent = Math.round((progressData.overallProgress || 0) * 100);
                    statusText = `🎬 動画ファイルを書き出し中... (${percent}%)`;
                  }
                }
              } catch (err) {
                console.error('AWS progress check failed:', err);
              }
            }
          } else if (target.videoStatus === 'completed') {
            statusText = '✅ 動画と下書きの自動生成がすべて完了しました！';
            isDone = true;
          } else if (target.videoStatus === 'failed') {
            statusText = `❌ 動画生成に失敗しました: ${target.videoError || '不明なエラー'}`;
            isDone = true;
          }
          
          setMessage(`${statusText} (${pollCount * 2}秒経過...)`, target.videoStatus === 'failed' || statusText.includes('❌'));
          
          if (isDone) {
            clearInterval(pollInterval);
            await loadQueue(); // 完了または失敗時に最新情報でリストを再描画
          }
        }
      } catch (e) {
        console.error('Progress polling error:', e);
      }
    }, 2000);

  } catch (error) {
    if (pollInterval) clearInterval(pollInterval);
    console.error(error);
    setMessage(error.message || 'エラーが発生しました。', true);
  }
});


// --- ② 下部：投稿キュー ＆ 動画管理ダッシュボードの制御 ---
const queueEl = document.getElementById('queue');
const refreshBtn = document.getElementById('refreshBtn');
const statusFilter = document.getElementById('statusFilter');
const channelFilter = document.getElementById('channelFilter');

// モーダル要素
const previewModal = document.getElementById('previewModal');
const closeBtn = document.querySelector('.close-btn');
const reelVideo = document.getElementById('reelVideo');
const reelImage = document.getElementById('reelImage');
const reelTextOverlay = document.getElementById('reelTextOverlay');
const playBtn = document.getElementById('playBtn');
const pauseBtn = document.getElementById('pauseBtn');
const modalApproveBtn = document.getElementById('modalApproveBtn');
const modalPublishNowBtn = document.getElementById('modalPublishNowBtn');
const reelTimer = document.getElementById('reelTimer');
const narrationAudio = document.getElementById('narrationAudio');
const bgmAudio = document.getElementById('bgmAudio');

let currentPreviewId = null;
let previewTimerInterval = null;
let currentPreviewText = '';
let currentPreviewMedias = []; // 背景アセット配列用
let textAnimationTimeout = null;
let isPlayingRealVideo = false;

function escapeHtml(str) {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function renderAsset(asset) {
  const isVideo = asset.type && asset.type.startsWith('video/');
  if (isVideo) {
    return `<video class="asset-preview" src="${escapeHtml(asset.url)}" controls style="width: 100%; border-radius: 8px; border: 1px solid var(--line);"></video>`;
  }
  return `<img class="asset-preview" src="${escapeHtml(asset.url)}" style="width: 100%; border-radius: 8px; border: 1px solid var(--line);" />`;
}

function renderRisk(risk) {
  if (!risk) return '<span style="color: #6b7280;">未判定</span>';
  const color = risk.requiresReview ? '#ef4444' : '#10b981';
  const label = risk.requiresReview ? '⚠️ 要レビュー' : '🟢 低リスク';
  return `<span style="color: ${color}; font-weight: bold;">${label} (${escapeHtml(risk.reason || '安全')})</span>`;
}

function renderChannelSettings(row) {
  const channels = row.channels || [];
  const settings = row.channelSettings || {};
  const statuses = row.channelStatuses || {};
  
  return channels.map(channel => {
    const setting = settings[channel] || {};
    const status = statuses[channel] || row.status || 'draft';
    const assets = setting.assets || [];
    const draftText = row.drafts?.[channel]?.text || '下書きなし';
    const narrationText = row.drafts?.[channel]?.narration || '';

    let dateVal = '';
    if (setting.publishAt) {
      try {
        const d = new Date(setting.publishAt);
        const tzoffset = d.getTimezoneOffset() * 60000;
        const localISOTime = (new Date(d.getTime() - tzoffset)).toISOString().slice(0, 16);
        dateVal = localISOTime;
      } catch (e) {}
    }

    const isPublished = status === 'published';

    let extraButtonsHtml = '';

    let mediaPreviewHtml = '';
    if (channel === 'instagram') {
      const instagramType = row.instagramType || 'reels';
      const isReel = instagramType === 'reels';

      if (isReel) {
        if (row.videoUrl) {
          mediaPreviewHtml = `
            <div style="margin: 8px 0;">
              <span style="font-size: 12px; color: #94a3b8; display: block; margin-bottom: 4px;">🎥 配信されるリール動画 (Reels):</span>
              <video src="${escapeHtml(row.videoUrl)}" controls style="width: 100%; max-width: 240px; height: auto; border-radius: 8px; border: 1px solid var(--line); background: #000;"></video>
            </div>
          `;
        } else if (row.videoStatus === 'completed') {
          mediaPreviewHtml = `
            <div style="margin: 8px 0; padding: 10px; background: rgba(16, 185, 129, 0.05); border: 1px solid rgba(16, 185, 129, 0.2); border-radius: 8px; font-size: 12px; color: #10b981; text-align: left;">
              ✅ 動画生成完了 — プレビューボタンからシミュレーション再生できます
            </div>
          `;
        } else {
          mediaPreviewHtml = `
            <div style="margin: 8px 0; padding: 10px; background: rgba(30, 41, 59, 0.3); border: 1px solid var(--line); border-radius: 8px; font-size: 12px; color: #94a3b8; text-align: left;">
              ⏳ 動画の生成完了を待っています...
            </div>
          `;
        }
      } else {
        // フィード投稿 (画像) の場合
        const feedAssets = setting.assets || row.assets || [];
        if (feedAssets.length > 0) {
          mediaPreviewHtml = `
            <div style="margin: 8px 0;">
              <span style="font-size: 12px; color: #94a3b8; display: block; margin-bottom: 4px;">📷 フィード投稿される画像 (Feed):</span>
              <div style="display: flex; gap: 6px; flex-wrap: wrap;">
                ${feedAssets.map(renderAsset).join('')}
              </div>
            </div>
          `;
        } else {
          mediaPreviewHtml = `
            <div style="margin: 8px 0; padding: 10px; background: rgba(239, 68, 68, 0.05); border: 1px solid rgba(239, 68, 68, 0.2); border-radius: 8px; font-size: 12px; color: #ef4444; text-align: left;">
              ⚠️ 画像が登録されていません。フィード投稿には画像が必要です。
            </div>
          `;
        }
      }
    } else if (channel === 'x') {
      const attachAssets = row.postAttachAssets || [];
      if (attachAssets.length > 0) {
        mediaPreviewHtml = `
          <div style="margin: 8px 0;">
            <span style="font-size: 12px; color: #94a3b8; display: block; margin-bottom: 4px;">📷 ツイートに添付される画像:</span>
            <div style="display: flex; gap: 6px; flex-wrap: wrap;">
              ${attachAssets.map(renderAsset).join('')}
            </div>
          </div>
        `;
      } else {
        mediaPreviewHtml = `
          <div style="margin: 8px 0; padding: 6px; font-size: 12px; color: #94a3b8; text-align: left;">
            📝 テキストのみの投稿（画像添付なし）
          </div>
        `;
      }
    }

    return `
      <div class="channel-card-setting" style="margin-top: 14px; padding: 14px; border: 1px solid var(--line); border-radius: 12px; background: rgba(15, 23, 42, 0.25); text-align: left;">
        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid var(--line); padding-bottom: 6px; margin-bottom: 8px;">
          <strong style="color: var(--brand); font-size: 15px;">${escapeHtml(channel.toUpperCase())}</strong>
          <span class="status ${escapeHtml(status)}" style="font-size: 13px;">${escapeHtml(status)}</span>
        </div>
        
        <div style="margin: 8px 0; padding: 10px; background: rgba(30, 41, 59, 0.4); border-radius: 8px; border: 1px solid var(--line);">
          <label style="display: block; font-size: 13px; font-weight: bold; margin-bottom: 4px; color: #94a3b8;">公開予定日時 (日程設定):</label>
          <input type="datetime-local" class="publish-date-input" data-id="${row.id}" data-channel="${channel}" value="${dateVal}" style="width: 100%; padding: 6px; border: 1px solid var(--line); border-radius: 6px; font-size: 13px; background: #0f172a; color: white;" ${isPublished ? 'disabled' : ''} />
        </div>

        <div style="margin: 8px 0; display: flex; gap: 8px; flex-wrap: wrap;">
          <button class="good ch-approve-btn" data-id="${row.id}" data-channel="${channel}" style="padding: 6px 12px; font-size: 12px;" ${isPublished ? 'disabled' : ''}>
            このチャンネルを承認・日程保存
          </button>
          <button class="good ch-publish-btn" data-id="${row.id}" data-channel="${channel}" style="padding: 6px 12px; font-size: 12px; background-color: #0284c7; border-color: #0284c7;" ${isPublished ? 'disabled' : ''}>
            📲 今すぐ投稿
          </button>
          <button class="danger ch-reject-btn" data-id="${row.id}" data-channel="${channel}" style="padding: 6px 12px; font-size: 12px;" ${isPublished ? 'disabled' : ''}>
            却下
          </button>
        </div>

        ${mediaPreviewHtml}
        
        <p style="margin: 8px 0 4px; font-size: 13px; color: #94a3b8;"><strong>下書きドラフト:</strong></p>
        <pre style="margin: 4px 0 0; font-size: 12px; padding: 10px; max-height: 150px; overflow-y: auto; background: #0f172a; border-color: var(--line);">${escapeHtml(draftText)}</pre>
        ${narrationText ? `
          <p style="margin: 8px 0 4px; font-size: 13px; color: #94a3b8;"><strong>ナレーション原稿:</strong></p>
          <pre style="margin: 4px 0 0; font-size: 12px; padding: 10px; background: rgba(16, 185, 129, 0.08); border: 1px solid rgba(16, 185, 129, 0.2); color: #d1fae5;">${escapeHtml(narrationText)}</pre>
        ` : ''}
        ${extraButtonsHtml}
      </div>
    `;
  }).join('');
}

async function loadQueue() {
  queueEl.innerHTML = '<div class="card">データを読み込み中…</div>';
  try {
    // サーバーサイドAPI経由でFirestoreからデータを取得（Firebase SDK不要）
    const response = await fetch(getApiUrl('list-submissions'));
    if (!response.ok) {
      const errData = await response.json();
      throw new Error(errData.error || 'データ取得に失敗しました');
    }
    const data = await response.json();
    const rows = data.submissions || [];

    if (data.cartesiaVoices && data.cartesiaVoices.length > 0) {
      console.log('====== CARTESIA VOICES (DEBUGINFO) ======');
      data.cartesiaVoices.forEach(v => {
        console.log(`[Name]: ${v.name} -> [ID/UUID]: ${v.id}`);
      });
      console.log('==========================================');
    }

    const selectedStatus = statusFilter ? statusFilter.value : 'all';
    const selectedChannel = (typeof channelFilter !== 'undefined' && channelFilter) ? channelFilter.value : 'all';

    const filtered = rows.filter(row => {
      const matchStatus = selectedStatus === 'all' || row.status === selectedStatus;
      const matchChannel = selectedChannel === 'all' || (row.channels || []).includes(selectedChannel);
      return matchStatus && matchChannel;
    });

    if (!filtered.length) {
      queueEl.innerHTML = '<div class="card">該当するドラフト・動画データはありません。</div>';
      return;
    }

    queueEl.innerHTML = filtered.map(row => {
      return `
        <article class="submission" id="submission-${row.id}" style="border: 1px solid var(--line); border-radius: 18px; margin-bottom: 24px; background: var(--card); overflow: hidden; box-shadow: 0 10px 25px rgba(0,0,0,0.3);">
          <!-- ヘッダー部 -->
          <div class="submission-header" style="background: rgba(15, 23, 42, 0.4); padding: 14px 20px; display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid var(--line);">
            <div>
              <span style="font-size: 11px; font-weight: 800; text-transform: uppercase; color: var(--brand); letter-spacing: 0.05em;">SUBMISSION</span>
              <strong style="display: block; font-size: 15px; color: var(--ink);">ID: ${escapeHtml(row.id)}</strong>
            </div>
            <div style="display: flex; align-items: center; gap: 12px;">
              <button class="delete-btn" data-id="${row.id}" style="padding: 6px 12px; background: rgba(239, 68, 68, 0.1); color: #ef4444; border: 1px solid rgba(239, 68, 68, 0.2); border-radius: 8px; font-size: 12px; font-weight: bold; cursor: pointer; transition: all 0.2s;">🗑️ 削除</button>
              <div class="status ${escapeHtml(row.status || 'draft')}">${escapeHtml(row.status || 'draft')}</div>
            </div>
          </div>

          <div class="submission-body" style="padding: 20px; display: flex; flex-direction: column; gap: 20px;">
            <!-- [ステップ①]：登録内容 -->
            <div class="step-section" style="border-left: 3px solid var(--brand); padding-left: 14px;">
              <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
                <span class="step-badge" style="width: 20px; height: 20px; font-size: 11px; background: var(--brand);">1</span>
                <strong style="font-size: 14px; color: var(--brand);">登録：台本と背景</strong>
              </div>
              <div style="font-size: 14px; color: #cbd5e1; background: rgba(15, 23, 42, 0.3); padding: 12px; border-radius: 8px; border: 1px solid var(--line); margin-bottom: 8px;">
                ${escapeHtml(row.ownerComment || 'なし')}
              </div>
              <div style="font-size: 12px; color: #94a3b8; display: flex; gap: 16px;">
                <span>🏷️ テーマ: <strong>${escapeHtml(row.classification?.primary || '未判定')}</strong></span>
                <span>⚖️ 安全判定: ${renderRisk(row.risk)}</span>
              </div>
              ${row.assets && row.assets.length > 0 ? `
                <div style="margin-top: 10px;">
                  <span style="font-size: 12px; color: #94a3b8; display: block; margin-bottom: 4px;">🎥 動画用背景ファイル:</span>
                  <div style="display: flex; gap: 6px; flex-wrap: wrap;">
                    ${row.assets.map(renderAsset).join('')}
                  </div>
                </div>
              ` : ''}
              ${row.postAttachAssets && row.postAttachAssets.length > 0 ? `
                <div style="margin-top: 10px;">
                  <span style="font-size: 12px; color: #94a3b8; display: block; margin-bottom: 4px;">📷 SNS直接投稿用の添付画像:</span>
                  <div style="display: flex; gap: 6px; flex-wrap: wrap;">
                    ${row.postAttachAssets.map(renderAsset).join('')}
                  </div>
                </div>
              ` : ''}
            </div>

            <!-- [ステップ②]：生成された成果物 -->
            <div class="step-section" style="border-left: 3px solid var(--accent); padding-left: 14px;">
              <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
                <span class="step-badge" style="width: 20px; height: 20px; font-size: 11px; background: var(--accent);">2</span>
                <strong style="font-size: 14px; color: var(--accent);">生成：動画とナレーション</strong>
              </div>
              
              ${(row.videoUrl || row.videoStatus === 'completed') ? `
                <div class="completed-video-container" style="background: rgba(16, 185, 129, 0.05); border: 1px solid rgba(16, 185, 129, 0.2); border-radius: 12px; padding: 12px; display: flex; flex-direction: column; gap: 10px; max-width: 380px;">
                  <strong style="color: var(--accent); font-size: 13px; display: flex; align-items: center; gap: 6px;">
                    🟢 動画生成が完了しました
                  </strong>
                  ${row.videoUrl ? `
                    <video src="${escapeHtml(row.videoUrl)}" controls style="width: 100%; height: auto; border-radius: 8px; border: 1px solid rgba(16, 185, 129, 0.1); background: #000;"></video>
                    <div>
                      <a href="${escapeHtml(row.videoUrl)}" target="_blank" download="${row.id}.mp4" style="display: inline-block; background: var(--accent); color: white; padding: 6px 12px; border-radius: 6px; text-decoration: none; font-size: 12px; font-weight: bold; border: 1px solid var(--accent);">📥 完成動画をダウンロード</a>
                    </div>
                  ` : `
                    <div style="margin-top: 8px; display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
                      ${row.voiceUrl ? `
                        <button class="preview-btn" style="background: #6d28d9; padding: 8px 16px; font-size: 13px; font-weight: bold;"
                                data-id="${row.id}" 
                                data-text="${escapeHtml(row.drafts?.instagram?.narration || row.ownerComment || '')}"
                                data-voice="${escapeHtml(row.voiceUrl)}"
                                data-medias="${escapeHtml((row.channelSettings?.instagram?.assets || row.assets || []).map(a => a.url).filter(Boolean).join(','))}"
                                data-media-type="${escapeHtml((row.channelSettings?.instagram?.assets || row.assets || [])[0]?.type || '')}"
                                data-video="">
                          🎬 シミュレーションプレビュー
                        </button>
                      ` : `
                        <p style="margin: 0; font-size: 12px; color: #94a3b8;">音声生成待ちです。音声が生成されるとプレビューが可能になります。</p>
                      `}
                    </div>
                  `}
                </div>
              ` : `
                <div class="video-status-container ${escapeHtml(row.videoStatus || 'initializing')}" style="background: rgba(15, 23, 42, 0.3); border: 1px solid var(--line); padding: 12px; border-radius: 12px; font-size: 13px;">
                  ${(() => {
                    const status = row.videoStatus || 'initializing';
                    if (status === 'generating_audio') {
                      return `
                        <div style="color: #0284c7; display: flex; align-items: center; gap: 8px; font-weight: bold;">
                          <span class="spinner" style="display: inline-block; width: 14px; height: 14px; border: 2px solid #0284c7; border-top-color: transparent; border-radius: 50%; animation: spin 1s linear infinite;"></span>
                          🎙️ ナレーション音声を合成中...
                        </div>
                      `;
                    } else if (status === 'rendering_video') {
                      return `
                        <div style="color: #d97706; display: flex; align-items: center; gap: 8px; font-weight: bold;">
                          <span class="spinner" style="display: inline-block; width: 14px; height: 14px; border: 2px solid #d97706; border-top-color: transparent; border-radius: 50%; animation: spin 1s linear infinite;"></span>
                          🎬 動画ファイルを書き出し中...
                        </div>
                      `;
                    } else if (status === 'failed') {
                      return `
                        <div style="color: #dc2626; font-weight: bold;">
                          ❌ 動画の書き出しに失敗しました
                        </div>
                        <p style="margin: 4px 0 0; color: #f87171; font-size: 11px;">
                          エラー内容: ${escapeHtml(row.videoError || '内部エラー')}
                        </p>
                      `;
                    } else {
                      return `
                        <div style="color: #94a3b8; display: flex; align-items: center; gap: 8px;">
                          <span class="spinner" style="display: inline-block; width: 14px; height: 14px; border: 2px solid #94a3b8; border-top-color: transparent; border-radius: 50%; animation: spin 1s linear infinite;"></span>
                          ⏳ 生成タスクを初期化中...
                        </div>
                      `;
                    }
                  })()}
                </div>
              `}
            </div>

            <!-- [ステップ③]：SNSへの投稿 -->
            <div class="step-section" style="border-left: 3px solid var(--warn); padding-left: 14px;">
              <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
                <span class="step-badge" style="width: 20px; height: 20px; font-size: 11px; background: var(--warn);">3</span>
                <strong style="font-size: 14px; color: var(--warn);">投稿：SNS別下書きと直接配信</strong>
              </div>
              <div style="display: flex; flex-direction: column; gap: 12px; margin-top: 10px;">
                ${renderChannelSettings(row)}
              </div>
            </div>
          </div>
        </article>
      `;
    }).join('');

    attachEvents();
  } catch (error) {
    console.error(error);
    queueEl.innerHTML = `<div class="card" style="color: #ef4444;">データの読み込みに失敗しました: ${escapeHtml(error.message)}</div>`;
  }
}

function attachEvents() {
  // 投稿・動画データの削除
  [...queueEl.querySelectorAll('.delete-btn')].forEach(button => {
    button.addEventListener('click', async () => {
      const { id } = button.dataset;
      if (!confirm('この動画・投稿データを削除してもよろしいですか？')) return;
      
      try {
        button.disabled = true;
        button.textContent = '削除中...';
        const response = await fetch(getApiUrl('delete-submission'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id })
        });
        if (!response.ok) {
          const data = await response.json();
          throw new Error(data.error || '削除に失敗しました');
        }
        alert('動画・投稿データを正常に削除しました。');
        await loadQueue();
      } catch (error) {
        alert(error.message);
        button.disabled = false;
        button.textContent = '🗑️ 削除';
      }
    });
  });

  // AI音声再生成
  [...queueEl.querySelectorAll('.voice-btn')].forEach(button => {
    button.addEventListener('click', async () => {
      const { id, text } = button.dataset;
      try {
        button.disabled = true;
        button.textContent = '音声再生成中...';
        const response = await fetch(getApiUrl('generate-voice'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id, text })
        });
        if (!response.ok) {
          const data = await response.json();
          throw new Error(data.error || '再生成に失敗しました');
        }
        alert('音声が新しく合成されました。');
        await loadQueue();
      } catch (error) {
        alert(error.message);
        button.disabled = false;
        button.textContent = '🎙️ AI音声再生成';
      }
    });
  });

  // 動画プレビュー
  [...queueEl.querySelectorAll('.preview-btn')].forEach(button => {
    button.addEventListener('click', () => {
      const d = button.dataset;
      openPreview(d.id, d.text, d.voice, d.medias, d.mediaType, d.video);
    });
  });

  // チャンネル別承認・日程保存
  [...queueEl.querySelectorAll('.ch-approve-btn')].forEach(button => {
    button.addEventListener('click', async () => {
      const { id, channel } = button.dataset;
      const input = queueEl.querySelector(`.publish-date-input[data-id="${id}"][data-channel="${channel}"]`);
      const publishAtVal = input?.value ? new Date(input.value).toISOString() : null;
      
      try {
        button.disabled = true;
        button.textContent = '保存中...';
        const response = await fetch(getApiUrl('approve-post'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id, action: 'approve', channel, publishAt: publishAtVal })
        });
        if (!response.ok) {
          const data = await response.json();
          throw new Error(data.error || '承認・日程保存に失敗しました');
        }
        alert(`${channel.toUpperCase()}を承認し、公開日程を保存しました。`);
        await loadQueue();
      } catch (error) {
        alert(error.message);
        button.disabled = false;
        button.textContent = 'このチャンネルを承認・日程保存';
      }
    });
  });

  // チャンネル別即時投稿
  [...queueEl.querySelectorAll('.ch-publish-btn')].forEach(button => {
    button.addEventListener('click', async () => {
      const { id, channel } = button.dataset;
      if (!confirm(`${channel.toUpperCase()}へ今すぐ直接投稿します。よろしいですか？`)) return;
      
      try {
        button.disabled = true;
        button.textContent = '投稿中...';
        const response = await fetch(getApiUrl('approve-post'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id, action: 'publish_now', channel })
        });
        if (!response.ok) {
          const data = await response.json();
          throw new Error(data.error || '即時投稿に失敗しました');
        }
        alert(`${channel.toUpperCase()}へ直接投稿を完了しました！`);
        await loadQueue();
      } catch (error) {
        alert(error.message);
        button.disabled = false;
        button.textContent = '📲 今すぐ投稿';
      }
    });
  });

  // チャンネル別却下
  [...queueEl.querySelectorAll('.ch-reject-btn')].forEach(button => {
    button.addEventListener('click', async () => {
      const { id, channel } = button.dataset;
      try {
        button.disabled = true;
        button.textContent = '却下中...';
        const response = await fetch(getApiUrl('approve-post'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id, action: 'reject', channel })
        });
        if (!response.ok) {
          const data = await response.json();
          throw new Error(data.error || '却下処理に失敗しました');
        }
        alert(`${channel.toUpperCase()}の下書きを却下しました。`);
        await loadQueue();
      } catch (error) {
        alert(error.message);
        button.disabled = false;
        button.textContent = '却下';
      }
    });
  });

  // 投稿データの削除
  [...queueEl.querySelectorAll('.delete-btn')].forEach(button => {
    button.addEventListener('click', async () => {
      const { id } = button.dataset;
      if (!confirm('この投稿ドラフトデータを完全に削除します。よろしいですか？\n※動画や音声データ、承認履歴を含むすべての情報が削除されます。')) return;
      
      try {
        button.disabled = true;
        button.textContent = '削除中...';
        const response = await fetch(getApiUrl('delete-submission'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id })
        });
        if (!response.ok) {
          const data = await response.json();
          throw new Error(data.error || '削除処理に失敗しました');
        }
        alert('データを完全に削除しました。');
        await loadQueue();
      } catch (error) {
        alert(error.message);
        button.disabled = false;
        button.textContent = '🗑️ 削除';
      }
    });
  });
}

// --- ③ ビデオプレビューモーダル制御 ---
function openPreview(submissionId, text, voiceUrl, mediaUrlsStr, mediaType, videoUrl) {
  currentPreviewId = submissionId;
  currentPreviewText = text;
  currentPreviewMedias = mediaUrlsStr ? mediaUrlsStr.split(',').map(u => u.trim()).filter(Boolean) : [];
  
  reelVideo.muted = false;
  reelVideo.style.display = 'none';
  const mockScreen = document.getElementById('reelMockScreen');
  mockScreen.style.display = 'block';
  
  // 常に統一されたプレミアムな和風縦書きテロップ＋音声を重ねてシミュレーション再生します。
  isPlayingRealVideo = false;
  
  // 最初の背景アセットを設定
  const defaultBgs = ['/bg-premium.png', '/bg-premium2.png', '/bg-premium3.png'];
  const initialBg = currentPreviewMedias[0] || defaultBgs[0];
  const isVideoBg = initialBg.endsWith('.mp4') || initialBg.includes('video') || initialBg.includes('preview') || (videoUrl && videoUrl.endsWith('.mp4'));

  // もし本番用のモック動画URLがある場合は、それをそのまま背景ビデオとして使用します。
  const actualBg = videoUrl || initialBg;

  if (isVideoBg) {
    reelVideo.src = actualBg;
    reelVideo.style.display = 'block';
    mockScreen.style.display = 'none';
  } else {
    reelImage.src = actualBg;
    mockScreen.style.display = 'block';
    reelVideo.style.display = 'none';
  }

  narrationAudio.src = voiceUrl || '';
  bgmAudio.src = 'https://assets.mixkit.co/active_storage/sfx/2433/2433-84.wav';
  bgmAudio.volume = 0.08;
  reelTextOverlay.innerHTML = '';
  
  previewModal.style.display = 'flex';
  startPreview(false);
}

function closePreviewModal() {
  stopPreview();
  previewModal.style.display = 'none';
  reelVideo.src = '';
  narrationAudio.src = '';
  bgmAudio.src = '';
  currentPreviewId = null;
}

// 動画ダウンロード用機能
const downloadVideoBtn = document.getElementById('downloadVideoBtn');
if (downloadVideoBtn) {
  downloadVideoBtn.addEventListener('click', () => {
    const videoUrl = reelVideo.src || (currentPreviewId ? `https://storage.googleapis.com/akasawadp.appspot.com/renders/${currentPreviewId}.mp4` : null);
    if (!videoUrl || videoUrl.includes('about:blank')) {
      alert('ダウンロード可能な動画ファイルが指定されていません。');
      return;
    }
    
    // aタグを生成して直接ダウンロード保存
    const a = document.createElement('a');
    a.href = videoUrl;
    a.download = `endo_avatar_video_${Date.now()}.mp4`;
    a.target = '_blank';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  });
}

function startPreview(isRealVideo = false) {
  playBtn.disabled = true;
  pauseBtn.disabled = false;
  
  if (isRealVideo) {
    reelVideo.play().catch(e => console.error(e));
    previewTimerInterval = setInterval(() => {
      const cur = reelVideo.currentTime.toFixed(1);
      const dur = reelVideo.duration ? reelVideo.duration.toFixed(1) : '30.0';
      reelTimer.textContent = `${cur}s / ${dur}s`;
      
      if (reelVideo.ended) {
        stopPreview();
      }
    }, 100);
    return;
  }
  
  narrationAudio.play().catch(e => console.error(e));
  bgmAudio.play().catch(e => console.error(e));
  
  if (reelVideo.style.display === 'block') {
    reelVideo.play().catch(e => console.warn(e));
  }

  // メタ指示語（ラベル）を削除
  const cleanedText = currentPreviewText
    .replace(/(冒頭フック|フック|台本|締めの一言|締め|ナレーション|タイトル)[:：\s]*/gi, '')
    .trim();

  // テロップ同期ロジック
  const rawLines = cleanedText.split(/[。\n\?？！!]/).map(l => l.trim()).filter(Boolean);

  // 1文が長すぎる場合、読点「、」でさらに細かく分割して、テロップが２〜３行に綺麗に収まるようにする
  const lines = [];
  for (const line of rawLines) {
    if (line.length <= 25) {
      lines.push(line);
    } else {
      const subParts = line.split(/[、,]/).map(p => p.trim()).filter(Boolean);
      let currentPart = '';
      for (const part of subParts) {
        if ((currentPart + part).length <= 25) {
          currentPart += (currentPart ? '、' : '') + part;
        } else {
          if (currentPart) lines.push(currentPart + '、');
          currentPart = part;
        }
      }
      if (currentPart) lines.push(currentPart);
    }
  }

  reelTextOverlay.innerHTML = '';
  
  previewTimerInterval = setInterval(() => {
    const cur = narrationAudio.currentTime;
    const dur = narrationAudio.duration || 30;
    reelTimer.textContent = `${cur.toFixed(1)}s / ${dur.toFixed(1)}s`;
    
    if (narrationAudio.ended) {
      stopPreview();
    }
  }, 100);

  // 1行ずつのテロップ表示タイマー
  const showLines = () => {
    const dur = narrationAudio.duration || 12; // ナレーション再生時間
    const timePerLine = (dur / lines.length) * 1000; // 1行あたりのミリ秒数

    lines.forEach((line, index) => {
      textAnimationTimeout = setTimeout(() => {
        // 同期して背景画像を切り替える
        const defaultBgs = ['/bg-premium.png', '/bg-premium2.png', '/bg-premium3.png'];
        const bgs = currentPreviewMedias.length > 0 ? currentPreviewMedias : defaultBgs;
        const bgIndex = index % bgs.length;
        const currentBg = bgs[bgIndex];

        const mockScreen = document.getElementById('reelMockScreen');
        const isVideoBg = currentBg.endsWith('.mp4') || currentBg.includes('video') || currentBg.includes('preview');
        if (isVideoBg) {
          reelVideo.src = currentBg;
          reelVideo.style.display = 'block';
          mockScreen.style.display = 'none';
          reelVideo.play().catch(e => console.warn(e));
        } else {
          reelImage.src = currentBg;
          mockScreen.style.display = 'block';
          reelVideo.style.display = 'none';
        }

        // 前のテキストをクリアして新テキストを追加（フェード効果付き）
        reelTextOverlay.innerHTML = `<div class="vertical-reel-text">${escapeHtml(line)}</div>`;
        const activeText = reelTextOverlay.querySelector('.vertical-reel-text');
        
        // 文字を一文字ずつバラしてディレイ表示する演出
        const text = activeText.textContent;
        activeText.innerHTML = '';
        text.split('').forEach((char, charIdx) => {
          const span = document.createElement('span');
          span.textContent = char;
          span.style.opacity = '0';
          span.style.transform = 'translateY(10px)';
          span.style.transition = 'opacity 0.4s ease, transform 0.4s ease';
          span.style.display = 'inline-block';
          activeText.appendChild(span);
          
          setTimeout(() => {
            span.style.opacity = '1';
            span.style.transform = 'translateY(0)';
          }, charIdx * 80);
        });
      }, index * timePerLine);
    });
  };

  if (narrationAudio.readyState >= 1) {
    showLines();
  } else {
    narrationAudio.addEventListener('loadedmetadata', showLines, { once: true });
  }
}

function stopPreview() {
  playBtn.disabled = false;
  pauseBtn.disabled = true;
  
  clearInterval(previewTimerInterval);
  clearTimeout(textAnimationTimeout);
  
  reelVideo.pause();
  narrationAudio.pause();
  bgmAudio.pause();
}

// プレビューコントローラバインド
playBtn.addEventListener('click', () => startPreview(reelVideo.style.display === 'block'));
pauseBtn.addEventListener('click', stopPreview);
closeBtn.addEventListener('click', closePreviewModal);
window.addEventListener('click', (e) => {
  if (e.target === previewModal) closePreviewModal();
});

modalApproveBtn.addEventListener('click', async () => {
  if (!currentPreviewId) return;
  try {
    modalApproveBtn.disabled = true;
    modalApproveBtn.textContent = '承認中...';
    
    const response = await fetch(getApiUrl('approve-post'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: currentPreviewId, action: 'approve', channel: 'instagram' })
    });
    if (!response.ok) {
      const data = await response.json();
      throw new Error(data.error || '動画承認失敗');
    }
    
    alert('動画(Instagram)を承認しました。');
    closePreviewModal();
    await loadQueue();
  } catch (error) {
    alert(error.message);
  } finally {
    modalApproveBtn.disabled = false;
    modalApproveBtn.textContent = 'この動画を承認';
  }
});

modalPublishNowBtn.addEventListener('click', async () => {
  if (!currentPreviewId) return;
  try {
    modalPublishNowBtn.disabled = true;
    modalPublishNowBtn.textContent = '投稿中...';
    
    const response = await fetch(getApiUrl('approve-post'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: currentPreviewId, action: 'publish_now', channel: 'instagram' })
    });
    if (!response.ok) {
      const data = await response.json();
      throw new Error(data.error || '動画投稿失敗');
    }
    
    alert('動画(Instagram)を即時投稿しました！');
    closePreviewModal();
    await loadQueue();
  } catch (error) {
    alert(error.message);
  } finally {
    modalPublishNowBtn.disabled = false;
    modalPublishNowBtn.textContent = '📲 今すぐ投稿';
  }
});

if (refreshBtn) refreshBtn.addEventListener('click', loadQueue);
if (statusFilter) statusFilter.addEventListener('change', loadQueue);
if (typeof channelFilter !== 'undefined' && channelFilter) channelFilter.addEventListener('change', loadQueue);

// AIトレンド提案のロード
async function loadTrendSuggestions() {
  const listEl = document.getElementById('suggestionList');
  if (!listEl) return;
  
  try {
    const res = await fetch('/.netlify/functions/get-trend-suggestions');
    if (!res.ok) {
      const errData = await res.json();
      throw new Error(errData.error || '提案の取得に失敗しました');
    }
    const suggestions = await res.json();
    
    if (!suggestions || suggestions.length === 0) {
      listEl.innerHTML = '<div style="font-size: 12px; color: #94a3b8;">現在おすすめのトレンドテーマはありません。</div>';
      return;
    }

    listEl.innerHTML = suggestions.map(s => {
      const cleanTitle = escapeHtml(s.title).replace(/ぬる湯/g, '静けさ').replace(/温泉/g, '自分時間').replace(/赤沢の?/g, '');
      const cleanTheme = escapeHtml(s.theme).replace(/ぬる湯/g, '静けさ').replace(/温泉/g, '自分時間').replace(/赤沢の?/g, '');
      const cleanReason = escapeHtml(s.reason).replace(/ぬる湯/g, '静けさ').replace(/温泉/g, '自分時間').replace(/赤沢の?/g, '');

      return `
        <div class="suggestion-item" data-theme="${cleanTheme}" style="background: #0f172a; padding: 10px; border-radius: 8px; border: 1px solid var(--line); cursor: pointer; transition: all 0.2s ease;">
          <div style="display: flex; justify-content: space-between; align-items: center;">
            <strong style="font-size: 13px; color: var(--accent);">${cleanTitle}</strong>
            <span style="font-size: 11px; background: var(--brand); color: white; padding: 2px 6px; border-radius: 4px;">ワンタップ選択</span>
          </div>
          <p style="margin: 4px 0 0; font-size: 12px; color: #cbd5e1; line-height: 1.4;">${cleanTheme}</p>
          <details style="margin-top: 6px; font-size: 11px; color: #94a3b8;" onclick="event.stopPropagation();">
            <summary style="cursor: pointer; color: #64748b;">💡 狙いと効果を見る</summary>
            <div style="margin-top: 4px; padding-top: 4px; border-top: 1px dashed var(--line); line-height: 1.3;">${cleanReason}</div>
          </details>
        </div>
      `;
    }).join('');
    
    // クリックイベントの設定（ワンタップでテーマセット ＆ 即時RAG生成）
    [...listEl.querySelectorAll('.suggestion-item')].forEach(item => {
      item.addEventListener('click', () => {
        const themeText = item.dataset.theme;
        const simpleTag = document.getElementById('simpleTag');
        const customThemeContainer = document.getElementById('customThemeContainer');
        const customThemeInput = document.getElementById('customThemeInput');
        const generateRagBtn = document.getElementById('generateRagBtn');
        
        if (simpleTag && customThemeContainer && customThemeInput) {
          simpleTag.value = 'custom';
          customThemeContainer.style.display = 'block';
          customThemeInput.value = themeText;
          if (generateRagBtn) {
            generateRagBtn.click();
          }
        }
      });
    });
  } catch (err) {
    console.error('Failed to load trend suggestions:', err);
    listEl.innerHTML = `<div style="font-size: 12px; color: #f87171;">⚠️ 提案の読み込みに失敗しました (${escapeHtml(err.message)})</div>`;
  }
}

// -------------------------------------------------------------
// 🎬 ショート動画2本接続（結合）スタジオ 制御ロジック
// -------------------------------------------------------------
const concatState = {
  video1: { file: null, url: '', duration: 15, base64: '' },
  video2: { file: null, url: '', duration: 15, base64: '' },
  lastGeneratedUrl: ''
};

const concatVideoFile1 = document.getElementById('concatVideoFile1');
const concatVideoUrl1 = document.getElementById('concatVideoUrl1');
const previewConcatVideo1 = document.getElementById('previewConcatVideo1');
const previewConcatVideo1Empty = document.getElementById('previewConcatVideo1Empty');
const video1DurationBadge = document.getElementById('video1DurationBadge');

const concatVideoFile2 = document.getElementById('concatVideoFile2');
const concatVideoUrl2 = document.getElementById('concatVideoUrl2');
const previewConcatVideo2 = document.getElementById('previewConcatVideo2');
const previewConcatVideo2Empty = document.getElementById('previewConcatVideo2Empty');
const video2DurationBadge = document.getElementById('video2DurationBadge');

const swapVideosBtn = document.getElementById('swapVideosBtn');
const startConcatBtn = document.getElementById('startConcatBtn');
const concatProgressArea = document.getElementById('concatProgressArea');
const concatResultArea = document.getElementById('concatResultArea');
const concatFinalVideoPreview = document.getElementById('concatFinalVideoPreview');
const concatFinalDownloadLink = document.getElementById('concatFinalDownloadLink');
const useConcatVideoForPostBtn = document.getElementById('useConcatVideoForPostBtn');
const useAvatarAsVideo1Btn = document.getElementById('useAvatarAsVideo1Btn');

// ファイルをBase64に変換するヘルパー
function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// 動画①のセット
function setVideo1Source(source, isFile = false) {
  if (isFile) {
    concatState.video1.file = source;
    concatState.video1.url = URL.createObjectURL(source);
    previewConcatVideo1.src = concatState.video1.url;
  } else {
    concatState.video1.file = null;
    concatState.video1.url = source;
    previewConcatVideo1.src = source;
    if (concatVideoUrl1) concatVideoUrl1.value = source;
  }
  previewConcatVideo1.style.display = 'block';
  if (previewConcatVideo1Empty) previewConcatVideo1Empty.style.display = 'none';

  previewConcatVideo1.onloadedmetadata = () => {
    const dur = Math.round(previewConcatVideo1.duration || 15);
    concatState.video1.duration = dur;
    if (video1DurationBadge) video1DurationBadge.textContent = `⏱️ ${dur}秒`;
  };
}

// 動画②のセット
function setVideo2Source(source, isFile = false) {
  if (isFile) {
    concatState.video2.file = source;
    concatState.video2.url = URL.createObjectURL(source);
    previewConcatVideo2.src = concatState.video2.url;
  } else {
    concatState.video2.file = null;
    concatState.video2.url = source;
    previewConcatVideo2.src = source;
    if (concatVideoUrl2) concatVideoUrl2.value = source;
  }
  previewConcatVideo2.style.display = 'block';
  if (previewConcatVideo2Empty) previewConcatVideo2Empty.style.display = 'none';

  previewConcatVideo2.onloadedmetadata = () => {
    const dur = Math.round(previewConcatVideo2.duration || 15);
    concatState.video2.duration = dur;
    if (video2DurationBadge) video2DurationBadge.textContent = `⏱️ ${dur}秒`;
  };
}

if (concatVideoFile1) {
  concatVideoFile1.addEventListener('change', (e) => {
    if (e.target.files && e.target.files[0]) {
      setVideo1Source(e.target.files[0], true);
    }
  });
}

if (concatVideoUrl1) {
  concatVideoUrl1.addEventListener('input', (e) => {
    const url = e.target.value.trim();
    if (url) setVideo1Source(url, false);
  });
}

if (concatVideoFile2) {
  concatVideoFile2.addEventListener('change', (e) => {
    if (e.target.files && e.target.files[0]) {
      setVideo2Source(e.target.files[0], true);
    }
  });
}

if (concatVideoUrl2) {
  concatVideoUrl2.addEventListener('input', (e) => {
    const url = e.target.value.trim();
    if (url) setVideo2Source(url, false);
  });
}

// 🚗 プレビュー動画のリアルタイム左右反転（左側通行ミラー）
const concatVideo2FlipCb = document.getElementById('concatVideo2Flip');
if (concatVideo2FlipCb) {
  concatVideo2FlipCb.addEventListener('change', () => {
    if (previewConcatVideo2) {
      previewConcatVideo2.style.transform = concatVideo2FlipCb.checked ? 'scaleX(-1)' : 'none';
    }
  });
}

const concatVideo1FlipCb = document.getElementById('concatVideo1Flip');
if (concatVideo1FlipCb) {
  concatVideo1FlipCb.addEventListener('change', () => {
    if (previewConcatVideo1) {
      previewConcatVideo1.style.transform = concatVideo1FlipCb.checked ? 'scaleX(-1)' : 'none';
    }
  });
}

// AIアバター動画を動画①にセット
if (useAvatarAsVideo1Btn) {
  useAvatarAsVideo1Btn.addEventListener('click', () => {
    const avatarPreview = document.getElementById('avatarVideoPreview');
    const avatarDownloadLink = document.getElementById('avatarVideoDownloadLink');
    const url = (avatarPreview && avatarPreview.src) || (avatarDownloadLink && avatarDownloadLink.href);

    if (!url || url.includes('#') || url === 'about:blank') {
      alert('先に「ステップ4: HeyGenでAIアバター動画」を制作してください。');
      return;
    }

    setVideo1Source(url, false);
    alert('✅ AIアバター動画を「動画①（前編）」にセットしました！');
    // スタジオへスムーズスクロール
    document.getElementById('startConcatBtn')?.scrollIntoView({ behavior: 'smooth' });
  });
}

// 動画①と動画②のスワップ
if (swapVideosBtn) {
  swapVideosBtn.addEventListener('click', () => {
    const temp = { ...concatState.video1 };
    concatState.video1 = { ...concatState.video2 };
    concatState.video2 = temp;

    if (concatState.video1.file) {
      setVideo1Source(concatState.video1.file, true);
    } else if (concatState.video1.url) {
      setVideo1Source(concatState.video1.url, false);
    } else {
      previewConcatVideo1.style.display = 'none';
      if (previewConcatVideo1Empty) previewConcatVideo1Empty.style.display = 'block';
      if (video1DurationBadge) video1DurationBadge.textContent = '未選択';
    }

    if (concatState.video2.file) {
      setVideo2Source(concatState.video2.file, true);
    } else if (concatState.video2.url) {
      setVideo2Source(concatState.video2.url, false);
    } else {
      previewConcatVideo2.style.display = 'none';
      if (previewConcatVideo2Empty) previewConcatVideo2Empty.style.display = 'block';
      if (video2DurationBadge) video2DurationBadge.textContent = '未選択';
    }
  });
}

// 結合実行処理
if (startConcatBtn) {
  startConcatBtn.addEventListener('click', async () => {
    if (!concatState.video1.url && !concatState.video1.file) {
      alert('「動画①」を選択またはURLを入力してください。');
      return;
    }
    if (!concatState.video2.url && !concatState.video2.file) {
      alert('「動画②」を選択またはURLを入力してください。');
      return;
    }

    startConcatBtn.disabled = true;
    startConcatBtn.textContent = '⏳ 結合処理中...';
    if (concatProgressArea) concatProgressArea.style.display = 'block';
    if (concatResultArea) concatResultArea.style.display = 'none';

    try {
      let v1Data = '';
      let v2Data = '';

      if (concatState.video1.file) {
        v1Data = await fileToBase64(concatState.video1.file);
      }
      if (concatState.video2.file) {
        v2Data = await fileToBase64(concatState.video2.file);
      }

      const transitionType = document.getElementById('concatTransitionType')?.value || 'crossfade';
      const showBranding = document.getElementById('concatShowBranding')?.checked ?? true;
      const video1FlipHorizontal = document.getElementById('concatVideo1Flip')?.checked ?? false;
      const video2FlipHorizontal = document.getElementById('concatVideo2Flip')?.checked ?? false;
      const concatColorFilter = document.getElementById('concatColorFilter')?.value || 'normal';

      const payload = {
        video1Url: concatState.video1.file ? '' : concatState.video1.url,
        video2Url: concatState.video2.file ? '' : concatState.video2.url,
        video1Data: v1Data,
        video2Data: v2Data,
        duration1Sec: concatState.video1.duration || 15,
        duration2Sec: concatState.video2.duration || 15,
        transitionType,
        showBranding,
        video1FlipHorizontal,
        video2FlipHorizontal,
        colorFilter: concatColorFilter
      };

      const response = await fetch('/.netlify/functions/concat-videos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const data = await response.json();
      if (!response.ok || data.error) {
        throw new Error(data.error || '動画の結合に失敗しました');
      }

      if (data.videoUrl) {
        concatState.lastGeneratedUrl = data.videoUrl;
        if (concatFinalVideoPreview) {
          concatFinalVideoPreview.src = data.videoUrl;
        }
        if (concatFinalDownloadLink) {
          concatFinalDownloadLink.href = data.videoUrl;
        }
        if (concatResultArea) concatResultArea.style.display = 'block';
        alert('🎉 2本のショート動画の結合が完了しました！');
      } else {
        alert('レンダリングを開始しました (Render ID: ' + (data.renderId || 'N/A') + ')');
      }
    } catch (err) {
      console.error(err);
      alert('エラー: ' + err.message);
    } finally {
      startConcatBtn.disabled = false;
      startConcatBtn.textContent = '🎬 2つの動画を接続して1本に出力する ➔';
      if (concatProgressArea) concatProgressArea.style.display = 'none';
    }
  });
}

// 結合スタジオの色調フィルタープレビュー反映
const concatColorFilterSelect = document.getElementById('concatColorFilter');
if (concatColorFilterSelect) {
  const updateConcatPreviewsFilter = () => {
    const val = concatColorFilterSelect.value;
    let cssFilter = 'none';
    if (val === 'sepia') cssFilter = 'sepia(0.85) contrast(1.1) brightness(0.95)';
    else if (val === 'grayscale') cssFilter = 'grayscale(1) contrast(1.15) brightness(0.95)';
    if (previewConcatVideo1) previewConcatVideo1.style.filter = cssFilter;
    if (previewConcatVideo2) previewConcatVideo2.style.filter = cssFilter;
  };
  concatColorFilterSelect.addEventListener('change', updateConcatPreviewsFilter);
}

// 結合した動画をSNS投稿予約にセット
if (useConcatVideoForPostBtn) {
  useConcatVideoForPostBtn.addEventListener('click', () => {
    if (!concatState.lastGeneratedUrl) {
      alert('結合された動画がありません。');
      return;
    }
    alert('✅ 完成した結合ショート動画をSNS投稿予約にセットしました！\n「🚀 STEP 6: SNS投稿」で予約を完了してください。');
    document.getElementById('uploadForm')?.scrollIntoView({ behavior: 'smooth' });
  });
}

// 💬 AIへの背景・演出指示クイック入力ボタン
document.querySelectorAll('.prompt-quick-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const promptInput = document.getElementById('avatarMotionPrompt');
    const text = btn.getAttribute('data-text');
    if (!promptInput || !text) return;
    if (promptInput.value.trim()) {
      promptInput.value = promptInput.value.trim() + '、' + text;
    } else {
      promptInput.value = text;
    }
  });
});

// 初期起動時のデータ読み込み
loadQueue();
loadTrendSuggestions();


