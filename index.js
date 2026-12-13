// ============================================================================
// ST-Capsule-Packer v2.3.0 — All-in-One Card Native Multi-Worldbook, Preset
// & Cross-Version Chat Migration Suite
// - Embeds multi-worldbooks (1 primary + N extraBooks), bound OpenAI preset,
//   and scoped regexes directly inside a SINGLE Character Card (.charx / .png)
//   via card.data.extensions.st_capsule_manifest + st_capsule_bundle
// - Preserves all original TavernHelper scripts/variables on export and strips
//   stale data.character_book to prevent primary worldbook overwrite conflicts
// - Mandatory front prefix (e.g. [S1201_155000]) with Luker 128-byte UTF-8
//   branch-safe budget checks across card, worldbooks, preset, and chats
// - Auto-unpacks & binds all worldbooks with multi-path module fallback,
//   unshallow support (lazyLoadCharacters & TauriTavern), immediate charLore
//   persistence, and read-back verification
// - Auto-converts .charx -> lossless .png on TauriTavern (or any host whose
//   /api/characters/import rejects .charx) during plugin import
// - Auto-switches to the card's bound preset on CHAT_CHANGED and restores the
//   user's previous normal preset when switching to other cards
// - Cascade-deletes ALL prefixed worldbooks and bound preset automatically on
//   CHARACTER_DELETED when the user deletes the character card
// - Includes 1-click Prefix/Suffix Batch Cleaner & Luker Android SAF Bridge
// ============================================================================

const EXT_ID = 'st-capsule-packer';
const EXT_VERSION = '2.3.0';
const BUNDLE_SPEC = 'st_card_bundle_v2';
const BUNDLE_PREFIX_MAGIC = 'STBND2:GZIP:';
const LEGACY_CAP_MAGIC_GZIP = 'STCAP1:GZIP:';
const LEGACY_CAP_MAGIC_RAW = 'STCAP1:RAW:';
const LS_LAST_NORMAL_PRESET = 'stcap_v2_last_normal_preset';
const LS_CHAR_PRESET_MAP = 'stcap_v2_char_preset_map';
const LS_MIGRATED_CHAT_INDEX = 'stcap_v2_migrated_chat_index';
// Minimal 1x1 transparent PNG fallback when a .charx archive contains no icon
const FALLBACK_1X1_PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

const modCache = {
    scriptMod: null,
    wiMod: null,
    extMod: null,
    pmMod: null,
};
const installingAvatars = new Set();
const pendingSwitchPresetAvatars = new Set();
const installedSessionSignatures = new Map(); // avatar -> manifest signature
let isAutoSwitchingPreset = false;
let lastVisitedAvatar = '';

// ============================================================================
// 0. Critical Inline CSS (Luker Top-Layer <dialog> Safe)
// ============================================================================
const CRITICAL_CSS = `
dialog.stcap-dialog {
    padding: 0 !important;
    border: none !important;
    background: transparent !important;
    max-width: 96vw !important;
    max-height: 92vh !important;
    width: 840px !important;
    margin: auto !important;
    overflow: visible !important;
    color: #f1f5f9 !important;
    z-index: 2147483640 !important;
}
dialog.stcap-dialog::backdrop {
    background: rgba(4, 6, 14, 0.80) !important;
    backdrop-filter: blur(6px) !important;
    -webkit-backdrop-filter: blur(6px) !important;
}
.stcap-overlay-fallback {
    position: fixed !important;
    inset: 0 !important;
    z-index: 2147483640 !important;
    background: rgba(4, 6, 14, 0.82) !important;
    display: flex !important;
    align-items: center !important;
    justify-content: center !important;
    padding: 10px !important;
}
.stcap-modal {
    width: 100% !important;
    max-height: 90vh !important;
    display: flex !important;
    flex-direction: column !important;
    background: rgba(16, 19, 28, 0.98) !important;
    border: 1px solid rgba(192, 132, 252, 0.45) !important;
    border-radius: 14px !important;
    box-shadow: 0 20px 60px rgba(0, 0, 0, 0.88), 0 0 22px rgba(168, 85, 247, 0.25) !important;
    color: #f1f5f9 !important;
    overflow: hidden !important;
    font-family: system-ui, -apple-system, "Segoe UI", "Microsoft YaHei", sans-serif !important;
    box-sizing: border-box !important;
}
.stcap-hazard-bar {
    height: 6px !important;
    width: 100% !important;
    flex-shrink: 0 !important;
    background: repeating-linear-gradient(-45deg, #facc15 0px, #facc15 12px, #111827 12px, #111827 24px) !important;
}
.stcap-header {
    display: flex !important;
    align-items: center !important;
    justify-content: space-between !important;
    padding: 12px 16px !important;
    border-bottom: 1px solid rgba(255, 255, 255, 0.1) !important;
    background: rgba(255, 255, 255, 0.03) !important;
    flex-shrink: 0 !important;
}
.stcap-title-wrap {
    display: flex !important;
    align-items: center !important;
    gap: 8px !important;
    flex-wrap: wrap !important;
}
.stcap-title {
    font-size: 16px !important;
    font-weight: 700 !important;
    color: #ffffff !important;
    text-shadow: 0 0 10px rgba(192, 132, 252, 0.65) !important;
}
.stcap-neon-tag {
    font-size: 11px !important;
    padding: 2px 8px !important;
    border-radius: 999px !important;
    background: rgba(74, 222, 128, 0.14) !important;
    border: 1px solid rgba(74, 222, 128, 0.45) !important;
    color: #4ade80 !important;
    font-weight: 600 !important;
}
.stcap-close {
    cursor: pointer !important;
    background: rgba(255, 255, 255, 0.08) !important;
    border: 1px solid rgba(255, 255, 255, 0.18) !important;
    color: #f1f5f9 !important;
    width: 32px !important;
    height: 32px !important;
    border-radius: 8px !important;
    font-size: 16px !important;
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
}
.stcap-tabs {
    display: flex !important;
    gap: 6px !important;
    padding: 8px 14px 0 !important;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08) !important;
    flex-shrink: 0 !important;
    overflow-x: auto !important;
}
.stcap-tab {
    padding: 8px 12px !important;
    border-radius: 8px 8px 0 0 !important;
    cursor: pointer !important;
    font-size: 13px !important;
    font-weight: 600 !important;
    color: #94a3b8 !important;
    background: transparent !important;
    border: 1px solid transparent !important;
    border-bottom: none !important;
    white-space: nowrap !important;
}
.stcap-tab.active {
    color: #f8fafc !important;
    background: rgba(168, 85, 247, 0.18) !important;
    border-color: rgba(192, 132, 252, 0.4) !important;
}
.stcap-body {
    padding: 14px 16px !important;
    overflow-y: auto !important;
    flex: 1 1 auto !important;
    display: flex !important;
    flex-direction: column !important;
    gap: 12px !important;
    -webkit-overflow-scrolling: touch !important;
}
.stcap-char-banner {
    display: flex !important;
    align-items: center !important;
    gap: 12px !important;
    padding: 10px 12px !important;
    border-radius: 10px !important;
    background: linear-gradient(90deg, rgba(168, 85, 247, 0.16), rgba(59, 130, 246, 0.10)) !important;
    border: 1px solid rgba(192, 132, 252, 0.3) !important;
}
.stcap-char-banner img {
    width: 48px !important;
    height: 48px !important;
    border-radius: 8px !important;
    object-fit: cover !important;
    border: 1px solid rgba(255, 255, 255, 0.25) !important;
    flex-shrink: 0 !important;
}
.stcap-char-meta { min-width: 0 !important; flex: 1 !important; }
.stcap-char-name {
    font-size: 14px !important;
    font-weight: 700 !important;
    color: #fff !important;
    word-break: break-all !important;
}
.stcap-char-sub { font-size: 12px !important; color: #cbd5e1 !important; margin-top: 2px !important; }
.stcap-grid {
    display: grid !important;
    grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)) !important;
    gap: 10px !important;
}
.stcap-section {
    background: rgba(255, 255, 255, 0.035) !important;
    border: 1px solid rgba(255, 255, 255, 0.1) !important;
    border-radius: 10px !important;
    padding: 10px 12px !important;
    display: flex !important;
    flex-direction: column !important;
    gap: 7px !important;
}
.stcap-section-head {
    display: flex !important;
    align-items: center !important;
    justify-content: space-between !important;
    gap: 6px !important;
    flex-wrap: wrap !important;
}
.stcap-section-title { font-size: 13px !important; font-weight: 700 !important; color: #e2e8f0 !important; }
.stcap-mini-actions { display: flex !important; gap: 5px !important; }
.stcap-mini-btn {
    font-size: 11px !important;
    padding: 2px 8px !important;
    border-radius: 5px !important;
    cursor: pointer !important;
    background: rgba(255, 255, 255, 0.08) !important;
    border: 1px solid rgba(255, 255, 255, 0.16) !important;
    color: #cbd5e1 !important;
}
.stcap-search {
    width: 100% !important;
    padding: 6px 9px !important;
    border-radius: 6px !important;
    border: 1px solid rgba(255, 255, 255, 0.18) !important;
    background: rgba(0, 0, 0, 0.35) !important;
    color: #f8fafc !important;
    font-size: 12px !important;
    box-sizing: border-box !important;
}
.stcap-list {
    max-height: 175px !important;
    overflow-y: auto !important;
    display: flex !important;
    flex-direction: column !important;
    gap: 3px !important;
}
.stcap-item {
    display: flex !important;
    align-items: center !important;
    gap: 8px !important;
    padding: 5px 7px !important;
    border-radius: 6px !important;
    cursor: pointer !important;
    font-size: 12px !important;
    color: #e2e8f0 !important;
}
.stcap-item:hover { background: rgba(255, 255, 255, 0.06) !important; }
.stcap-item input[type="checkbox"], .stcap-item input[type="radio"] {
    accent-color: #a855f7 !important;
    width: 16px !important;
    height: 16px !important;
    flex-shrink: 0 !important;
}
.stcap-item-label {
    flex: 1 !important;
    min-width: 0 !important;
    overflow: hidden !important;
    text-overflow: ellipsis !important;
    white-space: nowrap !important;
}
.stcap-item-sub {
    font-size: 10px !important;
    color: #c084fc !important;
    padding: 1px 6px !important;
    border-radius: 4px !important;
    background: rgba(168, 85, 247, 0.16) !important;
    flex-shrink: 0 !important;
}
.stcap-footer {
    display: flex !important;
    align-items: center !important;
    justify-content: space-between !important;
    padding: 10px 14px !important;
    border-top: 1px solid rgba(255, 255, 255, 0.1) !important;
    background: rgba(0, 0, 0, 0.35) !important;
    gap: 8px !important;
    flex-wrap: wrap !important;
    flex-shrink: 0 !important;
}
.stcap-status { font-size: 12px !important; color: #93c5fd !important; flex: 1 1 200px !important; }
.stcap-primary-btn {
    padding: 8px 14px !important;
    border-radius: 8px !important;
    border: 1px solid rgba(192, 132, 252, 0.6) !important;
    background: linear-gradient(135deg, #7e22ce, #4f46e5) !important;
    color: #fff !important;
    font-weight: 700 !important;
    font-size: 12px !important;
    cursor: pointer !important;
}
.stcap-primary-btn:disabled { opacity: 0.5 !important; cursor: not-allowed !important; }
.stcap-secondary-btn {
    padding: 8px 12px !important;
    border-radius: 8px !important;
    border: 1px solid rgba(255, 255, 255, 0.22) !important;
    background: rgba(255, 255, 255, 0.08) !important;
    color: #f1f5f9 !important;
    font-weight: 600 !important;
    font-size: 12px !important;
    cursor: pointer !important;
}
.stcap-danger-btn {
    padding: 6px 12px !important;
    border-radius: 7px !important;
    border: 1px solid rgba(248, 113, 113, 0.55) !important;
    background: rgba(220, 38, 38, 0.22) !important;
    color: #fca5a5 !important;
    font-weight: 700 !important;
    font-size: 12px !important;
    cursor: pointer !important;
}
.stcap-dropzone {
    border: 2px dashed rgba(192, 132, 252, 0.45) !important;
    border-radius: 10px !important;
    padding: 18px !important;
    text-align: center !important;
    cursor: pointer !important;
    background: rgba(168, 85, 247, 0.06) !important;
}
.stcap-drawer-box { display: flex; flex-direction: column; gap: 8px; padding: 8px 4px; font-size: 12px; }
.stcap-btn-row { display: flex; flex-wrap: wrap; gap: 8px; }
.stcap-trigger-btn {
    flex: 1 1 130px;
    padding: 8px 10px;
    border-radius: 8px;
    border: 1px solid rgba(192, 132, 252, 0.45);
    background: linear-gradient(135deg, rgba(88, 28, 135, 0.55), rgba(30, 41, 59, 0.85));
    color: #f8fafc;
    font-weight: 600;
    cursor: pointer;
    text-align: center;
}
.stcap-mig-grid {
    display: grid !important;
    grid-template-columns: 1fr auto 1fr !important;
    gap: 8px !important;
    align-items: center !important;
}
@media (max-width: 640px) {
    .stcap-mig-grid {
        grid-template-columns: 1fr !important;
    }
    .stcap-mig-swap {
        justify-self: center !important;
        transform: rotate(90deg) !important;
    }
    .stcap-tab {
        padding: 8px 9px !important;
        font-size: 12px !important;
    }
}
.stcap-mig-card-box {
    display: flex !important;
    flex-direction: column !important;
    gap: 6px !important;
    padding: 10px !important;
    border-radius: 9px !important;
    background: rgba(15, 23, 42, 0.8) !important;
    border: 1px solid rgba(148, 163, 184, 0.22) !important;
    min-width: 0 !important;
}
.stcap-mig-card-head {
    display: flex !important;
    align-items: center !important;
    gap: 8px !important;
    min-width: 0 !important;
}
.stcap-mig-avatar {
    width: 34px !important;
    height: 34px !important;
    border-radius: 7px !important;
    object-fit: cover !important;
    border: 1px solid rgba(192, 132, 252, 0.45) !important;
    flex-shrink: 0 !important;
    background: #0b0c10 !important;
}
.stcap-mig-select {
    width: 100% !important;
    box-sizing: border-box !important;
    padding: 7px 9px !important;
    border-radius: 7px !important;
    border: 1px solid rgba(148, 163, 184, 0.3) !important;
    background: rgba(10, 12, 22, 0.96) !important;
    color: #f8fafc !important;
    font-size: 12px !important;
}
.stcap-mig-swap {
    width: 34px !important;
    height: 34px !important;
    border-radius: 999px !important;
    border: 1px solid rgba(192, 132, 252, 0.45) !important;
    background: rgba(88, 28, 135, 0.32) !important;
    color: #f3e8ff !important;
    font-size: 15px !important;
    cursor: pointer !important;
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    flex-shrink: 0 !important;
}
.stcap-mig-list {
    max-height: 260px !important;
    overflow-y: auto !important;
    display: flex !important;
    flex-direction: column !important;
    gap: 5px !important;
}
.stcap-mig-row {
    display: flex !important;
    align-items: flex-start !important;
    gap: 8px !important;
    padding: 8px 9px !important;
    border-radius: 8px !important;
    background: rgba(255, 255, 255, 0.035) !important;
    border: 1px solid rgba(148, 163, 184, 0.12) !important;
    cursor: pointer !important;
}
.stcap-mig-row.is-branch {
    margin-left: 14px !important;
    border-left: 2px solid rgba(192, 132, 252, 0.45) !important;
}
.stcap-mig-row.is-migrated {
    opacity: 0.62 !important;
}
.stcap-mig-row input[type="checkbox"] {
    width: 16px !important;
    height: 16px !important;
    margin: 2px 0 0 !important;
    accent-color: #a855f7 !important;
    flex-shrink: 0 !important;
}
.stcap-mig-info {
    flex: 1 1 auto !important;
    min-width: 0 !important;
    display: flex !important;
    flex-direction: column !important;
    gap: 3px !important;
}
.stcap-mig-top {
    display: flex !important;
    align-items: center !important;
    flex-wrap: wrap !important;
    gap: 5px !important;
}
.stcap-mig-title {
    font-size: 12px !important;
    font-weight: 600 !important;
    color: #f1f5f9 !important;
    word-break: break-all !important;
}
.stcap-mig-preview {
    font-size: 11px !important;
    color: #94a3b8 !important;
    overflow: hidden !important;
    text-overflow: ellipsis !important;
    white-space: nowrap !important;
}
.stcap-mig-pill {
    font-size: 10px !important;
    font-weight: 700 !important;
    padding: 1px 6px !important;
    border-radius: 999px !important;
    white-space: nowrap !important;
}
.stcap-mig-pill.main { background: rgba(56, 189, 248, 0.16) !important; color: #7dd3fc !important; border: 1px solid rgba(56, 189, 248, 0.35) !important; }
.stcap-mig-pill.branch { background: rgba(192, 132, 252, 0.16) !important; color: #e9d5ff !important; border: 1px solid rgba(192, 132, 252, 0.38) !important; }
.stcap-mig-pill.ckpt { background: rgba(250, 204, 21, 0.15) !important; color: #fde047 !important; border: 1px solid rgba(250, 204, 21, 0.38) !important; }
.stcap-mig-pill.done { background: rgba(34, 197, 94, 0.15) !important; color: #86efac !important; border: 1px solid rgba(34, 197, 94, 0.38) !important; }
.stcap-mig-pill.empty { background: rgba(148, 163, 184, 0.14) !important; color: #cbd5e1 !important; border: 1px solid rgba(148, 163, 184, 0.28) !important; }
.stcap-details {
    background: rgba(15, 23, 42, 0.72) !important;
    border: 1px solid rgba(148, 163, 184, 0.2) !important;
    border-radius: 9px !important;
    padding: 8px 11px !important;
}
.stcap-details > summary {
    cursor: pointer !important;
    font-size: 12px !important;
    font-weight: 700 !important;
    color: #cbd5e1 !important;
    user-select: none !important;
}
.stcap-details-body {
    margin-top: 9px !important;
    display: flex !important;
    flex-direction: column !important;
    gap: 8px !important;
    font-size: 12px !important;
    color: #cbd5e1 !important;
}
.stcap-hint-banner {
    display: flex !important;
    align-items: center !important;
    justify-content: space-between !important;
    flex-wrap: wrap !important;
    gap: 8px !important;
    padding: 10px 12px !important;
    border-radius: 9px !important;
    background: rgba(37, 99, 235, 0.16) !important;
    border: 1px solid rgba(96, 165, 250, 0.45) !important;
    color: #dbeafe !important;
    font-size: 12px !important;
    margin-top: 8px !important;
}
.stcap-warn-banner {
    display: flex !important;
    align-items: center !important;
    justify-content: space-between !important;
    flex-wrap: wrap !important;
    gap: 8px !important;
    padding: 8px 10px !important;
    border-radius: 8px !important;
    background: rgba(250, 204, 21, 0.12) !important;
    border: 1px solid rgba(250, 204, 21, 0.38) !important;
    color: #fef08a !important;
    font-size: 12px !important;
}
`;

function ensureCriticalStyles() {
    if (!document.getElementById('stcap-critical-inline-css')) {
        const styleEl = document.createElement('style');
        styleEl.id = 'stcap-critical-inline-css';
        styleEl.textContent = CRITICAL_CSS;
        document.head.appendChild(styleEl);
    }
}

// ============================================================================
// 1. Prefix Normalization & Stripping Utilities
// ============================================================================
const LUKER_REPO_MAX_BYTES = 128;
const LUKER_SAFE_CARD_NAME_BYTES = 80; // 80B + 28B Luker timestamp + 12B " - Branch #1" = 120B <= 128B
const LUKER_SAFE_CHAT_ID_BYTES = 96;   // 96B + 12B " - Branch #1" / 16B " - Checkpoint #1" <= 128B
const MAX_FRONT_PREFIX_BYTES = 40;
const FRONT_PREFIX_RE = /^(?:【[^】]{1,32}】|\[[^\]]{1,32}\])\s*/;
const STACKED_BATCH_PREFIX_RE = /^(?:【(?:AGY|ST|S\d|A\d|初版)[^】]{0,30}】|\[(?:AGY|ST|S\d|A\d)[^\]]{0,30}\])\s*/i;
const TAIL_SUFFIX_RE = /\s*(?:【[^】]{1,32}】|\[AGY[^\]]*\]|\[ST[^\]]*\])$/i;
const UTF8_ENCODER = new TextEncoder();

function utf8ByteLength(str) {
    return UTF8_ENCODER.encode(String(str ?? '')).length;
}

function splitGraphemes(str) {
    const s = String(str ?? '');
    if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
        const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
        return Array.from(seg.segment(s), x => x.segment);
    }
    return Array.from(s);
}

function truncateUtf8ByGrapheme(str, maxBytes) {
    if (maxBytes <= 0) return '';
    if (utf8ByteLength(str) <= maxBytes) return String(str ?? '');
    let out = '';
    for (const g of splitGraphemes(str)) {
        if (utf8ByteLength(out + g) > maxBytes) break;
        out += g;
    }
    return out.trim();
}

function stripEmojiModifiers(str) {
    return String(str ?? '')
        .replace(/[\u{1F3FB}-\u{1F3FF}]/gu, '')
        .replace(/\u200D[\u2640\u2642]\uFE0F?/gu, '');
}

function stripAnyBundleAffixes(rawName) {
    let cur = String(rawName || '')
        .replace(FRONT_PREFIX_RE, '')
        .replace(TAIL_SUFFIX_RE, '')
        .trim();
    for (let i = 0; i < 4 && STACKED_BATCH_PREFIX_RE.test(cur); i++) {
        cur = cur.replace(STACKED_BATCH_PREFIX_RE, '').trim();
    }
    return cur;
}

function normalizeFrontPrefix(rawPrefix) {
    const trimmed = String(rawPrefix || '').trim();
    if (!trimmed) return makeFreshPrefix();
    let open = '[';
    let close = ']';
    let inner = trimmed;
    if (trimmed.startsWith('【') && trimmed.endsWith('】')) {
        open = '【';
        close = '】';
        inner = trimmed.slice(1, -1);
    } else if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
        inner = trimmed.slice(1, -1);
    }
    inner = inner.replace(/[【】\[\]<>:"/\\|?*\x00-\x1f]/g, '').trim();
    if (!inner) return makeFreshPrefix();
    const maxInnerBytes = Math.max(4, MAX_FRONT_PREFIX_BYTES - utf8ByteLength(open) - utf8ByteLength(close));
    if (utf8ByteLength(inner) > maxInnerBytes) {
        inner = truncateUtf8ByGrapheme(inner, maxInnerBytes) || 'S';
    }
    return `${open}${inner}${close}`;
}

function applyFrontPrefix(prefix, rawName) {
    const cleanPfx = normalizeFrontPrefix(prefix);
    const base = stripAnyBundleAffixes(rawName) || 'Unnamed';
    return `${cleanPfx}${base}`;
}

function fitPrefixedNameToByteBudget(prefix, rawName, maxBytes, { compactEmoji = false } = {}) {
    const cleanPfx = normalizeFrontPrefix(prefix);
    const rawBase = stripAnyBundleAffixes(rawName) || 'Unnamed';
    const rawCandidate = `${cleanPfx}${rawBase}`;
    if (utf8ByteLength(rawCandidate) <= maxBytes) {
        return { name: rawCandidate, adjusted: false, origBytes: utf8ByteLength(rawCandidate), finalBytes: utf8ByteLength(rawCandidate) };
    }

    let base = compactEmoji ? stripEmojiModifiers(rawBase).trim() || rawBase : rawBase;
    const pfxBytes = utf8ByteLength(cleanPfx);
    if (pfxBytes >= maxBytes) {
        const cut = truncateUtf8ByGrapheme(rawCandidate, maxBytes) || 'Card';
        return { name: cut, adjusted: true, origBytes: utf8ByteLength(rawCandidate), finalBytes: utf8ByteLength(cut) };
    }
    const maxBaseBytes = Math.max(1, maxBytes - pfxBytes);
    if (utf8ByteLength(base) > maxBaseBytes) {
        base = truncateUtf8ByGrapheme(base, maxBaseBytes) || 'Card';
    }
    const finalName = `${cleanPfx}${base}`;
    return {
        name: finalName,
        adjusted: finalName !== rawCandidate,
        origBytes: utf8ByteLength(rawCandidate),
        finalBytes: utf8ByteLength(finalName),
    };
}

function allocateUniquePrefixedName(prefix, rawName, maxBytes, usedSet, { compactEmoji = false } = {}) {
    const initial = fitPrefixedNameToByteBudget(prefix, rawName, maxBytes, { compactEmoji });
    if (!usedSet.has(initial.name) && initial.finalBytes <= maxBytes) {
        usedSet.add(initial.name);
        return initial;
    }
    for (let idx = 2; idx <= 1000; idx++) {
        const suffix = `_${idx}`;
        const suffixBytes = utf8ByteLength(suffix);
        const stemBudget = Math.max(2, maxBytes - suffixBytes);
        let stem = fitPrefixedNameToByteBudget(prefix, rawName, stemBudget, { compactEmoji }).name;
        if (utf8ByteLength(stem) > stemBudget) {
            stem = truncateUtf8ByGrapheme(stem, stemBudget) || 'Item';
        }
        const candidate = `${stem}${suffix}`;
        if (utf8ByteLength(candidate) <= maxBytes && !usedSet.has(candidate)) {
            usedSet.add(candidate);
            return {
                name: candidate,
                adjusted: true,
                origBytes: initial.origBytes,
                finalBytes: utf8ByteLength(candidate),
            };
        }
    }
    const fallback = truncateUtf8ByGrapheme(`${normalizeFrontPrefix(prefix)}item_${Date.now()}`, maxBytes) || `item_${Date.now()}`;
    usedSet.add(fallback);
    return {
        name: fallback,
        adjusted: true,
        origBytes: initial.origBytes,
        finalBytes: utf8ByteLength(fallback),
    };
}

function shortenChatIdForLuker(rawId, prefix, usedSet, maxBytes = LUKER_SAFE_CHAT_ID_BYTES) {
    const orig = String(rawId || '').replace(/\.jsonl$/i, '').trim() || 'chat';
    const effectiveMax = Math.min(maxBytes, LUKER_REPO_MAX_BYTES);
    if (utf8ByteLength(orig) <= effectiveMax && !usedSet.has(orig)) {
        usedSet.add(orig);
        return orig;
    }
    const cleanPfx = normalizeFrontPrefix(prefix);
    const baseNoPfx = stripEmojiModifiers(stripAnyBundleAffixes(orig)).trim() || 'chat';
    for (let idx = 0; idx < 1000; idx++) {
        const suffix = idx === 0 ? '' : `_${idx + 1}`;
        const budget = Math.max(1, effectiveMax - utf8ByteLength(cleanPfx) - utf8ByteLength(suffix));
        const clipped = truncateUtf8ByGrapheme(baseNoPfx, budget) || 'chat';
        let candidate = `${cleanPfx}${clipped}${suffix}`;
        if (utf8ByteLength(candidate) > LUKER_REPO_MAX_BYTES) {
            const stemCap = Math.max(1, LUKER_REPO_MAX_BYTES - utf8ByteLength(suffix));
            candidate = `${truncateUtf8ByGrapheme(`${cleanPfx}${clipped}`, stemCap)}${suffix}`;
        }
        if (utf8ByteLength(candidate) <= LUKER_REPO_MAX_BYTES && !usedSet.has(candidate)) {
            usedSet.add(candidate);
            return candidate;
        }
    }
    const fallback = truncateUtf8ByGrapheme(`${cleanPfx}chat_${Date.now()}`, effectiveMax) || `chat_${Date.now()}`;
    usedSet.add(fallback);
    return fallback;
}

function remapChatReferences(messages, chatIdMap) {
    if (!Array.isArray(messages) || !(chatIdMap instanceof Map) || chatIdMap.size === 0) {
        return messages;
    }
    return messages.map((m, mi) => {
        if (!m || typeof m !== 'object') return m;
        if (mi === 0 && m.chat_metadata?.main_chat && chatIdMap.has(m.chat_metadata.main_chat)) {
            return {
                ...m,
                chat_metadata: {
                    ...m.chat_metadata,
                    main_chat: chatIdMap.get(m.chat_metadata.main_chat),
                },
            };
        }
        if (mi > 0 && m.extra && (Array.isArray(m.extra.branches) || m.extra.bookmark_link)) {
            const nextExtra = { ...m.extra };
            let changed = false;
            if (Array.isArray(nextExtra.branches)) {
                nextExtra.branches = nextExtra.branches.map(b => {
                    if (chatIdMap.has(b)) {
                        changed = true;
                        return chatIdMap.get(b);
                    }
                    return b;
                });
            }
            if (nextExtra.bookmark_link && chatIdMap.has(nextExtra.bookmark_link)) {
                nextExtra.bookmark_link = chatIdMap.get(nextExtra.bookmark_link);
                changed = true;
            }
            return changed ? { ...m, extra: nextExtra } : m;
        }
        return m;
    });
}

function makeFreshPrefix(tag = 'S') {
    const d = new Date();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    const ss = String(d.getSeconds()).padStart(2, '0');
    return `[${tag}${mm}${dd}_${hh}${mi}${ss}]`;
}

function extractLeadingPrefix(name) {
    const m = String(name || '').match(/^(【[^】]{1,32}】|\[[^\]]{1,32}\])/);
    return m ? m[1] : '';
}

function extractTrailingTag(name) {
    const m = String(name || '').match(/\s*(\[(?:AGY|ST)[^\]]+\])$/i);
    return m ? m[1] : '';
}

function getCharKeyWithoutExt(avatarOrName) {
    return String(avatarOrName || '').replace(/\.[^/.]+$/, '');
}

// ============================================================================
// 2. Binary, CRC32, GZIP, PNG Chunks & Pure-JS ZIP (.charx) Builder/Reader
// ============================================================================
const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
const ZIP_LOCAL_SIG = 0x04034b50;
const ZIP_CENTRAL_SIG = 0x02014b50;
const ZIP_EOCD_SIG = 0x06054b50;

const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) {
            c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        }
        table[n] = c >>> 0;
    }
    return table;
})();

function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
        c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
}

function uint8ToBase64(u8) {
    const CHUNK = 0x8000;
    const parts = [];
    for (let i = 0; i < u8.length; i += CHUNK) {
        parts.push(String.fromCharCode.apply(null, u8.subarray(i, i + CHUNK)));
    }
    return btoa(parts.join(''));
}

function base64ToUint8(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
}

function utf8ToBase64(str) {
    return uint8ToBase64(new TextEncoder().encode(str));
}

function base64ToUtf8(b64) {
    return new TextDecoder('utf-8').decode(base64ToUint8(b64));
}

async function gzipStringToBase64(str) {
    const raw = new TextEncoder().encode(str);
    if (typeof CompressionStream !== 'undefined') {
        const cs = new CompressionStream('gzip');
        const writer = cs.writable.getWriter();
        writer.write(raw);
        writer.close();
        const compressedBuf = await new Response(cs.readable).arrayBuffer();
        return BUNDLE_PREFIX_MAGIC + uint8ToBase64(new Uint8Array(compressedBuf));
    }
    return 'STBND2:RAW:' + uint8ToBase64(raw);
}

async function decodeBundlePayload(encodedStr) {
    if (!encodedStr || typeof encodedStr !== 'string') throw new Error('空数据包');
    if (encodedStr.startsWith(BUNDLE_PREFIX_MAGIC) || encodedStr.startsWith(LEGACY_CAP_MAGIC_GZIP)) {
        const pfxLen = encodedStr.startsWith(BUNDLE_PREFIX_MAGIC) ? BUNDLE_PREFIX_MAGIC.length : LEGACY_CAP_MAGIC_GZIP.length;
        const compBytes = base64ToUint8(encodedStr.slice(pfxLen));
        const ds = new DecompressionStream('gzip');
        const writer = ds.writable.getWriter();
        writer.write(compBytes);
        writer.close();
        const decompBuf = await new Response(ds.readable).arrayBuffer();
        return JSON.parse(new TextDecoder('utf-8').decode(decompBuf));
    }
    if (encodedStr.startsWith('STBND2:RAW:') || encodedStr.startsWith(LEGACY_CAP_MAGIC_RAW)) {
        const idx = encodedStr.indexOf(':', 7) + 1;
        return JSON.parse(base64ToUtf8(encodedStr.slice(idx)));
    }
    return JSON.parse(base64ToUtf8(encodedStr));
}

function isPngBytes(u8) {
    if (!u8 || u8.length < 8) return false;
    for (let i = 0; i < 8; i++) if (u8[i] !== PNG_SIGNATURE[i]) return false;
    return true;
}

function isZipBytes(u8) {
    return Boolean(u8 && u8.length >= 4 && u8[0] === 0x50 && u8[1] === 0x4b && u8[2] === 0x03 && u8[3] === 0x04);
}

function extractPngChunks(u8) {
    if (!isPngBytes(u8)) throw new Error('不是合法的 PNG 文件');
    const chunks = [];
    const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let offset = 8;
    while (offset + 8 <= u8.length) {
        const length = view.getUint32(offset, false);
        const name = String.fromCharCode(u8[offset + 4], u8[offset + 5], u8[offset + 6], u8[offset + 7]);
        const dataStart = offset + 8;
        const dataEnd = dataStart + length;
        if (dataEnd + 4 > u8.length) break;
        chunks.push({ name, data: u8.slice(dataStart, dataEnd) });
        offset = dataEnd + 4;
        if (name === 'IEND') break;
    }
    return chunks;
}

function decodeTextChunk(data) {
    let nulIdx = -1;
    for (let i = 0; i < data.length; i++) {
        if (data[i] === 0) { nulIdx = i; break; }
    }
    if (nulIdx < 0) return null;
    const keyword = new TextDecoder('latin1').decode(data.subarray(0, nulIdx));
    const text = new TextDecoder('latin1').decode(data.subarray(nulIdx + 1));
    return { keyword, text };
}

function makeTextChunk(keyword, asciiText) {
    const keyBytes = new TextEncoder().encode(keyword);
    const valBytes = new TextEncoder().encode(asciiText);
    const data = new Uint8Array(keyBytes.length + 1 + valBytes.length);
    data.set(keyBytes, 0);
    data[keyBytes.length] = 0;
    data.set(valBytes, keyBytes.length + 1);
    return { name: 'tEXt', data };
}

function encodePngChunks(chunks) {
    let total = 8;
    for (const c of chunks) total += 12 + c.data.length;
    const out = new Uint8Array(total);
    out.set(PNG_SIGNATURE, 0);
    const view = new DataView(out.buffer);
    let offset = 8;
    for (const c of chunks) {
        const len = c.data.length;
        view.setUint32(offset, len, false);
        for (let i = 0; i < 4; i++) out[offset + 4 + i] = c.name.charCodeAt(i);
        out.set(c.data, offset + 8);
        const crcVal = crc32(out.subarray(offset + 4, offset + 8 + len));
        view.setUint32(offset + 8 + len, crcVal, false);
        offset += 12 + len;
    }
    return out;
}

function buildCleanCardPngBytes(rawPngBytes, v2CardObj, { singleChunk = false } = {}) {
    const chunks = extractPngChunks(rawPngBytes).filter(ch => {
        if (ch.name !== 'tEXt' && ch.name !== 'zTXt' && ch.name !== 'iTXt') return true;
        if (ch.name === 'tEXt') {
            const dec = decodeTextChunk(ch.data);
            return !dec || !['chara', 'ccv3', 'st_capsule'].includes(dec.keyword.toLowerCase());
        }
        return false;
    });
    const v2Str = JSON.stringify(v2CardObj);
    const iend = chunks.findIndex(c => c.name === 'IEND');
    const newTextChunks = [makeTextChunk('chara', utf8ToBase64(v2Str))];
    if (!singleChunk) {
        const v3Obj = JSON.parse(v2Str);
        v3Obj.spec = 'chara_card_v3';
        v3Obj.spec_version = '3.0';
        newTextChunks.push(makeTextChunk('ccv3', utf8ToBase64(JSON.stringify(v3Obj))));
    }
    chunks.splice(iend >= 0 ? iend : chunks.length, 0, ...newTextChunks);
    return encodePngChunks(chunks);
}

function stripPngToPureImage(rawPngBytes) {
    const chunks = extractPngChunks(rawPngBytes).filter(ch => ch.name !== 'tEXt' && ch.name !== 'zTXt' && ch.name !== 'iTXt');
    return encodePngChunks(chunks);
}

// Pure-JS STORE ZIP Builder for .charx (100% compatible with SillyTavern CharXParser)
function buildStoreZipBytes(entries) {
    // entries: [{ path: string, data: Uint8Array }]
    const enc = new TextEncoder();
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const entry of entries) {
        const nameBytes = enc.encode(entry.path);
        const data = entry.data instanceof Uint8Array ? entry.data : new Uint8Array(entry.data);
        const crc = crc32(data);

        const localHdr = new Uint8Array(30 + nameBytes.length);
        const lv = new DataView(localHdr.buffer);
        lv.setUint32(0, ZIP_LOCAL_SIG, true);
        lv.setUint16(4, 20, true);      // version needed
        lv.setUint16(6, 0x0800, true);  // UTF-8 flag
        lv.setUint16(8, 0, true);       // method 0 = STORE
        lv.setUint16(10, 0, true);
        lv.setUint16(12, 0x21, true);
        lv.setUint32(14, crc, true);
        lv.setUint32(18, data.length, true);
        lv.setUint32(22, data.length, true);
        lv.setUint16(26, nameBytes.length, true);
        lv.setUint16(28, 0, true);
        localHdr.set(nameBytes, 30);

        const centralHdr = new Uint8Array(46 + nameBytes.length);
        const cv = new DataView(centralHdr.buffer);
        cv.setUint32(0, ZIP_CENTRAL_SIG, true);
        cv.setUint16(4, 20, true);
        cv.setUint16(6, 20, true);
        cv.setUint16(8, 0x0800, true);
        cv.setUint16(10, 0, true);
        cv.setUint16(12, 0, true);
        cv.setUint16(14, 0x21, true);
        cv.setUint32(16, crc, true);
        cv.setUint32(20, data.length, true);
        cv.setUint32(24, data.length, true);
        cv.setUint16(28, nameBytes.length, true);
        cv.setUint16(30, 0, true);
        cv.setUint16(32, 0, true);
        cv.setUint16(34, 0, true);
        cv.setUint16(36, 0, true);
        cv.setUint32(38, 0, true);
        cv.setUint32(42, offset, true);
        centralHdr.set(nameBytes, 46);

        localParts.push(localHdr, data);
        centralParts.push(centralHdr);
        offset += localHdr.length + data.length;
    }

    let centralSize = 0;
    for (const c of centralParts) centralSize += c.length;

    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, ZIP_EOCD_SIG, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    const out = new Uint8Array(offset + centralSize + 22);
    let pos = 0;
    for (const p of localParts) { out.set(p, pos); pos += p.length; }
    for (const p of centralParts) { out.set(p, pos); pos += p.length; }
    out.set(eocd, pos);
    return out;
}

async function readFilesFromZipBytes(u8) {
    const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const files = new Map();
    let eocdPos = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) {
        if (view.getUint32(i, true) === ZIP_EOCD_SIG) { eocdPos = i; break; }
    }
    if (eocdPos < 0) throw new Error('无效的 CharX / ZIP 文件结构');
    const totalEntries = view.getUint16(eocdPos + 10, true);
    let cdPos = view.getUint32(eocdPos + 16, true);
    const dec = new TextDecoder('utf-8');

    for (let idx = 0; idx < totalEntries && cdPos + 46 <= u8.length; idx++) {
        if (view.getUint32(cdPos, true) !== ZIP_CENTRAL_SIG) break;
        const method = view.getUint16(cdPos + 10, true);
        const compSize = view.getUint32(cdPos + 20, true);
        const nameLen = view.getUint16(cdPos + 28, true);
        const extraLen = view.getUint16(cdPos + 30, true);
        const commentLen = view.getUint16(cdPos + 32, true);
        const localOffset = view.getUint32(cdPos + 42, true);
        const name = dec.decode(u8.subarray(cdPos + 46, cdPos + 46 + nameLen));
        cdPos += 46 + nameLen + extraLen + commentLen;

        if (localOffset + 30 > u8.length) continue;
        const lNameLen = view.getUint16(localOffset + 26, true);
        const lExtraLen = view.getUint16(localOffset + 28, true);
        const dataStart = localOffset + 30 + lNameLen + lExtraLen;
        const rawSlice = u8.subarray(dataStart, dataStart + compSize);

        if (method === 0) {
            files.set(name, rawSlice);
        } else if (method === 8 && typeof DecompressionStream !== 'undefined') {
            const ds = new DecompressionStream('deflate-raw');
            const w = ds.writable.getWriter();
            w.write(rawSlice);
            w.close();
            const ab = await new Response(ds.readable).arrayBuffer();
            files.set(name, new Uint8Array(ab));
        }
    }
    return files;
}

function buildCharXBytes(pureAvatarPngBytes, v2CardObj) {
    const v3Card = JSON.parse(JSON.stringify(v2CardObj));
    v3Card.spec = 'chara_card_v3';
    v3Card.spec_version = '3.0';
    v3Card.data = v3Card.data || {};
    v3Card.data.assets = [
        {
            type: 'icon',
            uri: 'embeded://assets/icon/main.png',
            name: 'main',
            ext: 'png',
        },
    ];
    const cardJsonBytes = new TextEncoder().encode(JSON.stringify(v3Card));
    return buildStoreZipBytes([
        { path: 'card.json', data: cardJsonBytes },
        { path: 'assets/icon/main.png', data: pureAvatarPngBytes },
    ]);
}

function normalizeZipEntryPath(p) {
    return String(p || '').replace(/\\/g, '/').replace(/^\.\/+/, '').replace(/^\/+/, '');
}

function findZipEntry(filesMap, targetPath) {
    const cleanTarget = normalizeZipEntryPath(targetPath);
    if (filesMap.has(cleanTarget)) return filesMap.get(cleanTarget);
    const lowerTarget = cleanTarget.toLowerCase();
    for (const [k, v] of filesMap.entries()) {
        if (normalizeZipEntryPath(k).toLowerCase() === lowerTarget) return v;
    }
    return null;
}

async function convertImageBytesToPngBytes(imgBytes) {
    if (isPngBytes(imgBytes)) {
        return stripPngToPureImage(imgBytes);
    }
    if (typeof document !== 'undefined' && typeof Blob !== 'undefined') {
        try {
            const blob = new Blob([imgBytes]);
            if (typeof createImageBitmap === 'function') {
                const bmp = await createImageBitmap(blob);
                const canvas = document.createElement('canvas');
                canvas.width = bmp.width || 1;
                canvas.height = bmp.height || 1;
                const ctx2d = canvas.getContext('2d');
                ctx2d.drawImage(bmp, 0, 0);
                if (typeof bmp.close === 'function') bmp.close();
                const outBlob = await new Promise((resolve, reject) => {
                    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('Canvas PNG conversion failed'))), 'image/png');
                });
                return stripPngToPureImage(new Uint8Array(await outBlob.arrayBuffer()));
            }
        } catch (err) {
            console.warn('[ST-Capsule v2] Non-PNG icon conversion fallback:', err);
        }
    }
    return base64ToUint8(FALLBACK_1X1_PNG_B64);
}

async function extractCardAndAvatarFromCharX(u8Bytes) {
    const zf = await readFilesFromZipBytes(u8Bytes);
    const cj = findZipEntry(zf, 'card.json');
    if (!cj) throw new Error('CharX 内缺少 card.json');
    const cardObj = JSON.parse(new TextDecoder('utf-8').decode(cj));

    let avatarBytes = null;
    const assets = Array.isArray(cardObj?.data?.assets) ? cardObj.data.assets : [];
    const iconAssets = assets.filter(a => a && a.type === 'icon' && typeof a.uri === 'string');
    const orderedIcons = [
        ...iconAssets.filter(a => a.name === 'main'),
        ...iconAssets.filter(a => a.name !== 'main'),
    ];
    for (const icon of orderedIcons) {
        const uri = String(icon.uri || '');
        const m = uri.match(/^embedd?ed:\/\/(.+)$/i);
        if (m) {
            const found = findZipEntry(zf, m[1]);
            if (found && found.length > 0) {
                avatarBytes = found;
                break;
            }
        }
    }
    if (!avatarBytes) {
        avatarBytes = findZipEntry(zf, 'assets/icon/main.png') || findZipEntry(zf, 'assets/icon/main.webp');
    }
    if (!avatarBytes) {
        for (const [k, v] of zf.entries()) {
            if (/\.(?:png|webp|jpe?g|gif)$/i.test(k) && v && v.length > 0) {
                avatarBytes = v;
                break;
            }
        }
    }
    return { cardObj, avatarBytes };
}

function normalizeCardForPngEmbed(cardObj) {
    const copy = JSON.parse(JSON.stringify(cardObj || {}));
    copy.data = copy.data || {};
    copy.data.extensions = copy.data.extensions || {};
    const name = copy.data.name || copy.name || 'Character';
    copy.name = name;
    copy.data.name = name;
    for (const f of ['description', 'personality', 'scenario', 'first_mes', 'mes_example']) {
        const val = copy.data[f] ?? copy[f] ?? '';
        copy[f] = typeof val === 'string' ? val : String(val);
        copy.data[f] = copy[f];
    }
    if (!('creator_notes' in copy.data)) copy.data.creator_notes = copy.creatorcomment ?? '';
    if (!('system_prompt' in copy.data)) copy.data.system_prompt = '';
    if (!('post_history_instructions' in copy.data)) copy.data.post_history_instructions = '';
    if (!Array.isArray(copy.data.alternate_greetings)) copy.data.alternate_greetings = [];
    if (!Array.isArray(copy.data.tags)) copy.data.tags = Array.isArray(copy.tags) ? copy.tags : [];
    if (!('creator' in copy.data)) copy.data.creator = '';
    if (!('character_version' in copy.data)) copy.data.character_version = '';
    copy.spec = 'chara_card_v2';
    copy.spec_version = '2.0';
    // Prevent stale embedded character_book from colliding with st_capsule_manifest on TauriTavern/ST
    if (copy.data.extensions?.st_capsule_manifest?.spec === BUNDLE_SPEC) {
        delete copy.data.character_book;
        delete copy.character_book;
    }
    return copy;
}

async function convertCharXFileToPngFile(charxFile, cachedBytes = null) {
    const u8 = cachedBytes instanceof Uint8Array
        ? cachedBytes
        : new Uint8Array(await charxFile.arrayBuffer());
    const { cardObj, avatarBytes } = await extractCardAndAvatarFromCharX(u8);
    const purePngBytes = avatarBytes
        ? await convertImageBytesToPngBytes(avatarBytes)
        : base64ToUint8(FALLBACK_1X1_PNG_B64);
    const v2Card = normalizeCardForPngEmbed(cardObj);
    // Embed single `chara` chunk for in-flight import upload to halve mobile WebView RAM;
    // TauriTavern & SillyTavern both read `chara` and re-persist both `chara` + `ccv3` on save.
    const pngBytes = buildCleanCardPngBytes(purePngBytes, v2Card, { singleChunk: true });
    const baseName = String(charxFile?.name || v2Card.name || 'Character').replace(/\.charx$/i, '');
    const pngName = `${baseName || 'Character'}.png`;
    return {
        pngFile: new File([pngBytes], pngName, { type: 'image/png' }),
        cardObj,
        pngBytes,
    };
}

// ============================================================================
// 3. Embedded TavernHelper Fallback Script Builder (Dual-Engine Insurance)
// ============================================================================
function buildEmbeddedTavernHelperBootstrapEntry(prefix) {
    // Runs inside TavernHelper's character script iframe if enabled; silently skips if
    // ST-Capsule-Packer v2.0+ is already active in parent window, otherwise self-installs!
    const scriptCode = `
(async () => {
  try {
    const hostWin = window.parent || window;
    if (hostWin.__ST_CAPSULE_PACKER_V2_ACTIVE__) return;
    const ST = hostWin.SillyTavern;
    if (!ST || typeof ST.getContext !== 'function') return;
    const ctx = ST.getContext();
    const chid = ctx.characterId;
    if (chid === undefined || !ctx.characters?.[chid]) return;
    let charObj = ctx.characters[chid];
    if (charObj?.shallow && typeof ctx.unshallowCharacter === 'function') {
      try { await ctx.unshallowCharacter(chid); charObj = ctx.characters[chid]; } catch {}
    }
    const manifest = charObj?.data?.extensions?.st_capsule_manifest;
    const encoded = charObj?.data?.extensions?.st_capsule_bundle;
    if (!manifest || !encoded || manifest.spec !== '${BUNDLE_SPEC}') return;

    const headers = ctx.getRequestHeaders ? ctx.getRequestHeaders() : { 'Content-Type': 'application/json' };
    const importHostMod = async (relUrl) => {
      try { return await import(new URL(relUrl, hostWin.location.origin).href); } catch { return null; }
    };
    const [wiMod, scriptMod] = await Promise.all([
      importHostMod('/scripts/world-info.js'),
      importHostMod('/script.js'),
    ]);

    const setResp = await hostWin.fetch('/api/settings/get', { method: 'POST', headers, body: '{}' });
    const setJson = setResp.ok ? await setResp.json() : {};
    const existingWorlds = new Set(setJson.world_names || []);
    const missingBooks = (manifest.all_worldbooks || []).filter(n => !existingWorlds.has(n));
    const pm = typeof ctx.getPresetManager === 'function' ? ctx.getPresetManager('openai') : null;
    const hasPreset = !manifest.bound_preset?.name || Boolean(pm?.findPreset?.(manifest.bound_preset.name));

    const charKey = String(charObj.avatar || '').replace(/\\.[^/.]+$/, '');
    const expectedExtra = Array.isArray(manifest.extra_worldbooks) ? [...new Set(manifest.extra_worldbooks.filter(Boolean))] : [];
    const liveWi = wiMod?.world_info || null;
    let parsedServerSettings = null;
    if (!liveWi && typeof setJson.settings === 'string') {
      try { parsedServerSettings = JSON.parse(setJson.settings); } catch {}
    }
    const existingCharLore = (liveWi?.charLore || parsedServerSettings?.world_info_settings?.world_info?.charLore || parsedServerSettings?.world_info?.charLore || []);
    const curLoreEntry = existingCharLore.find(e => e.name === charKey);
    const curExtraSet = new Set(curLoreEntry?.extraBooks || []);
    const bindingComplete = expectedExtra.every(b => curExtraSet.has(b)) &&
      (!manifest.primary_worldbook || charObj?.data?.extensions?.world === manifest.primary_worldbook);

    if (missingBooks.length === 0 && hasPreset && bindingComplete) return;

    let bundle;
    if (encoded.startsWith('${BUNDLE_PREFIX_MAGIC}')) {
      const b64 = encoded.slice('${BUNDLE_PREFIX_MAGIC}'.length);
      const bin = atob(b64);
      const u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      const ds = new DecompressionStream('gzip');
      const w = ds.writable.getWriter();
      w.write(u8); w.close();
      bundle = JSON.parse(new TextDecoder('utf-8').decode(await new Response(ds.readable).arrayBuffer()));
    } else if (encoded.startsWith('STBND2:RAW:')) {
      const bin = atob(encoded.slice('STBND2:RAW:'.length));
      const u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      bundle = JSON.parse(new TextDecoder('utf-8').decode(u8));
    } else {
      return;
    }

    for (const wb of (bundle.worldbooks || [])) {
      if (!wb?.name || !wb?.data || existingWorlds.has(wb.name)) continue;
      try {
        const payload = JSON.parse(JSON.stringify(wb.data));
        if (!payload.entries || typeof payload.entries !== 'object') payload.entries = {};
        payload.name = wb.name;
        await hostWin.fetch('/api/worldinfo/edit', {
          method: 'POST',
          headers,
          body: JSON.stringify({ name: wb.name, data: payload }),
        });
      } catch (e) {
        console.warn('[ST-Capsule-Bootstrap] Worldbook write warning:', wb.name, e);
      }
    }

    if (typeof wiMod?.updateWorldInfoList === 'function') {
      try { await wiMod.updateWorldInfoList(); } catch {}
    } else if (typeof ctx.updateWorldInfoList === 'function') {
      try { await ctx.updateWorldInfoList(); } catch {}
    }

    if (manifest.primary_worldbook && charObj?.data?.extensions?.world !== manifest.primary_worldbook) {
      charObj.data = charObj.data || {};
      charObj.data.extensions = charObj.data.extensions || {};
      charObj.data.extensions.world = manifest.primary_worldbook;
      try {
        await hostWin.fetch('/api/characters/merge-attributes', {
          method: 'POST',
          headers,
          body: JSON.stringify({ avatar: charObj.avatar, data: { extensions: { world: manifest.primary_worldbook } } }),
        });
      } catch {}
    }

    if (expectedExtra.length > 0 && charKey) {
      if (liveWi) {
        if (typeof wiMod.charSetAuxWorlds === 'function' && ctx.menuType !== 'create') {
          try { wiMod.charSetAuxWorlds(charKey, expectedExtra); } catch {}
        }
        liveWi.charLore = Array.isArray(liveWi.charLore) ? liveWi.charLore : [];
        const staleIdx = liveWi.charLore.findIndex(e => e.name === charObj.avatar);
        if (staleIdx >= 0 && charObj.avatar !== charKey) liveWi.charLore.splice(staleIdx, 1);
        const idx = liveWi.charLore.findIndex(e => e.name === charKey);
        if (idx >= 0) liveWi.charLore[idx].extraBooks = expectedExtra;
        else liveWi.charLore.push({ name: charKey, extraBooks: expectedExtra });
        if (typeof scriptMod?.saveSettings === 'function') {
          await scriptMod.saveSettings();
        } else {
          ctx.saveSettingsDebounced?.();
        }
      } else {
        try {
          const freshResp = await hostWin.fetch('/api/settings/get', { method: 'POST', headers, body: '{}' });
          const freshJson = freshResp.ok ? await freshResp.json() : {};
          if (typeof freshJson.settings === 'string') {
            const sObj = JSON.parse(freshJson.settings);
            const wiBox = sObj.world_info_settings ? sObj.world_info_settings : (sObj.world_info ? sObj : (sObj.world_info_settings = {}));
            wiBox.world_info = wiBox.world_info || {};
            const cl = Array.isArray(wiBox.world_info.charLore) ? wiBox.world_info.charLore : [];
            const filtered = cl.filter(e => e.name !== charObj.avatar && e.name !== charKey);
            filtered.push({ name: charKey, extraBooks: expectedExtra });
            wiBox.world_info.charLore = filtered;
            await hostWin.fetch('/api/settings/save', {
              method: 'POST',
              headers,
              body: JSON.stringify(sObj),
            });
          }
        } catch (e) {
          console.warn('[ST-Capsule-Bootstrap] Direct settings save warning:', e);
        }
      }
    }

    if (bundle.preset?.name && bundle.preset?.data && pm?.savePreset) {
      try {
        const allowPresetTH = (pName) => {
          try {
            hostWin.localStorage?.setItem(\`AlertRegex_openai_\${pName}\`, 'true');
            const es = ctx.extensionSettings;
            if (es) {
              if (!es.preset_allowed_regex || typeof es.preset_allowed_regex !== 'object') es.preset_allowed_regex = {};
              if (!Array.isArray(es.preset_allowed_regex.openai)) es.preset_allowed_regex.openai = [];
              if (!es.preset_allowed_regex.openai.includes(pName)) es.preset_allowed_regex.openai.push(pName);
            }
            const applyTH = (root) => {
              if (!root || typeof root !== 'object') return;
              if (!root.script || typeof root.script !== 'object') root.script = {};
              for (const b of ['enabled', 'popuped']) {
                if (!root.script[b] || typeof root.script[b] !== 'object') root.script[b] = {};
                if (!Array.isArray(root.script[b].presets)) root.script[b].presets = [];
                if (!root.script[b].presets.includes(pName)) root.script[b].presets.push(pName);
              }
            };
            const thEl = hostWin.document?.getElementById?.('tavern_helper');
            const thApp = thEl?.__vue_app__;
            const pinia = thApp?._context?.provides?.pinia || thApp?.config?.globalProperties?.$pinia;
            const gs = pinia?._s?.get?.('global_settings');
            if (gs?.settings) applyTH(gs.settings);
            if (es?.tavern_helper) applyTH(es.tavern_helper);
          } catch {}
        };
        allowPresetTH(bundle.preset.name);
        await pm.savePreset(bundle.preset.name, bundle.preset.data);
        allowPresetTH(bundle.preset.name);
        const pv = pm.findPreset(bundle.preset.name);
        if (pv !== undefined && pv !== null) pm.selectPreset(pv);
      } catch (e) {
        console.warn('[ST-Capsule-Bootstrap] Preset install warning:', e);
      }
    }

    if (Array.isArray(bundle.chats) && bundle.chats.length > 0) {
      try {
        const cr = await hostWin.fetch('/api/characters/chats', {
          method: 'POST',
          headers,
          body: JSON.stringify({ avatar_url: charObj.avatar, simple: true }),
        });
        const ca = cr.ok ? await cr.json() : [];
        const existIds = new Set((Array.isArray(ca) ? ca : Object.values(ca || {})).map(c => c.file_id || String(c.file_name || '').replace(/\\.jsonl$/i, '')));
        for (const ch of bundle.chats) {
          const fid = String(ch?.file_id || '').replace(/\\.jsonl$/i, '').trim();
          if (!fid || !Array.isArray(ch.messages) || existIds.has(fid)) continue;
          await hostWin.fetch('/api/chats/save', {
            method: 'POST',
            headers,
            body: JSON.stringify({ ch_name: charObj.name, file_name: fid, chat: ch.messages, avatar_url: charObj.avatar, force: true }),
          });
          existIds.add(fid);
        }
      } catch {}
    }

    if (typeof wiMod?.setWorldInfoButtonClass === 'function') {
      try { wiMod.setWorldInfoButtonClass(chid); } catch {}
    }
    if (hostWin.toastr) {
      hostWin.toastr.success(\`已自动部署角色内置世界书（1 主 + \${expectedExtra.length} 附加）与预设，若未即时显示请刷新页面\`);
    }
  } catch (e) {
    console.warn('[ST-Capsule-Bootstrap]', e);
  }
})();
`.trim();

    return {
        type: 'script',
        enabled: true,
        id: 'stcap_v2_self_installer',
        name: `${prefix}单卡内置世界书与预设自动部署器`,
        info: '当未安装 ST-Capsule-Packer v2.0+ 时，由酒馆助手自动解包安装并挂接本卡内置的全部世界书与专属预设。',
        button: { enabled: false, buttons: [] },
        data: {},
        content: scriptCode,
    };
}

function mergeTavernHelperBootstrapScript(existingTavernHelper, prefix) {
    const bootstrapEntry = buildEmbeddedTavernHelperBootstrapEntry(prefix);

    // Format A: Tuple-array format used by some TavernHelper versions: [['scripts', [...]], ['variables', {...}]]
    if (Array.isArray(existingTavernHelper)) {
        const cloned = JSON.parse(JSON.stringify(existingTavernHelper));
        const scriptsEntry = cloned.find(item => Array.isArray(item) && item[0] === 'scripts');
        if (scriptsEntry && Array.isArray(scriptsEntry[1])) {
            const kept = scriptsEntry[1].filter(s => s && s.id !== bootstrapEntry.id);
            scriptsEntry[1] = [...kept, bootstrapEntry];
        } else {
            cloned.push(['scripts', [bootstrapEntry]]);
        }
        return cloned;
    }

    // Format B: Standard object format: { scripts: [...], variables: {...}, ... }
    if (existingTavernHelper && typeof existingTavernHelper === 'object') {
        const cloned = JSON.parse(JSON.stringify(existingTavernHelper));
        const prevScripts = Array.isArray(cloned.scripts) ? cloned.scripts : [];
        const kept = prevScripts.filter(s => s && s.id !== bootstrapEntry.id);
        cloned.scripts = [...kept, bootstrapEntry];
        if (!cloned.variables || typeof cloned.variables !== 'object') {
            cloned.variables = {};
        }
        return cloned;
    }

    return {
        scripts: [bootstrapEntry],
        variables: {},
    };
}

// ============================================================================
// 4. SillyTavern Host Context & Module Bridge
// ============================================================================
function getCtx() {
    return window.SillyTavern?.getContext?.() || {};
}

function isTauriTavernHost() {
    return Boolean(typeof window !== 'undefined' && (window.__TAURI__ || window.__TAURITAVERN__));
}

async function importFirstValid(candidates, validator) {
    for (const specifier of candidates) {
        if (!specifier) continue;
        try {
            const mod = await import(specifier);
            if (mod && (!validator || validator(mod))) {
                return mod;
            }
        } catch {}
    }
    return null;
}

async function getHostMods() {
    const origin = typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '';
    const abs = (p) => (origin ? `${origin}${p}` : p);

    const tasks = [];
    if (!modCache.scriptMod) {
        tasks.push(
            importFirstValid(
                ['../../../../script.js', abs('/script.js'), '../../../script.js'],
                m => typeof m.saveSettings === 'function' || Boolean(m.eventSource),
            ).then(m => { if (m) modCache.scriptMod = m; }),
        );
    }
    if (!modCache.wiMod) {
        tasks.push(
            importFirstValid(
                ['../../../world-info.js', abs('/scripts/world-info.js'), '../../world-info.js'],
                m => Boolean(m.world_info) || typeof m.updateWorldInfoList === 'function',
            ).then(m => { if (m) modCache.wiMod = m; }),
        );
    }
    if (!modCache.extMod) {
        tasks.push(
            importFirstValid(
                ['../../../extensions.js', abs('/scripts/extensions.js'), '../../extensions.js'],
                m => Boolean(m.extension_settings),
            ).then(m => { if (m) modCache.extMod = m; }),
        );
    }
    if (!modCache.pmMod) {
        tasks.push(
            importFirstValid(
                ['../../../preset-manager.js', abs('/scripts/preset-manager.js'), '../../preset-manager.js'],
                m => typeof m.getPresetManager === 'function',
            ).then(m => { if (m) modCache.pmMod = m; }),
        );
    }
    if (tasks.length > 0) await Promise.all(tasks);

    return {
        scriptMod: modCache.scriptMod || {},
        wiMod: modCache.wiMod || {},
        extMod: modCache.extMod || {},
        pmMod: modCache.pmMod || {},
    };
}

function getLiveWorldInfo(wiMod, ctx) {
    if (wiMod && wiMod.world_info && typeof wiMod.world_info === 'object') {
        return { worldInfo: wiMod.world_info, isLive: true };
    }
    if (ctx && ctx.worldInfo && typeof ctx.worldInfo === 'object') {
        return { worldInfo: ctx.worldInfo, isLive: true };
    }
    return { worldInfo: {}, isLive: false };
}

async function saveSettingsNow(scriptMod, ctx) {
    if (typeof scriptMod?.saveSettings === 'function') {
        await scriptMod.saveSettings();
        return 'immediate';
    }
    if (typeof ctx?.saveSettingsDebounced === 'function') {
        ctx.saveSettingsDebounced();
        return 'debounced';
    }
    return 'none';
}

async function persistCharLoreDirectApi(charKey, avatar, extraBooks) {
    const cleanBooks = [...new Set((extraBooks || []).filter(Boolean))];
    const setResp = await apiPost('/api/settings/get', {});
    const rawSettingsStr = setResp?.settings;
    if (typeof rawSettingsStr !== 'string' || !rawSettingsStr.trim()) {
        throw new Error('服务端 /api/settings/get 未返回 settings 快照，无法直写 charLore');
    }
    const settingsObj = JSON.parse(rawSettingsStr);
    const targetWiContainer = settingsObj.world_info_settings
        ? settingsObj.world_info_settings
        : (settingsObj.world_info ? settingsObj : (settingsObj.world_info_settings = {}));
    targetWiContainer.world_info = targetWiContainer.world_info || {};
    const prevLore = Array.isArray(targetWiContainer.world_info.charLore)
        ? targetWiContainer.world_info.charLore
        : [];
    const nextLore = prevLore.filter(e => e && e.name !== charKey && e.name !== avatar);
    if (cleanBooks.length > 0) {
        nextLore.push({ name: charKey, extraBooks: cleanBooks });
    }
    targetWiContainer.world_info.charLore = nextLore;
    await apiPost('/api/settings/save', settingsObj);
    return cleanBooks.length;
}

async function bindExtraWorldbooksToChar({ wiMod, scriptMod, ctx, charKey, avatar, expectedExtraBooks }) {
    const cleanBooks = [...new Set((expectedExtraBooks || []).filter(Boolean))];
    if (!charKey) {
        return { ok: cleanBooks.length === 0, boundCount: 0, expectedCount: cleanBooks.length, via: 'no-char-key' };
    }

    const { worldInfo, isLive } = getLiveWorldInfo(wiMod, ctx);

    if (isLive) {
        if (typeof wiMod?.charSetAuxWorlds === 'function' && ctx?.menuType !== 'create') {
            try { wiMod.charSetAuxWorlds(charKey, cleanBooks); } catch {}
        }
        worldInfo.charLore = Array.isArray(worldInfo.charLore) ? worldInfo.charLore : [];
        const stalePngIdx = worldInfo.charLore.findIndex(e => e && e.name === avatar);
        if (stalePngIdx >= 0 && avatar !== charKey) {
            worldInfo.charLore.splice(stalePngIdx, 1);
        }
        const cleanIdx = worldInfo.charLore.findIndex(e => e && e.name === charKey);
        if (cleanBooks.length > 0) {
            if (cleanIdx >= 0) {
                worldInfo.charLore[cleanIdx].extraBooks = [...cleanBooks];
            } else {
                worldInfo.charLore.push({ name: charKey, extraBooks: [...cleanBooks] });
            }
        } else if (cleanIdx >= 0) {
            worldInfo.charLore.splice(cleanIdx, 1);
        }

        const saveMode = await saveSettingsNow(scriptMod, ctx);
        const verifiedEntry = (worldInfo.charLore || []).find(e => e && e.name === charKey);
        const boundCount = Array.isArray(verifiedEntry?.extraBooks)
            ? cleanBooks.filter(b => verifiedEntry.extraBooks.includes(b)).length
            : 0;
        return {
            ok: boundCount === cleanBooks.length,
            boundCount,
            expectedCount: cleanBooks.length,
            via: `live-module:${saveMode}`,
        };
    }

    // Fallback when world-info.js module could not be imported (e.g. non-standard extension path)
    try {
        const boundCount = await persistCharLoreDirectApi(charKey, avatar, cleanBooks);
        return {
            ok: boundCount === cleanBooks.length,
            boundCount,
            expectedCount: cleanBooks.length,
            via: 'direct-settings-api',
        };
    } catch (err) {
        console.error('[ST-Capsule v2] Direct charLore fallback save failed:', err);
        return {
            ok: false,
            boundCount: 0,
            expectedCount: cleanBooks.length,
            via: 'failed',
            error: err?.message || String(err),
        };
    }
}

async function resolveFullCharacter(chid, { avatarHint = '', fallbackCardObj = null } = {}) {
    const ctx = getCtx();
    const { scriptMod } = await getHostMods();
    let characters = ctx.characters || [];
    let resolvedChid = chid;
    let charObj = characters[resolvedChid];

    if (!charObj && avatarHint) {
        resolvedChid = characters.findIndex(c => c && c.avatar === avatarHint);
        charObj = resolvedChid >= 0 ? characters[resolvedChid] : null;
    }
    if (!charObj) return { chid: resolvedChid, charObj: null, manifest: null, encodedBundle: null };

    const getBundleFields = (obj) => ({
        manifest: obj?.data?.extensions?.st_capsule_manifest || null,
        encodedBundle: obj?.data?.extensions?.st_capsule_bundle || null,
    });

    let { manifest, encodedBundle } = getBundleFields(charObj);

    // Unshallow character if host uses lazyLoadCharacters (common on PC large libraries & always on TauriTavern)
    if (!manifest || !encodedBundle || charObj.shallow) {
        const unshallowFn = ctx.unshallowCharacter || scriptMod?.unshallowCharacter;
        if (typeof unshallowFn === 'function' && resolvedChid >= 0) {
            try {
                await unshallowFn(resolvedChid);
                characters = getCtx().characters || characters;
                charObj = characters[resolvedChid] || charObj;
                ({ manifest, encodedBundle } = getBundleFields(charObj));
            } catch (e) {
                console.warn('[ST-Capsule v2] unshallowCharacter warning:', e);
            }
        }
    }

    // Direct /api/characters/get fallback if still shallow or missing extensions
    if ((!manifest || !encodedBundle) && charObj?.avatar) {
        try {
            const fullChar = await apiPost('/api/characters/get', { avatar_url: charObj.avatar });
            if (fullChar && typeof fullChar === 'object') {
                const fromApi = getBundleFields(fullChar);
                if (fromApi.manifest && fromApi.encodedBundle) {
                    charObj.data = charObj.data || {};
                    charObj.data.extensions = { ...(charObj.data.extensions || {}), ...(fullChar.data?.extensions || {}) };
                    manifest = fromApi.manifest;
                    encodedBundle = fromApi.encodedBundle;
                }
            }
        } catch {}
    }

    // Final fallback from caller-provided parsed card (e.g. immediately after plugin import)
    if ((!manifest || !encodedBundle) && fallbackCardObj) {
        const fromFallback = getBundleFields(fallbackCardObj);
        if (fromFallback.manifest && fromFallback.encodedBundle) {
            charObj.data = charObj.data || {};
            charObj.data.extensions = {
                ...(charObj.data.extensions || {}),
                st_capsule_manifest: fromFallback.manifest,
                st_capsule_bundle: fromFallback.encodedBundle,
            };
            manifest = fromFallback.manifest;
            encodedBundle = fromFallback.encodedBundle;
        }
    }

    return { chid: resolvedChid, charObj, manifest, encodedBundle };
}

async function apiPost(url, bodyObj, { timeoutMs = 0 } = {}) {
    const ctx = getCtx();
    const headers = ctx.getRequestHeaders
        ? ctx.getRequestHeaders()
        : (modCache.scriptMod?.getRequestHeaders ? modCache.scriptMod.getRequestHeaders() : { 'Content-Type': 'application/json' });
    const controller = (timeoutMs > 0 && typeof AbortController === 'function') ? new AbortController() : null;
    const timerId = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
        const resp = await fetch(url, {
            method: 'POST',
            headers,
            body: JSON.stringify(bodyObj ?? {}),
            ...(controller ? { signal: controller.signal } : {}),
        });
        if (!resp.ok) {
            const errText = await resp.text().catch(() => '');
            throw new Error(`HTTP ${resp.status} (${url}): ${errText}`);
        }
        const ct = resp.headers.get('content-type') || '';
        if (ct.includes('application/json')) return await resp.json();
        return await resp.text();
    } finally {
        if (timerId !== null) clearTimeout(timerId);
    }
}

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function sanitizeDownloadName(name) {
    return String(name || 'Character').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim() || 'Character';
}

function isLukerAndroidApp() {
    return Boolean(
        window.LukerAndroid &&
        (typeof window.LukerAndroid.saveFileFromUrl === 'function' ||
         typeof window.LukerAndroid.saveFileFromDataUrl === 'function')
    );
}

// ============================================================================
// 5. Core Lifecycle Engine: Auto-Unpack, Auto-Preset-Switch & Cascade Delete
// ============================================================================
function getTavernHelperGlobalSettingsStore(hostWin = window) {
    try {
        const el = hostWin?.document?.getElementById?.('tavern_helper');
        const app = el?.__vue_app__;
        const pinia = app?._context?.provides?.pinia || app?.config?.globalProperties?.$pinia;
        return pinia?._s?.get?.('global_settings') || null;
    } catch {
        return null;
    }
}

function syncTavernHelperScriptLists({ presetName = '', avatar = '', charName = '', extSettings = null, action = 'allow', hostWin = window } = {}) {
    let changed = false;
    const ensureList = (root, bucket, key) => {
        if (!root || typeof root !== 'object') return null;
        if (!root.script || typeof root.script !== 'object') root.script = {};
        if (!root.script[bucket] || typeof root.script[bucket] !== 'object') root.script[bucket] = {};
        if (!Array.isArray(root.script[bucket][key])) root.script[bucket][key] = [];
        return root.script[bucket][key];
    };
    const applyToRoot = (root) => {
        if (!root || typeof root !== 'object') return;
        if (presetName) {
            if (action === 'allow') {
                const enabledPresets = ensureList(root, 'enabled', 'presets');
                const popupedPresets = ensureList(root, 'popuped', 'presets');
                if (enabledPresets && !enabledPresets.includes(presetName)) {
                    enabledPresets.push(presetName);
                    changed = true;
                }
                if (popupedPresets && !popupedPresets.includes(presetName)) {
                    popupedPresets.push(presetName);
                    changed = true;
                }
            } else if (action === 'remove') {
                for (const bucket of ['enabled', 'popuped']) {
                    const list = root?.script?.[bucket]?.presets;
                    if (Array.isArray(list)) {
                        let idx;
                        while ((idx = list.indexOf(presetName)) >= 0) {
                            list.splice(idx, 1);
                            changed = true;
                        }
                    }
                }
            }
        }
        if (action === 'allow' && (avatar || charName)) {
            const popupedChars = ensureList(root, 'popuped', 'characters');
            if (popupedChars) {
                for (const id of [avatar, charName].filter(Boolean)) {
                    if (!popupedChars.includes(id)) {
                        popupedChars.push(id);
                        changed = true;
                    }
                }
            }
        }
    };

    try {
        const gs = getTavernHelperGlobalSettingsStore(hostWin);
        if (gs?.settings) {
            applyToRoot(gs.settings);
        }
        if (extSettings?.tavern_helper) {
            applyToRoot(extSettings.tavern_helper);
        }
    } catch {}
    return changed;
}

function suppressEnablementPopupsForCard(charObj, presetName, extSettings) {
    let changed = false;
    try {
        const avatar = charObj?.avatar;
        const charName = charObj?.name;
        if (avatar) {
            localStorage.setItem(`AlertWI_${avatar}`, 'true');
            localStorage.setItem(`AlertRegex_${avatar}`, 'true');
            if (!Array.isArray(extSettings.character_allowed_regex)) {
                extSettings.character_allowed_regex = [];
            }
            if (!extSettings.character_allowed_regex.includes(avatar)) {
                extSettings.character_allowed_regex.push(avatar);
                changed = true;
            }
        }
        if (presetName) {
            localStorage.setItem(`AlertRegex_openai_${presetName}`, 'true');
            if (!extSettings.preset_allowed_regex || typeof extSettings.preset_allowed_regex !== 'object') {
                extSettings.preset_allowed_regex = {};
            }
            if (!Array.isArray(extSettings.preset_allowed_regex.openai)) {
                extSettings.preset_allowed_regex.openai = [];
            }
            if (!extSettings.preset_allowed_regex.openai.includes(presetName)) {
                extSettings.preset_allowed_regex.openai.push(presetName);
                changed = true;
            }
        }
        if (syncTavernHelperScriptLists({ presetName, avatar, charName, extSettings, action: 'allow' })) {
            changed = true;
        }
    } catch {}
    return changed;
}

function isBundlePrefixedName(name) {
    return Boolean(extractLeadingPrefix(name) || extractTrailingTag(name));
}

function getPackerConfig(extSettings) {
    if (!extSettings.st_capsule_packer || typeof extSettings.st_capsule_packer !== 'object') {
        let lsMap = {};
        try { lsMap = JSON.parse(localStorage.getItem(LS_CHAR_PRESET_MAP) || '{}') || {}; } catch {}
        extSettings.st_capsule_packer = {
            char_preset_map: lsMap,
            fallback_normal_preset: localStorage.getItem(LS_LAST_NORMAL_PRESET) || '',
        };
    }
    if (!extSettings.st_capsule_packer.char_preset_map || typeof extSettings.st_capsule_packer.char_preset_map !== 'object') {
        extSettings.st_capsule_packer.char_preset_map = {};
    }
    if (!extSettings.st_capsule_packer.unpacked_chat_bundles || typeof extSettings.st_capsule_packer.unpacked_chat_bundles !== 'object') {
        extSettings.st_capsule_packer.unpacked_chat_bundles = {};
    }
    if (!extSettings.st_capsule_packer.migrated_chat_index || typeof extSettings.st_capsule_packer.migrated_chat_index !== 'object') {
        let lsMig = {};
        try { lsMig = JSON.parse(localStorage.getItem(LS_MIGRATED_CHAT_INDEX) || '{}') || {}; } catch {}
        extSettings.st_capsule_packer.migrated_chat_index = lsMig;
    }
    return extSettings.st_capsule_packer;
}

function rememberNormalPresetForCard(charObj, presetName, extSettings, saveSettingsDebouncedFn) {
    if (!presetName || isBundlePrefixedName(presetName)) return;
    const cfg = getPackerConfig(extSettings);
    cfg.fallback_normal_preset = presetName;
    try { localStorage.setItem(LS_LAST_NORMAL_PRESET, presetName); } catch {}

    const mf = charObj?.data?.extensions?.st_capsule_manifest;
    if (charObj?.avatar && (!mf || mf.spec !== BUNDLE_SPEC)) {
        if (cfg.char_preset_map[charObj.avatar] !== presetName) {
            cfg.char_preset_map[charObj.avatar] = presetName;
            try { localStorage.setItem(LS_CHAR_PRESET_MAP, JSON.stringify(cfg.char_preset_map)); } catch {}
            saveSettingsDebouncedFn?.();
        }
    }
}

function resolveBestOldCardPreset(charObj, pm, extSettings) {
    if (!pm) return '';
    const cfg = getPackerConfig(extSettings);
    const curPreset = pm.getSelectedPresetName?.() || '';
    const avatar = charObj?.avatar || '';

    // 1. Exact per-character remembered preset for THIS old card
    const perCharPreset = avatar ? cfg.char_preset_map[avatar] : '';
    if (perCharPreset && pm.findPreset?.(perCharPreset)) {
        return perCharPreset;
    }

    // If current preset is already a normal (non-prefixed) preset and this card had no specific override, keep it & bind it
    if (curPreset && !isBundlePrefixedName(curPreset)) {
        rememberNormalPresetForCard(charObj, curPreset, extSettings);
        return curPreset;
    }

    // 2. Global remembered normal preset before entering a 【...】 card
    const fallbackNormal = cfg.fallback_normal_preset || localStorage.getItem(LS_LAST_NORMAL_PRESET) || '';
    if (fallbackNormal && !isBundlePrefixedName(fallbackNormal) && pm.findPreset?.(fallbackNormal)) {
        return fallbackNormal;
    }

    // 3. Smart Strip-Prefix Fallback: e.g. 【AGY1128_01】最爱 kunlun_IDE_1.2r -> 最爱 kunlun_IDE_1.2r
    if (curPreset && isBundlePrefixedName(curPreset)) {
        const strippedBase = stripAnyBundleAffixes(curPreset);
        if (strippedBase && pm.findPreset?.(strippedBase)) {
            return strippedBase;
        }
    }

    // 4. First available non-prefixed normal preset in SillyTavern
    const allPresets = pm.getAllPresets?.() || [];
    const anyNormal = allPresets.find(p => p && !isBundlePrefixedName(p));
    return anyNormal || '';
}

function switchPresetCleanly(pm, targetPresetName) {
    if (!pm || !targetPresetName) return false;
    const currentName = pm.getSelectedPresetName?.() || '';
    if (currentName === targetPresetName) return true;
    const optionVal = pm.findPreset?.(targetPresetName);
    if (optionVal !== undefined && optionVal !== null && optionVal !== '') {
        isAutoSwitchingPreset = true;
        try {
            pm.selectPreset(optionVal);
        } finally {
            setTimeout(() => { isAutoSwitchingPreset = false; }, 400);
        }
        return true;
    }
    return false;
}

async function ensureCardBundleInstalled(chid, { forceReinstall = false, switchPreset = true, avatarHint = '', fallbackCardObj = null } = {}) {
    const ctx = getCtx();
    const characters = ctx.characters || [];
    const { chid: resolvedChid, charObj, manifest, encodedBundle } = await resolveFullCharacter(chid, {
        avatarHint,
        fallbackCardObj,
    });
    if (!charObj || !manifest || !encodedBundle || manifest.spec !== BUNDLE_SPEC) {
        return { ok: false, skipped: true, reason: 'not-bundle' };
    }

    const avatar = charObj.avatar;
    if (!avatar) return { ok: false, skipped: true, reason: 'no-avatar' };
    if (installingAvatars.has(avatar)) {
        if (switchPreset) pendingSwitchPresetAvatars.add(avatar);
        return { ok: false, skipped: true, reason: 'in-progress' };
    }

    const { wiMod, extMod, pmMod, scriptMod } = await getHostMods();
    const extension_settings = extMod.extension_settings || ctx.extensionSettings || {};
    const { worldInfo: world_info, isLive: hasLiveWorldInfo } = getLiveWorldInfo(wiMod, ctx);
    const getPresetManager = pmMod.getPresetManager || ctx.getPresetManager;
    const pm = typeof getPresetManager === 'function' ? getPresetManager('openai') : null;

    const charKey = getCharKeyWithoutExt(avatar);
    const sig = `${manifest.bundle_id || manifest.prefix}:${(manifest.all_worldbooks || []).length}:${manifest.bound_preset?.name || ''}`;

    const expectedAllBooks = Array.isArray(manifest.all_worldbooks) ? manifest.all_worldbooks.filter(Boolean) : [];
    const expectedExtraBooks = Array.isArray(manifest.extra_worldbooks) ? [...new Set(manifest.extra_worldbooks.filter(Boolean))] : [];

    // Helper: check if all expected extraBooks are currently bound on this character in live world_info
    const countCurrentlyBoundExtras = () => {
        if (!hasLiveWorldInfo) return -1;
        const arr = Array.isArray(world_info.charLore) ? world_info.charLore : [];
        const entry = arr.find(e => e && e.name === charKey);
        const set = new Set(Array.isArray(entry?.extraBooks) ? entry.extraBooks : []);
        return expectedExtraBooks.filter(b => set.has(b)).length;
    };

    // Fast check if already verified in this browser session and bindings still intact
    if (!forceReinstall && installedSessionSignatures.get(avatar) === sig) {
        const curBound = countCurrentlyBoundExtras();
        const stillBound = curBound < 0 || curBound === expectedExtraBooks.length;
        if (stillBound) {
            if (switchPreset && manifest.bound_preset?.name && pm) {
                const curPreset = pm.getSelectedPresetName?.() || '';
                const prevChar = lastVisitedAvatar ? characters.find(c => c.avatar === lastVisitedAvatar) : null;
                rememberNormalPresetForCard(prevChar, curPreset, extension_settings, ctx.saveSettingsDebounced);
                if (suppressEnablementPopupsForCard(charObj, manifest.bound_preset.name, extension_settings)) {
                    ctx.saveSettingsDebounced?.();
                }
                switchPresetCleanly(pm, manifest.bound_preset.name);
            }
            return {
                ok: true,
                cached: true,
                primaryBound: Boolean(manifest.primary_worldbook),
                boundExtraCount: expectedExtraBooks.length,
                expectedExtraCount: expectedExtraBooks.length,
            };
        }
    }

    // Check actual server world_names + charLore + preset presence
    let existingWorldSet = new Set(Array.isArray(wiMod.world_names) ? wiMod.world_names : []);
    let serverSettingsObj = null;
    if (existingWorldSet.size === 0 || forceReinstall || !hasLiveWorldInfo) {
        try {
            const setJson = await apiPost('/api/settings/get', {});
            existingWorldSet = new Set(setJson.world_names || []);
            if (!hasLiveWorldInfo && typeof setJson.settings === 'string') {
                try { serverSettingsObj = JSON.parse(setJson.settings); } catch {}
            }
        } catch {}
    }

    const missingBooks = expectedAllBooks.filter(b => !existingWorldSet.has(b));
    const charLoreArr = hasLiveWorldInfo
        ? (Array.isArray(world_info.charLore) ? world_info.charLore : [])
        : (Array.isArray(serverSettingsObj?.world_info_settings?.world_info?.charLore)
            ? serverSettingsObj.world_info_settings.world_info.charLore
            : []);
    const loreEntry = charLoreArr.find(e => e && e.name === charKey);
    const currentExtraSet = new Set(loreEntry?.extraBooks || []);
    const bindingComplete = expectedExtraBooks.every(b => currentExtraSet.has(b)) &&
        (!manifest.primary_worldbook || charObj?.data?.extensions?.world === manifest.primary_worldbook);

    const boundPresetName = manifest.bound_preset?.name || '';
    const hasBoundPreset = !boundPresetName || Boolean(pm?.findPreset?.(boundPresetName));
    const packerCfg = getPackerConfig(extension_settings);
    const chatsComplete = !manifest.has_chats || packerCfg.unpacked_chat_bundles[avatar] === sig;

    if (suppressEnablementPopupsForCard(charObj, boundPresetName, extension_settings)) {
        ctx.saveSettingsDebounced?.();
    }

    if (!forceReinstall && missingBooks.length === 0 && bindingComplete && hasBoundPreset && chatsComplete) {
        installedSessionSignatures.set(avatar, sig);
        if (switchPreset && boundPresetName && pm) {
            const curPreset = pm.getSelectedPresetName?.() || '';
            const prevChar = lastVisitedAvatar ? characters.find(c => c.avatar === lastVisitedAvatar) : null;
            rememberNormalPresetForCard(prevChar, curPreset, extension_settings, ctx.saveSettingsDebounced);
            if (curPreset !== boundPresetName && switchPresetCleanly(pm, boundPresetName)) {
                if (window.toastr) window.toastr.info(`已自动切换专属预设：${boundPresetName}`, '角色绑定预设');
            }
        }
        return {
            ok: true,
            alreadyComplete: true,
            primaryBound: Boolean(manifest.primary_worldbook),
            boundExtraCount: expectedExtraBooks.length,
            expectedExtraCount: expectedExtraBooks.length,
        };
    }

    // Need to unpack & install!
    installingAvatars.add(avatar);
    try {
        if (window.toastr) {
            window.toastr.info(
                `正在自动展开 ${manifest.prefix || ''} 内置的 ${expectedAllBooks.length} 本世界书（1 主 + ${expectedExtraBooks.length} 附加）与专属预设...`,
                '单卡全内置自动部署',
                { timeOut: 4000 },
            );
        }

        const bundle = await decodeBundlePayload(encodedBundle);

        // 1. Write all worldbooks with per-book isolation so 1 faulty book never aborts charLore binding
        const booksToWrite = (bundle.worldbooks || []).filter(wb => wb?.name && wb?.data && (forceReinstall || !existingWorldSet.has(wb.name)));
        let writtenBookCount = 0;
        const failedBookNames = [];
        for (const wb of booksToWrite) {
            try {
                const payload = JSON.parse(JSON.stringify(wb.data));
                if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
                    throw new Error('Worldbook data is not an object');
                }
                if (!payload.entries || typeof payload.entries !== 'object') {
                    payload.entries = {};
                }
                payload.name = wb.name;
                await apiPost('/api/worldinfo/edit', { name: wb.name, data: payload });
                writtenBookCount++;
            } catch (wbErr) {
                failedBookNames.push(wb.name);
                console.warn(`[ST-Capsule v2] Failed to write worldbook ${wb.name}:`, wbErr);
            }
        }

        // 2. CRITICAL: Refresh SillyTavern's in-memory world_names & dropdowns!
        const refreshWiList = wiMod.updateWorldInfoList || ctx.updateWorldInfoList;
        if (typeof refreshWiList === 'function') {
            try { await refreshWiList(); } catch (e) { console.warn('[ST-Capsule v2] updateWorldInfoList warning:', e); }
        }

        // 3. Bind primary worldbook on character (and sync #character_world DOM if currently open)
        if (manifest.primary_worldbook) {
            charObj.data = charObj.data || {};
            charObj.data.extensions = charObj.data.extensions || {};
            const needsPrimaryUpdate = charObj.data.extensions.world !== manifest.primary_worldbook;
            charObj.data.extensions.world = manifest.primary_worldbook;
            if (needsPrimaryUpdate || forceReinstall) {
                await apiPost('/api/characters/merge-attributes', {
                    avatar: charObj.avatar,
                    data: { extensions: { world: manifest.primary_worldbook } },
                }).catch((e) => console.warn('[ST-Capsule v2] merge-attributes primary world warning:', e));
            }
            try {
                const activeChid = getCtx().characterId;
                const uiChid = typeof window.$ === 'function' ? window.$('#set_character_world').data('chid') : undefined;
                if (activeChid === resolvedChid || uiChid === resolvedChid) {
                    const cwEl = document.getElementById('character_world');
                    if (cwEl) cwEl.value = manifest.primary_worldbook;
                }
            } catch {}
        }

        // 4. CRITICAL: Bind extraBooks using exact stripped charKey & persist IMMEDIATELY before preset/chats!
        const bindRes = await bindExtraWorldbooksToChar({
            wiMod,
            scriptMod,
            ctx,
            charKey,
            avatar,
            expectedExtraBooks,
        });

        // 5. Install & select bound OpenAI preset (isolated try/catch so preset errors never roll back worldbooks)
        let presetError = '';
        const shouldSwitchPreset = switchPreset || pendingSwitchPresetAvatars.has(avatar);
        if (bundle.preset?.name && bundle.preset?.data && pm?.savePreset) {
            try {
                const curPreset = pm.getSelectedPresetName?.() || '';
                const prevChar = lastVisitedAvatar ? characters.find(c => c.avatar === lastVisitedAvatar) : null;
                rememberNormalPresetForCard(prevChar, curPreset, extension_settings, ctx.saveSettingsDebounced);
                const pCopy = JSON.parse(JSON.stringify(bundle.preset.data));
                pCopy.name = bundle.preset.name;
                suppressEnablementPopupsForCard(charObj, bundle.preset.name, extension_settings);
                await pm.savePreset(bundle.preset.name, pCopy);
                suppressEnablementPopupsForCard(charObj, bundle.preset.name, extension_settings);
                if (shouldSwitchPreset) {
                    switchPresetCleanly(pm, bundle.preset.name);
                }
            } catch (pErr) {
                presetError = pErr?.message || String(pErr);
                console.warn('[ST-Capsule v2] Preset install warning:', pErr);
            }
        }

        // 6. Optional chats inside bundle (only if bundle explicitly carries chats)
        let restoredChatCount = 0;
        let chatRestoreErrors = 0;
        if (Array.isArray(bundle.chats) && bundle.chats.length > 0) {
            let existingServerChatIds = new Set();
            try {
                const existResp = await apiPost('/api/characters/chats', { avatar_url: avatar, simple: true });
                const existArr = Array.isArray(existResp) ? existResp : Object.values(existResp || {});
                existingServerChatIds = new Set(existArr.map(c => c.file_id || String(c.file_name || '').replace(/\.jsonl$/i, '')));
            } catch {}

            const batchAllocatedIds = new Set();
            const importChatIdMap = new Map();
            const preparedChats = [];
            for (const ch of bundle.chats) {
                if (!ch?.file_id || !Array.isArray(ch.messages)) continue;
                const origId = String(ch.file_id).replace(/\.jsonl$/i, '').trim();
                if (!origId) continue;
                let safeFileId;
                if (utf8ByteLength(origId) <= LUKER_REPO_MAX_BYTES && !batchAllocatedIds.has(origId)) {
                    safeFileId = origId;
                    batchAllocatedIds.add(origId);
                } else {
                    safeFileId = shortenChatIdForLuker(origId, manifest.prefix || '[S]', batchAllocatedIds, LUKER_SAFE_CHAT_ID_BYTES);
                }
                importChatIdMap.set(ch.file_id, safeFileId);
                importChatIdMap.set(origId, safeFileId);
                preparedChats.push({ origId, safeFileId, messages: ch.messages });
            }

            for (const item of preparedChats) {
                if (existingServerChatIds.has(item.safeFileId) || existingServerChatIds.has(item.origId)) {
                    continue;
                }
                const remappedMessages = remapChatReferences(item.messages, importChatIdMap);
                try {
                    await apiPost('/api/chats/save', {
                        ch_name: charObj.name,
                        file_name: item.safeFileId,
                        chat: remappedMessages,
                        avatar_url: avatar,
                        force: true,
                    });
                    existingServerChatIds.add(item.safeFileId);
                    restoredChatCount++;
                } catch (chatErr) {
                    chatRestoreErrors++;
                    console.warn(`[ST-Capsule v2] Failed to restore chat ${item.safeFileId}:`, chatErr);
                }
            }
            if (chatRestoreErrors === 0) {
                packerCfg.unpacked_chat_bundles[avatar] = sig;
            }
        }

        // 7. Final settings save + update globe indicator
        await saveSettingsNow(scriptMod, ctx);
        if (typeof wiMod.setWorldInfoButtonClass === 'function' && resolvedChid >= 0) {
            try { wiMod.setWorldInfoButtonClass(resolvedChid); } catch {}
        }

        if (bindRes.ok && failedBookNames.length === 0 && !presetError) {
            installedSessionSignatures.set(avatar, sig);
        }

        if (window.toastr) {
            const chatNote = restoredChatCount > 0
                ? `，并恢复 ${restoredChatCount} 段聊天记录`
                : '';
            const primaryLabel = manifest.primary_worldbook ? '1 本主世界书 + ' : '';
            if (bindRes.ok && failedBookNames.length === 0 && !presetError) {
                const reloadHint = bindRes.via === 'direct-settings-api' ? '（已直写设置，刷新页面后即可在界面查看）' : '（可在角色「更多 → 链接的世界书」查看，无需在全局手动勾选）';
                window.toastr.success(
                    `已自动挂接 ${primaryLabel}${bindRes.boundCount} 本附加世界书并激活专属预设${chatNote}${reloadHint}`,
                    '单卡全内置部署完成',
                );
            } else {
                const issues = [];
                if (failedBookNames.length > 0) issues.push(`${failedBookNames.length} 本世界书写入失败`);
                if (!bindRes.ok) issues.push(`附加世界书仅挂接 ${bindRes.boundCount}/${bindRes.expectedCount} 本`);
                if (presetError) issues.push(`预设写入异常 (${presetError})`);
                window.toastr.warning(
                    `部署部分完成（已写 ${writtenBookCount} 本书，附加绑定 ${bindRes.boundCount}/${bindRes.expectedCount} 本）：${issues.join('；')}。可在打包器内点击「重检并补挂」重试。`,
                    '单卡部署提示',
                    { timeOut: 8000 },
                );
            }
        }
        return {
            ok: bindRes.ok && failedBookNames.length === 0,
            writtenBookCount,
            failedBookNames,
            primaryBound: Boolean(manifest.primary_worldbook),
            boundExtraCount: bindRes.boundCount,
            expectedExtraCount: bindRes.expectedCount,
            bindVia: bindRes.via,
            presetError,
            restoredChatCount,
        };
    } catch (err) {
        console.error('[ST-Capsule v2] Auto-install error:', err);
        if (window.toastr) window.toastr.error(`自动部署内置资产出错：${err?.message || err}`);
        return { ok: false, error: err?.message || String(err) };
    } finally {
        installingAvatars.delete(avatar);
        pendingSwitchPresetAvatars.delete(avatar);
    }
}

async function handleUserManualPresetChanged() {
    if (isAutoSwitchingPreset) return;
    try {
        const ctx = getCtx();
        const chid = ctx.characterId;
        if (chid === undefined || chid === null || !ctx.characters?.[chid]) return;
        const charObj = ctx.characters[chid];
        const { pmMod, extMod } = await getHostMods();
        const extension_settings = extMod.extension_settings || ctx.extensionSettings || {};
        const getPresetManager = pmMod.getPresetManager || ctx.getPresetManager;
        const pm = typeof getPresetManager === 'function' ? getPresetManager('openai') : null;
        const curPreset = pm?.getSelectedPresetName?.() || '';
        if (!curPreset) return;

        // Whenever user manually picks a normal preset on an old/normal card, bind & remember it for that card!
        rememberNormalPresetForCard(charObj, curPreset, extension_settings, ctx.saveSettingsDebounced);
    } catch {}
}

async function handleChatChangedAutoHooks() {
    try {
        const ctx = getCtx();
        const chid = ctx.characterId;
        const { pmMod, extMod } = await getHostMods();
        const extension_settings = extMod.extension_settings || ctx.extensionSettings || {};
        const getPresetManager = pmMod.getPresetManager || ctx.getPresetManager;
        const pm = typeof getPresetManager === 'function' ? getPresetManager('openai') : null;

        if (chid === undefined || chid === null || !ctx.characters?.[chid]) return;
        const { charObj, manifest } = await resolveFullCharacter(chid);
        if (!charObj) return;

        if (manifest && manifest.spec === BUNDLE_SPEC) {
            await ensureCardBundleInstalled(chid, { switchPreset: true });
        } else if (pm) {
            // Switched to an old / normal character: restore THIS old card's own preset (or smart strip-prefix fallback)!
            const curPreset = pm.getSelectedPresetName?.() || '';
            const targetOldPreset = resolveBestOldCardPreset(charObj, pm, extension_settings);
            if (targetOldPreset && targetOldPreset !== curPreset) {
                if (switchPresetCleanly(pm, targetOldPreset)) {
                    rememberNormalPresetForCard(charObj, targetOldPreset, extension_settings, ctx.saveSettingsDebounced);
                    if (window.toastr) {
                        window.toastr.info(`已自动切回旧卡原预设：${targetOldPreset}`, '旧卡预设自动还原');
                    }
                }
            }
        }
        lastVisitedAvatar = charObj.avatar || '';
    } catch (err) {
        console.warn('[ST-Capsule v2] CHAT_CHANGED hook warning:', err);
    }
}

async function deleteBundleAssetsByPrefixOrManifest({ prefix, worldbookNames = [], presetName = '', deletedAvatar = '' }) {
    const ctx = getCtx();
    const { wiMod, pmMod, scriptMod, extMod } = await getHostMods();
    const { worldInfo: world_info } = getLiveWorldInfo(wiMod, ctx);
    const extension_settings = extMod.extension_settings || ctx.extensionSettings || {};
    const getPresetManager = pmMod.getPresetManager || ctx.getPresetManager;
    const pm = typeof getPresetManager === 'function' ? getPresetManager('openai') : null;

    // Safety check: ensure no OTHER remaining character card uses the exact same prefix
    const remainingChars = (ctx.characters || []).filter(c => c && c.avatar !== deletedAvatar);
    if (prefix) {
        const stillUsed = remainingChars.some(c =>
            c?.data?.extensions?.st_capsule_manifest?.prefix === prefix ||
            String(c?.name || '').startsWith(prefix)
        );
        if (stillUsed) {
            console.info(`[ST-Capsule v2] Prefix ${prefix} is still used by another character; skipping shared deletion.`);
            return { deletedBooks: 0, deletedPresets: 0, skippedShared: true };
        }
    }

    // Gather all current world_names from server
    let serverWorlds = [];
    try {
        const setJson = await apiPost('/api/settings/get', {});
        serverWorlds = setJson.world_names || [];
    } catch {
        serverWorlds = Array.isArray(wiMod.world_names) ? [...wiMod.world_names] : [];
    }

    const booksToDelete = new Set(worldbookNames.filter(Boolean));
    if (prefix) {
        for (const w of serverWorlds) {
            if (w.startsWith(prefix) || w.endsWith(prefix)) booksToDelete.add(w);
        }
    }

    const serverWorldSet = new Set(serverWorlds);
    let deletedBooks = 0;
    for (const wbName of booksToDelete) {
        if (!serverWorldSet.has(wbName)) continue;
        try {
            await apiPost('/api/worldinfo/delete', { name: wbName });
            deletedBooks++;
        } catch (err) {
            console.warn(`[ST-Capsule v2] Failed to delete worldbook ${wbName}:`, err);
        }
    }

    // Clean charLore references
    if (Array.isArray(world_info.charLore)) {
        const deletedKey = getCharKeyWithoutExt(deletedAvatar);
        world_info.charLore = world_info.charLore
            .filter(entry => !deletedKey || (entry.name !== deletedKey && entry.name !== deletedAvatar))
            .map(entry => ({
                ...entry,
                extraBooks: (entry.extraBooks || []).filter(b => !booksToDelete.has(b)),
            }))
            .filter(entry => Array.isArray(entry.extraBooks) && entry.extraBooks.length > 0);
    }

    // Also remove from global selected_world_info if present
    if (Array.isArray(wiMod.selected_world_info)) {
        for (let i = wiMod.selected_world_info.length - 1; i >= 0; i--) {
            if (booksToDelete.has(wiMod.selected_world_info[i])) {
                wiMod.selected_world_info.splice(i, 1);
            }
        }
    }

    if (typeof wiMod.updateWorldInfoList === 'function') {
        await wiMod.updateWorldInfoList();
    }

    // Delete bound / prefixed OpenAI presets
    const presetsToDelete = new Set();
    if (presetName) presetsToDelete.add(presetName);
    if (prefix && pm?.getAllPresets) {
        for (const pName of (pm.getAllPresets() || [])) {
            if (pName.startsWith(prefix) || pName.endsWith(prefix)) presetsToDelete.add(pName);
        }
    }

    let deletedPresets = 0;
    for (const pName of presetsToDelete) {
        try {
            if (pm) {
                const curSelected = pm.getSelectedPresetName?.() || '';
                if (curSelected === pName) {
                    const fallback = localStorage.getItem(LS_LAST_NORMAL_PRESET) ||
                        (pm.getAllPresets?.() || []).find(x => !presetsToDelete.has(x)) || '';
                    if (fallback) switchPresetCleanly(pm, fallback);
                }
            }
            await apiPost('/api/presets/delete', { name: pName, apiId: 'openai' });
            if (extension_settings?.preset_allowed_regex?.openai) {
                extension_settings.preset_allowed_regex.openai =
                    extension_settings.preset_allowed_regex.openai.filter(x => x !== pName);
            }
            syncTavernHelperScriptLists({ presetName: pName, extSettings: extension_settings, action: 'remove' });
            localStorage.removeItem(`AlertRegex_openai_${pName}`);
            deletedPresets++;
        } catch (err) {
            console.warn(`[ST-Capsule v2] Preset delete warning (${pName}):`, err);
        }
    }

    // Reload preset dropdown list cleanly
    if (deletedPresets > 0) {
        try {
            const setJson = await apiPost('/api/settings/get', {});
            if (pm && setJson.openai_setting_names && pm.presetNames) {
                // Trigger ST settings sync if available
            }
        } catch {}
    }

    if (deletedAvatar) {
        installedSessionSignatures.delete(deletedAvatar);
        const packerCfg = getPackerConfig(extension_settings);
        delete packerCfg.unpacked_chat_bundles[deletedAvatar];
        delete packerCfg.char_preset_map[deletedAvatar];
    }

    if (typeof scriptMod.saveSettings === 'function') {
        await scriptMod.saveSettings();
    } else {
        ctx.saveSettingsDebounced?.();
    }

    return { deletedBooks, deletedPresets, skippedShared: false };
}

async function handleCharacterDeletedEvent(payload) {
    try {
        const character = payload?.character;
        if (!character) return;
        const avatar = character.avatar || '';
        const manifest = character?.data?.extensions?.st_capsule_manifest;
        const leadingPfx = manifest?.prefix || extractLeadingPrefix(character.name || '');

        if (!manifest && !leadingPfx) return;

        const wbList = manifest?.all_worldbooks || [];
        const boundPreset = manifest?.bound_preset?.name || '';

        const res = await deleteBundleAssetsByPrefixOrManifest({
            prefix: leadingPfx,
            worldbookNames: wbList,
            presetName: boundPreset,
            deletedAvatar: avatar,
        });

        if (!res.skippedShared && (res.deletedBooks > 0 || res.deletedPresets > 0)) {
            if (window.toastr) {
                window.toastr.success(
                    `已随角色卡一并删除 ${res.deletedBooks} 本世界书与 ${res.deletedPresets} 套专属预设 (${leadingPfx || '绑定包'})`,
                    '全家桶级联清理完成',
                );
            }
        }
    } catch (err) {
        console.error('[ST-Capsule v2] CHARACTER_DELETED cascade error:', err);
    }
}

// ============================================================================
// 5.5. Cross-Version Chat Migration & Adaptation Engine
// ============================================================================
const LUKER_MIGRATE_MAIN_MAX_BYTES = 100;   // <= 100B leaves 28B headroom for future Branch/Checkpoint
const LUKER_MIGRATE_BRANCH_MAX_BYTES = 112; // <= 112B for chats already carrying Branch/Checkpoint suffix

function getCharacterSeriesKey(rawName) {
    let base = stripAnyBundleAffixes(rawName || '');
    base = stripEmojiModifiers(base)
        .replace(/^[⭐️⭐★☆✦✧◆◇•\s]+/u, '')
        .replace(/\uFE0F/gu, '')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();
    return base;
}

function extractReadableChatPreview(rawMes) {
    let s = String(rawMes || '');
    if (!s || s === '[The chat is empty]') return '（暂无正文内容）';
    // Strip HTML comments (e.g. [IDE_AST_TRACE]), <style>/<script> blocks, FastIO IDE headers, and tags
    s = s
        .replace(/<!--[\s\S]*?-->/g, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/^\[(?:FastIO Node|Output Channel|Antigravity IDE Viewport)[^\]]*\]\s*/gmi, '')
        .replace(/<\/?(?:content|hidden|think|thinking|details|summary|div|span|p|br|button|b|i|em|strong|small|h[1-6])[^>]*>/gi, ' ')
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    if (!s) return '（仅含标签/图片内容）';
    return s.length > 72 ? `${s.slice(0, 72)}…` : s;
}

function parseChatTreeMeta(fileId) {
    const id = String(fileId || '').replace(/\.jsonl$/i, '').trim();
    const branchMatch = id.match(/^(.*?)(\s+-\s+Branch\s+#\d+)$/i);
    const ckptMatch = id.match(/^(.*?)(\s+-\s+Checkpoint\s+#\d+)$/i);
    const tsMatch = id.match(/(\d{4}-\d{2}-\d{2}@\d{2}h\d{2}m\d{2}s(?:\d+ms)?)/);
    let kind = 'main';
    let badgeLabel = '主线';
    let parentStem = '';
    let tailTag = '';
    if (branchMatch) {
        kind = 'branch';
        badgeLabel = branchMatch[2].replace(/^\s*-\s*/, '');
        parentStem = branchMatch[1];
        tailTag = branchMatch[2];
    } else if (ckptMatch) {
        kind = 'ckpt';
        badgeLabel = ckptMatch[2].replace(/^\s*-\s*/, '');
        parentStem = ckptMatch[1];
        tailTag = ckptMatch[2];
    }
    const shortLabel = tsMatch
        ? `${tsMatch[1].replace('@', ' ').replace(/s\d+ms$/, 's')}${tailTag}`
        : (stripAnyBundleAffixes(id) || id);
    return { id, kind, badgeLabel, parentStem, tailTag, shortLabel };
}

function formatChatTimeShort(isoOrMs) {
    if (!isoOrMs) return '';
    const d = new Date(isoOrMs);
    if (Number.isNaN(d.getTime())) return '';
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    return `${mm}-${dd} ${hh}:${mi}`;
}

function allocateMigratedChatId(srcFileId, sourceChar, targetChar, usedTargetIds) {
    const cleanSrc = String(srcFileId || '').replace(/\.jsonl$/i, '').trim() || 'chat';
    const srcName = String(sourceChar?.name || '');
    const tgtName = String(targetChar?.name || '');
    const srcPfx = sourceChar?.data?.extensions?.st_capsule_manifest?.prefix || extractLeadingPrefix(srcName) || '';
    const tgtPfx = targetChar?.data?.extensions?.st_capsule_manifest?.prefix || extractLeadingPrefix(tgtName) || '';
    const meta = parseChatTreeMeta(cleanSrc);
    const maxBudget = meta.kind === 'main' ? LUKER_MIGRATE_MAIN_MAX_BYTES : LUKER_MIGRATE_BRANCH_MAX_BYTES;

    let candidate = cleanSrc;
    if (srcName && tgtName && cleanSrc.startsWith(srcName)) {
        candidate = tgtName + cleanSrc.slice(srcName.length);
    } else if (srcPfx && tgtPfx && cleanSrc.startsWith(srcPfx)) {
        candidate = tgtPfx + cleanSrc.slice(srcPfx.length);
    }

    // Preserve readable timestamp + branch/checkpoint tail when compacting for Luker 128B safety
    const fitWithTail = (rawCandidate, suffix = '') => {
        const withSuffix = `${rawCandidate}${suffix}`;
        if (utf8ByteLength(withSuffix) <= maxBudget) return withSuffix;
        const tailMatch = rawCandidate.match(/(\s*-\s*\d{4}-\d{2}-\d{2}@\d{2}h\d{2}m\d{2}s(?:\d+ms)?(?:\s+-\s+(?:Checkpoint|Branch)\s+#\d+)*)$/i)
            || rawCandidate.match(/(\s+-\s+(?:Checkpoint|Branch)\s+#\d+)+$/i);
        const tail = tailMatch ? tailMatch[0] : '';
        const head = tail ? rawCandidate.slice(0, rawCandidate.length - tail.length) : rawCandidate;
        const pfx = tgtPfx || '[M]';
        const suffixBytes = utf8ByteLength(suffix);
        const tailBytes = utf8ByteLength(tail);
        if (tail && utf8ByteLength(pfx) + tailBytes + suffixBytes <= maxBudget) {
            const headBudget = maxBudget - tailBytes - suffixBytes;
            const compactHead = truncateUtf8ByGrapheme(stripEmojiModifiers(head), headBudget) || pfx;
            const joined = `${compactHead}${tail}${suffix}`;
            if (utf8ByteLength(joined) <= LUKER_REPO_MAX_BYTES) return joined;
        }
        const totalCap = Math.max(8, maxBudget - suffixBytes);
        const fallbackHead = truncateUtf8ByGrapheme(stripEmojiModifiers(rawCandidate), totalCap) || `${pfx}chat`;
        return `${fallbackHead}${suffix}`;
    };

    const first = fitWithTail(candidate, '');
    if (utf8ByteLength(first) <= LUKER_REPO_MAX_BYTES && !usedTargetIds.has(first)) {
        usedTargetIds.add(first);
        return first;
    }
    for (let i = 2; i <= 500; i++) {
        const next = fitWithTail(candidate, `_m${i}`);
        if (utf8ByteLength(next) <= LUKER_REPO_MAX_BYTES && !usedTargetIds.has(next)) {
            usedTargetIds.add(next);
            return next;
        }
    }
    return shortenChatIdForLuker(candidate, tgtPfx || '[M]', usedTargetIds, LUKER_SAFE_CHAT_ID_BYTES);
}

function recordMigratedChat(extSettings, { targetAvatar, srcAvatar, srcFileId, dstFileId }) {
    try {
        const cfg = getPackerConfig(extSettings);
        const idx = cfg.migrated_chat_index;
        if (!Array.isArray(idx[targetAvatar])) idx[targetAvatar] = [];
        const existing = idx[targetAvatar].find(r => r && r.srcAvatar === srcAvatar && r.srcFileId === srcFileId);
        const now = new Date().toISOString();
        if (existing) {
            existing.dstFileId = dstFileId;
            existing.migratedAt = now;
        } else {
            idx[targetAvatar].push({ srcAvatar, srcFileId, dstFileId, migratedAt: now });
        }
        try { localStorage.setItem(LS_MIGRATED_CHAT_INDEX, JSON.stringify(idx)); } catch {}
    } catch {}
}

function getMigratedMapForPair(extSettings, srcAvatar, targetAvatar, targetExistingIds) {
    const map = new Map(); // srcFileId -> dstFileId (only if dst still exists on target)
    try {
        const cfg = getPackerConfig(extSettings);
        const list = cfg.migrated_chat_index?.[targetAvatar];
        if (Array.isArray(list)) {
            for (const r of list) {
                if (!r || r.srcAvatar !== srcAvatar || !r.srcFileId || !r.dstFileId) continue;
                if (!targetExistingIds || targetExistingIds.has(r.dstFileId)) {
                    map.set(r.srcFileId, r.dstFileId);
                }
            }
        }
    } catch {}
    return map;
}

function renameVariablesDeep(obj, renameMap) {
    if (!obj || typeof obj !== 'object' || !renameMap || typeof renameMap !== 'object') return obj;
    if (Array.isArray(obj)) return obj.map(item => renameVariablesDeep(item, renameMap));
    const out = {};
    for (const [k, v] of Object.entries(obj)) {
        const nextKey = Object.prototype.hasOwnProperty.call(renameMap, k) ? renameMap[k] : k;
        out[nextKey] = renameVariablesDeep(v, renameMap);
    }
    return out;
}

function applyTextReplacements(str, rules) {
    if (typeof str !== 'string' || !Array.isArray(rules) || rules.length === 0) return str;
    let out = str;
    for (const rule of rules) {
        if (!rule || typeof rule.find !== 'string' || !rule.find) continue;
        const repl = typeof rule.replace === 'string' ? rule.replace : '';
        try {
            if (rule.isRegex) {
                out = out.replace(new RegExp(rule.find, rule.flags || 'g'), repl);
            } else {
                out = out.split(rule.find).join(repl);
            }
        } catch {}
    }
    return out;
}

function getTargetGreetingsList(targetChar) {
    const list = [];
    const first = targetChar?.data?.first_mes ?? targetChar?.first_mes ?? '';
    list.push({ index: 0, label: `开场白 #0 (默认): ${extractReadableChatPreview(first).slice(0, 32)}`, text: String(first || '') });
    const alts = Array.isArray(targetChar?.data?.alternate_greetings) ? targetChar.data.alternate_greetings : [];
    alts.forEach((txt, i) => {
        list.push({ index: i + 1, label: `备用开场白 #${i + 1}: ${extractReadableChatPreview(txt).slice(0, 32)}`, text: String(txt || '') });
    });
    return list;
}

function adaptChatMessagesForTarget(rawMessages, {
    sourceChar,
    targetChar,
    sourceFileId,
    renameAssistant = true,
    clearTimedWorldInfo = true,
    greetingMode = 'keep',
    greetingIndex = 0,
    chatIdMap = null,
} = {}) {
    if (!Array.isArray(rawMessages) || rawMessages.length === 0) return [];
    const messages = JSON.parse(JSON.stringify(rawMessages));
    const srcName = String(sourceChar?.name || '');
    const srcAvatar = String(sourceChar?.avatar || '');
    const tgtName = String(targetChar?.name || '');
    const tgtAvatar = String(targetChar?.avatar || '');
    const migRules = targetChar?.data?.extensions?.st_capsule_manifest?.migration_rules || null;
    const varRenames = migRules?.variable_renames && typeof migRules.variable_renames === 'object' ? migRules.variable_renames : null;
    const textRepls = Array.isArray(migRules?.text_replacements) ? migRules.text_replacements : null;

    // 1. Adapt header metadata (messages[0])
    const header = messages[0];
    if (header && typeof header === 'object') {
        if (renameAssistant && tgtName) {
            if (header.character_name && header.character_name !== 'unused') {
                header.character_name = tgtName;
            }
        }
        if (!header.chat_metadata || typeof header.chat_metadata !== 'object') {
            header.chat_metadata = {};
        }
        if (clearTimedWorldInfo) {
            header.chat_metadata.timedWorldInfo = { sticky: {}, cooldown: {} };
        }
        if (varRenames && header.chat_metadata.variables) {
            header.chat_metadata.variables = renameVariablesDeep(header.chat_metadata.variables, varRenames);
        }
        header.chat_metadata.stcap_migrated_from = {
            source_avatar: srcAvatar,
            source_name: srcName,
            source_file_id: sourceFileId,
            target_avatar: tgtAvatar,
            migrated_at: new Date().toISOString(),
        };
    }

    // 2. Adapt Floor 0 greeting if requested
    if (greetingMode !== 'keep' && messages.length > 1) {
        const floor0 = messages[1];
        if (floor0 && typeof floor0 === 'object' && !floor0.is_user && !floor0.is_system) {
            const greetings = getTargetGreetingsList(targetChar);
            const picked = greetings[greetingIndex] || greetings[0];
            if (picked && picked.text) {
                if (greetingMode === 'replace_with_target') {
                    floor0.mes = picked.text;
                    if (Array.isArray(floor0.swipes) && floor0.swipes.length > 0) {
                        const sid = Number.isInteger(floor0.swipe_id) && floor0.swipe_id >= 0 && floor0.swipe_id < floor0.swipes.length ? floor0.swipe_id : 0;
                        floor0.swipes[sid] = picked.text;
                    }
                } else if (greetingMode === 'append_target_swipe') {
                    if (!Array.isArray(floor0.swipes) || floor0.swipes.length === 0) {
                        floor0.swipes = [String(floor0.mes || '')];
                        floor0.swipe_id = 0;
                    }
                    if (!floor0.swipes.includes(picked.text)) {
                        floor0.swipes.push(picked.text);
                        if (Array.isArray(floor0.swipe_info)) {
                            floor0.swipe_info.push({ send_date: new Date().toISOString(), gen_started: null, gen_finished: null, extra: {} });
                        }
                    }
                }
            }
        }
    }

    // 3. Adapt every message floor
    for (let i = 1; i < messages.length; i++) {
        const m = messages[i];
        if (!m || typeof m !== 'object') continue;
        if (!m.is_user && !m.is_system) {
            if (renameAssistant && tgtName) {
                m.name = tgtName;
            }
            if (m.force_avatar && srcAvatar && String(m.force_avatar).includes(srcAvatar)) {
                delete m.force_avatar;
            }
        }
        if (varRenames) {
            if (m.variables) m.variables = renameVariablesDeep(m.variables, varRenames);
            if (m.extra?.variables) m.extra.variables = renameVariablesDeep(m.extra.variables, varRenames);
        }
        if (textRepls) {
            if (typeof m.mes === 'string') m.mes = applyTextReplacements(m.mes, textRepls);
            if (Array.isArray(m.swipes)) {
                m.swipes = m.swipes.map(sw => typeof sw === 'string' ? applyTextReplacements(sw, textRepls) : sw);
            }
        }
    }

    // 4. Remap branch / checkpoint / main_chat references
    return chatIdMap ? remapChatReferences(messages, chatIdMap) : messages;
}

async function fetchCharacterChatList(avatar) {
    if (!avatar) return [];
    try {
        const resp = await apiPost('/api/characters/chats', { avatar_url: avatar });
        const arr = Array.isArray(resp) ? resp : Object.values(resp || {});
        return arr
            .filter(c => c && (c.file_id || c.file_name))
            .map(c => {
                const fileId = String(c.file_id || c.file_name || '').replace(/\.jsonl$/i, '').trim();
                const meta = parseChatTreeMeta(fileId);
                return {
                    file_id: fileId,
                    file_name: c.file_name || `${fileId}.jsonl`,
                    file_size: c.file_size || '',
                    chat_items: Number(c.chat_items ?? 0),
                    mes: c.mes || '',
                    preview: extractReadableChatPreview(c.mes),
                    last_mes: c.last_mes || '',
                    sort_time: Number(c.sort_time || 0) || (c.last_mes ? Date.parse(c.last_mes) || 0 : 0),
                    ...meta,
                };
            })
            .sort((a, b) => (b.sort_time || 0) - (a.sort_time || 0));
    } catch (err) {
        console.warn(`[ST-Capsule v2] Failed to list chats for ${avatar}:`, err);
        return [];
    }
}

async function findSameSeriesOldCardsWithChats(targetChar) {
    if (!targetChar?.avatar) return [];
    const targetKey = getCharacterSeriesKey(targetChar.name);
    if (!targetKey) return [];
    const chars = getCtx().characters || [];
    const candidates = chars.filter(c =>
        c && c.avatar && c.avatar !== targetChar.avatar &&
        getCharacterSeriesKey(c.name) === targetKey,
    );
    if (candidates.length === 0) return [];

    const results = [];
    for (const c of candidates) {
        const chats = await fetchCharacterChatList(c.avatar);
        const nonEmptyChats = chats.filter(x => x.chat_items > 1);
        if (chats.length > 0) {
            results.push({
                char: c,
                totalChats: chats.length,
                realChats: nonEmptyChats.length,
                latestTime: chats[0]?.sort_time || 0,
            });
        }
    }
    // Prefer cards with real (>1 floor) chats and most recent activity
    results.sort((a, b) => (b.realChats - a.realChats) || (b.latestTime - a.latestTime) || (b.totalChats - a.totalChats));
    return results;
}

async function migrateChatsBetweenCharacters({
    sourceChar,
    targetChar,
    selectedChatIds,
    options = {},
    onProgress = () => {},
} = {}) {
    const ctx = getCtx();
    const { extMod, scriptMod } = await getHostMods();
    const extension_settings = extMod.extension_settings || ctx.extensionSettings || {};
    const {
        renameAssistant = true,
        clearTimedWorldInfo = true,
        greetingMode = 'keep',
        greetingIndex = 0,
        conflictMode = 'skip', // 'skip' | 'copy'
    } = options;

    if (!sourceChar?.avatar || !targetChar?.avatar) {
        throw new Error('请先选择有效的源角色卡与目标角色卡');
    }
    if (sourceChar.avatar === targetChar.avatar) {
        throw new Error('源角色卡与目标角色卡不能相同');
    }
    const idsToProcess = [...new Set((selectedChatIds || []).filter(Boolean))];
    if (idsToProcess.length === 0) {
        throw new Error('请至少勾选一条要迁移的聊天记录');
    }

    // Ensure target character is unshallowed so greetings & manifest.migration_rules are available
    const tgtIdx = (ctx.characters || []).findIndex(c => c?.avatar === targetChar.avatar);
    let fullTarget = targetChar;
    if (tgtIdx >= 0) {
        const resolved = await resolveFullCharacter(tgtIdx, { avatarHint: targetChar.avatar });
        if (resolved?.charObj) fullTarget = resolved.charObj;
    }

    onProgress('正在核对目标角色卡现有聊天列表...');
    const targetChatsBefore = await fetchCharacterChatList(fullTarget.avatar);
    const usedTargetIds = new Set(targetChatsBefore.map(c => c.file_id));
    const alreadyMigMap = getMigratedMapForPair(extension_settings, sourceChar.avatar, fullTarget.avatar, usedTargetIds);

    // Pass 1: Plan unified chatIdMap (so parent/branch links stay 100% consistent!)
    const chatIdMap = new Map();
    const plan = [];
    // Include previously migrated items in chatIdMap so newly migrated child branches still link to them
    for (const [oldId, existDstId] of alreadyMigMap.entries()) {
        chatIdMap.set(oldId, existDstId);
    }

    for (const srcId of idsToProcess) {
        const existingDst = alreadyMigMap.get(srcId);
        if (conflictMode === 'skip' && existingDst && usedTargetIds.has(existingDst)) {
            chatIdMap.set(srcId, existingDst);
            plan.push({ srcId, dstId: existingDst, action: 'skip' });
            continue;
        }
        const dstId = allocateMigratedChatId(srcId, sourceChar, fullTarget, usedTargetIds);
        chatIdMap.set(srcId, dstId);
        plan.push({ srcId, dstId, action: 'write' });
    }

    const toWrite = plan.filter(p => p.action === 'write');
    const skippedCount = plan.length - toWrite.length;
    const writtenIds = [];
    const failedItems = [];

    // Pass 2 & 3: Read, adapt, and write each chat
    for (let i = 0; i < toWrite.length; i++) {
        const item = toWrite[i];
        onProgress(`正在读取并适配 (${i + 1}/${toWrite.length})：${parseChatTreeMeta(item.srcId).shortLabel}`);
        try {
            const rawMessages = await apiPost('/api/chats/get', {
                ch_name: sourceChar.name,
                file_name: item.srcId,
                avatar_url: sourceChar.avatar,
            });
            if (!Array.isArray(rawMessages) || rawMessages.length === 0) {
                throw new Error('源聊天内容为空或读取失败');
            }
            const adapted = adaptChatMessagesForTarget(rawMessages, {
                sourceChar,
                targetChar: fullTarget,
                sourceFileId: item.srcId,
                renameAssistant,
                clearTimedWorldInfo,
                greetingMode,
                greetingIndex,
                chatIdMap,
            });
            await apiPost('/api/chats/save', {
                ch_name: fullTarget.name,
                file_name: item.dstId,
                chat: adapted,
                avatar_url: fullTarget.avatar,
                force: true,
            });
            recordMigratedChat(extension_settings, {
                targetAvatar: fullTarget.avatar,
                srcAvatar: sourceChar.avatar,
                srcFileId: item.srcId,
                dstFileId: item.dstId,
            });
            writtenIds.push(item.dstId);
        } catch (err) {
            console.warn(`[ST-Capsule v2] Chat migrate failed (${item.srcId}):`, err);
            failedItems.push({ srcId: item.srcId, error: err?.message || String(err) });
        }
    }

    // Persist migration index
    if (writtenIds.length > 0) {
        await saveSettingsNow(scriptMod, ctx);
    }

    // Pass 4: Read-back verification on target
    let verifiedCount = 0;
    if (writtenIds.length > 0) {
        onProgress('正在对目标角色卡执行写入回读校验...');
        const targetChatsAfter = await fetchCharacterChatList(fullTarget.avatar);
        const afterSet = new Set(targetChatsAfter.map(c => c.file_id));
        verifiedCount = writtenIds.filter(id => afterSet.has(id)).length;
    }

    return {
        ok: failedItems.length === 0 && verifiedCount === writtenIds.length,
        writtenCount: writtenIds.length,
        verifiedCount,
        skippedCount,
        failedItems,
        targetAvatar: fullTarget.avatar,
        targetName: fullTarget.name,
    };
}

// ============================================================================
// 6. File Saving Bridge (Luker Android SAF Stream + Browser Download)
// ============================================================================
async function stageFileOnLocalServer(uint8Bytes, extSuffix) {
    try {
        const asciiTempName = `stcap_${Date.now()}${extSuffix}`;
        const b64 = uint8ToBase64(uint8Bytes);
        const resp = await apiPost('/api/files/upload', { name: asciiTempName, data: b64 });
        if (resp?.path) {
            const relPath = resp.path.startsWith('/') ? resp.path : `/${resp.path}`;
            const fullUrl = new URL(relPath, window.location.origin).href;
            return { ok: true, relPath, fullUrl, asciiTempName };
        }
    } catch (err) {
        console.warn('[ST-Capsule v2] /api/files/upload staging warning:', err);
    }
    return { ok: false, relPath: '', fullUrl: '', asciiTempName: '' };
}

function triggerHttpAnchorDownload(httpUrl, filename) {
    const a = document.createElement('a');
    a.href = httpUrl;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => a.remove(), 3000);
}

async function saveGeneratedPayload({ bytes, filename, mimeType, extSuffix }) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const blob = new Blob([u8], { type: mimeType });
    const staged = await stageFileOnLocalServer(u8, extSuffix);

    if (staged.ok && window.LukerAndroid && typeof window.LukerAndroid.saveFileFromUrl === 'function') {
        try {
            const ctx = getCtx();
            const reqHeaders = ctx.getRequestHeaders ? ctx.getRequestHeaders() : {};
            window.LukerAndroid.saveFileFromUrl(JSON.stringify({
                url: staged.fullUrl,
                fileName: filename,
                mimeType,
                method: 'GET',
                headers: reqHeaders,
            }));
            return { via: 'luker-stream-saf', staged };
        } catch (err) {
            console.warn('[ST-Capsule v2] saveFileFromUrl fallback:', err);
        }
    }

    if (staged.ok) {
        triggerHttpAnchorDownload(staged.fullUrl, filename);
        return { via: 'http-download', staged };
    }

    const url = URL.createObjectURL(blob);
    triggerHttpAnchorDownload(url, filename);
    setTimeout(() => URL.revokeObjectURL(url), 15000);
    return { via: 'blob-download', staged };
}

// ============================================================================
// 7. Workspace Modal UI (Export All-in-One Card / Import Card / Clean Orphans)
// ============================================================================
async function inspectCurrentCharacterForExport() {
    const ctx = getCtx();
    const { wiMod, extMod, pmMod } = await getHostMods();

    const chid = ctx.characterId;
    const characters = ctx.characters || [];
    if (chid === undefined || chid === null || !characters[chid]) return null;

    const { charObj, manifest: bundleManifest } = await resolveFullCharacter(chid);
    if (!charObj) return null;
    const avatar = charObj.avatar;
    const charKey = getCharKeyWithoutExt(avatar);

    const { worldInfo: world_info } = getLiveWorldInfo(wiMod, ctx);
    const selected_world_info = wiMod.selected_world_info || world_info.globalSelect || [];
    let allWorldNames = Array.isArray(wiMod.world_names) && wiMod.world_names.length ? [...wiMod.world_names] : [];
    if (!allWorldNames.length) {
        try {
            const s = await apiPost('/api/settings/get', {});
            allWorldNames = s.world_names || [];
        } catch {}
    }

    const primaryWb = charObj?.data?.extensions?.world || '';
    const charLoreEntry = Array.isArray(world_info.charLore)
        ? world_info.charLore.find(e => e.name === charKey || e.name === avatar)
        : null;
    const extraWbs = Array.isArray(charLoreEntry?.extraBooks) ? [...charLoreEntry.extraBooks] : [];
    const boundSet = new Set([primaryWb, ...extraWbs].filter(Boolean));

    const worldbookOptions = allWorldNames.map(name => ({
        name,
        isPrimary: name === primaryWb,
        isExtra: extraWbs.includes(name),
        isGlobal: selected_world_info.includes(name),
        defaultChecked: boundSet.has(name),
    })).sort((a, b) =>
        (Number(b.isPrimary) - Number(a.isPrimary)) ||
        (Number(b.defaultChecked) - Number(a.defaultChecked)) ||
        a.name.localeCompare(b.name, 'zh-CN')
    );

    let chatFiles = [];
    try {
        let chatArr = [];
        try {
            const rawChats = await apiPost('/api/characters/chats', { avatar_url: avatar }, { timeoutMs: 2500 });
            chatArr = Array.isArray(rawChats) ? rawChats : Object.values(rawChats || {});
        } catch {
            chatArr = [];
        }
        if (!chatArr.length) {
            const rawSimple = await apiPost('/api/characters/chats', { avatar_url: avatar, simple: true });
            chatArr = Array.isArray(rawSimple) ? rawSimple : Object.values(rawSimple || {});
        }
        chatFiles = chatArr.map(c => {
            const fileName = c.file_name || c.file_id || '';
            const fileId = String(fileName).replace(/\.jsonl$/i, '');
            return { fileName, fileId, messageCount: c.chat_items ?? c.mes_count ?? '?' };
        }).filter(c => c.fileId);
    } catch {}

    const getPresetManager = pmMod.getPresetManager || ctx.getPresetManager;
    const pm = typeof getPresetManager === 'function' ? getPresetManager('openai') : null;
    const activePresetName = pm?.getSelectedPresetName?.() || '';
    const presetNames = pm?.getAllPresets?.() || (activePresetName ? [activePresetName] : []);

    const extension_settings = extMod.extension_settings || ctx.extensionSettings || {};
    const scopedRegex = Array.isArray(charObj?.data?.extensions?.regex_scripts) ? charObj.data.extensions.regex_scripts : [];
    const activePresetData = pm?.getCompletionPresetByName?.(activePresetName) || pm?.getPresetSettings?.(activePresetName);
    const presetRegex = Array.isArray(activePresetData?.extensions?.regex_scripts) ? activePresetData.extensions.regex_scripts : [];

    return {
        chid,
        charObj,
        bundleManifest,
        avatar,
        charKey,
        rawName: charObj.name || charKey || 'Character',
        cleanBaseName: stripAnyBundleAffixes(charObj.name || charKey || 'Character'),
        primaryWb,
        extraWbs,
        worldbookOptions,
        boundCount: boundSet.size,
        chatFiles,
        pm,
        activePresetName,
        presetNames,
        scopedRegex,
        presetRegex,
        extension_settings,
    };
}

function createModalShell(initialTab = 'export') {
    document.querySelectorAll('.stcap-dialog, .stcap-overlay-fallback').forEach(el => {
        try { if (typeof el.close === 'function' && el.open) el.close(); } catch {}
        el.remove();
    });

    const supportsDialog = typeof HTMLDialogElement !== 'undefined' && typeof HTMLDialogElement.prototype.showModal === 'function';
    const rootEl = document.createElement(supportsDialog ? 'dialog' : 'div');
    rootEl.className = supportsDialog ? 'stcap-dialog' : 'stcap-overlay-fallback';
    const envBadge = isLukerAndroidApp()
        ? 'Luker Android 直连'
        : isTauriTavernHost()
            ? 'TauriTavern 兼容模式'
            : '单卡多世界书+预设+级联删除';
    rootEl.innerHTML = `
      <div class="stcap-modal">
        <div class="stcap-hazard-bar"></div>
        <div class="stcap-header">
          <div class="stcap-title-wrap">
            <span class="stcap-title">📦 全内置角色卡工作台 v${EXT_VERSION}</span>
            <span class="stcap-neon-tag">${envBadge}</span>
          </div>
          <button type="button" class="stcap-close" title="关闭">✕</button>
        </div>
        <div class="stcap-tabs">
          <button type="button" class="stcap-tab ${initialTab === 'export' ? 'active' : ''}" data-tab="export">📤 导出</button>
          <button type="button" class="stcap-tab ${initialTab === 'import' ? 'active' : ''}" data-tab="import">📥 导入</button>
          <button type="button" class="stcap-tab ${initialTab === 'migrate' ? 'active' : ''}" data-tab="migrate">🔄 聊天迁移</button>
          <button type="button" class="stcap-tab ${initialTab === 'clean' ? 'active' : ''}" data-tab="clean">🧹 清理</button>
        </div>
        <div class="stcap-body" id="stcap-body"></div>
        <div class="stcap-footer" id="stcap-footer"></div>
      </div>
    `;

    document.body.appendChild(rootEl);
    if (supportsDialog) {
        try { rootEl.showModal(); } catch { rootEl.setAttribute('open', ''); }
    }
    const closeModal = () => {
        try { if (supportsDialog && rootEl.open) rootEl.close(); } catch {}
        rootEl.remove();
    };
    rootEl.querySelector('.stcap-close')?.addEventListener('click', closeModal);
    rootEl.addEventListener('click', (e) => { if (e.target === rootEl) closeModal(); });
    return { rootEl, closeModal };
}

export async function openCapsuleModal(initialTab = 'export', modalOpts = {}) {
    ensureCriticalStyles();
    const { rootEl, closeModal } = createModalShell(initialTab);
    const bodyEl = rootEl.querySelector('#stcap-body');
    const footerEl = rootEl.querySelector('#stcap-footer');

    async function switchModalTab(tName, opts = {}) {
        rootEl.querySelectorAll('.stcap-tab').forEach(t => {
            t.classList.toggle('active', t.dataset.tab === tName);
        });
        if (tName === 'export') await renderExportTab();
        else if (tName === 'import') renderImportTab();
        else if (tName === 'migrate') await renderMigrateTab(opts);
        else await renderCleanTab();
    }

    rootEl.querySelectorAll('.stcap-tab').forEach(tab => {
        tab.addEventListener('click', async () => {
            await switchModalTab(tab.dataset.tab);
        });
    });

    async function renderExportTab() {
        bodyEl.innerHTML = `<div style="padding:20px;text-align:center;color:#94a3b8;">正在扫描当前角色绑定的多世界书与预设...</div>`;
        footerEl.innerHTML = '';

        const info = await inspectCurrentCharacterForExport();
        if (!info) {
            bodyEl.innerHTML = `
              <div class="stcap-section" style="text-align:center;padding:24px;">
                <div style="font-size:15px;font-weight:700;color:#fca5a5;">当前未打开任何角色卡</div>
                <div style="font-size:12px;color:#94a3b8;margin-top:6px;">请先点进一张角色卡，再点击「打包单卡导出」；或切换到上方标签执行导入/清理。</div>
              </div>
            `;
            return;
        }

        const defaultPfx = makeFreshPrefix('S');
        const initialCardFit = fitPrefixedNameToByteBudget(defaultPfx, info.cleanBaseName, LUKER_SAFE_CARD_NAME_BYTES, { compactEmoji: true });
        const avatarSrc = `/characters/${encodeURIComponent(info.avatar)}`;

        const bundleExtraExpected = Array.isArray(info.bundleManifest?.extra_worldbooks) ? info.bundleManifest.extra_worldbooks.length : 0;
        const hasRepairableBundle = Boolean(info.bundleManifest && info.bundleManifest.spec === BUNDLE_SPEC);
        const primarySummary = info.primaryWb ? `1 主书 + ${info.extraWbs.length} 附加` : `${info.boundCount} 本`;

        bodyEl.innerHTML = `
          <div class="stcap-char-banner">
            <img src="${avatarSrc}" onerror="this.style.display='none'" alt="avatar" />
            <div class="stcap-char-meta">
              <div class="stcap-char-name">${escapeHtml(info.rawName)}</div>
              <div class="stcap-char-sub">
                已绑定世界书 <b>${escapeHtml(primarySummary)}</b>（共 ${info.boundCount} 本） · 当前预设 <b>${escapeHtml(info.activePresetName || '无')}</b> · 局部正则 <b>${info.scopedRegex.length}</b> 条 · 预设正则 <b>${info.presetRegex.length}</b> 条
              </div>
              ${hasRepairableBundle ? `
                <div style="margin-top:6px;display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                  <button type="button" class="stcap-mini-btn" id="stcap-rebind-current" style="border-color:rgba(74,222,128,0.55);color:#86efac;background:rgba(34,197,94,0.14);">🔧 重检并补挂本卡内置世界书与预设（内置 1 主 + ${bundleExtraExpected} 附加）</button>
                </div>
              ` : ''}
            </div>
          </div>

          <div class="stcap-section" style="border-color:rgba(74,222,128,0.4);background:rgba(74,222,128,0.06);">
            <div class="stcap-section-head">
              <span class="stcap-section-title">🏷️ 统一最前端唯一前缀（自动预留 Luker 128B 分叉字节空间，删卡时一并全删）</span>
              <button type="button" class="stcap-mini-btn" id="stcap-regen-pfx">🎲 刷新唯一前缀</button>
            </div>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
              <input type="text" class="stcap-search" id="stcap-export-pfx" value="${escapeHtml(defaultPfx)}" style="max-width:240px;font-weight:700;color:#4ade80;" />
              <span style="font-size:12px;color:#cbd5e1;" id="stcap-pfx-preview">导出卡名预览：<b>${escapeHtml(initialCardFit.name)}</b> <span style="color:${initialCardFit.adjusted ? '#facc15' : '#86efac'};">(${initialCardFit.finalBytes}/${LUKER_SAFE_CARD_NAME_BYTES}B${initialCardFit.adjusted ? ' · 已自动精简以兼容分叉' : ' · 分叉安全'})</span></span>
            </div>
          </div>

          <div class="stcap-grid">
            <div class="stcap-section">
              <div class="stcap-section-title">🎛️ 内置绑定预设与正则</div>
              <label class="stcap-item">
                <input type="checkbox" id="stcap-inc-preset" checked />
                <span class="stcap-item-label">内置专属预设（切进该卡自动切此预设）</span>
              </label>
              <select id="stcap-preset-sel" class="stcap-search">
                ${info.presetNames.map(p => `<option value="${escapeHtml(p)}" ${p === info.activePresetName ? 'selected' : ''}>${escapeHtml(p)}</option>`).join('')}
              </select>
              <label class="stcap-item">
                <input type="checkbox" id="stcap-inc-sregex" checked />
                <span class="stcap-item-label">内置角色局部正则 (${info.scopedRegex.length} 条)</span>
              </label>
              <div style="font-size:11px;color:#94a3b8;line-height:1.45;">
                预设自带的 ${info.presetRegex.length} 条正则已包含在专属预设内部，导入后自动授权启用，删卡时连同预设与全部世界书一起删除。
              </div>
            </div>

            <div class="stcap-section">
              <div class="stcap-section-head">
                <span class="stcap-section-title">🌍 内置多本世界书 (已选 <span id="stcap-wb-cnt">${info.worldbookOptions.filter(w => w.defaultChecked).length}</span> 本)</span>
                <div class="stcap-mini-actions">
                  <button type="button" class="stcap-mini-btn" id="stcap-wb-bound">仅角色绑定</button>
                  <button type="button" class="stcap-mini-btn" id="stcap-wb-all">全选</button>
                </div>
              </div>
              <input type="text" class="stcap-search" id="stcap-wb-filter" placeholder="搜索世界书..." />
              <div class="stcap-list" id="stcap-wb-list">
                ${info.worldbookOptions.map(w => `
                  <label class="stcap-item" data-name="${escapeHtml(w.name.toLowerCase())}">
                    <input type="checkbox" class="stcap-wb-cb" value="${escapeHtml(w.name)}" ${w.defaultChecked ? 'checked' : ''} />
                    <span class="stcap-item-label" title="${escapeHtml(w.name)}">${escapeHtml(w.name)}</span>
                    ${w.isPrimary ? '<span class="stcap-item-sub">主书</span>' : w.isExtra ? '<span class="stcap-item-sub">附加</span>' : w.isGlobal ? '<span class="stcap-item-sub">全局</span>' : ''}
                  </label>
                `).join('')}
              </div>
            </div>

            <div class="stcap-section">
              <div class="stcap-section-head">
                <span class="stcap-section-title">💬 可选附带聊天记录 (默认不带，保持新卡干净)</span>
                <div class="stcap-mini-actions">
                  <button type="button" class="stcap-mini-btn" id="stcap-chat-none">清空</button>
                  <button type="button" class="stcap-mini-btn" id="stcap-chat-all">全选(${info.chatFiles.length})</button>
                </div>
              </div>
              <div class="stcap-list" id="stcap-chat-list">
                ${info.chatFiles.length === 0 ? '<div style="color:#64748b;font-size:12px;padding:6px;">暂无历史聊天分支</div>' : info.chatFiles.map(c => `
                  <label class="stcap-item">
                    <input type="checkbox" class="stcap-chat-cb" value="${escapeHtml(c.fileId)}" />
                    <span class="stcap-item-label">${escapeHtml(c.fileId)}</span>
                    <span class="stcap-item-sub">${escapeHtml(String(c.messageCount))} 条</span>
                  </label>
                `).join('')}
              </div>
            </div>
          </div>
          <div id="stcap-export-dl-box" style="display:none;"></div>
        `;

        footerEl.innerHTML = `
          <div class="stcap-status" id="stcap-status">提示：手机/微信传输强烈推荐导出 .charx（酒馆原生「导入角色卡」直接识别且微信不压缩）</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="stcap-secondary-btn" id="stcap-btn-png">🖼️ 导出全内置 .png 卡</button>
            <button type="button" class="stcap-primary-btn" id="stcap-btn-charx">📦 导出全内置 .charx 卡 (推荐)</button>
          </div>
        `;

        bodyEl.querySelector('#stcap-rebind-current')?.addEventListener('click', async (e) => {
            const btn = e.currentTarget;
            const statusEl = footerEl.querySelector('#stcap-status');
            btn.disabled = true;
            btn.textContent = '正在重检并补挂...';
            if (statusEl) statusEl.textContent = '正在重检并补挂当前角色卡内置世界书与专属预设...';
            try {
                const res = await ensureCardBundleInstalled(info.chid, { forceReinstall: true, switchPreset: true });
                if (res?.ok) {
                    if (statusEl) statusEl.textContent = `✅ 补挂完成：1 本主世界书 + ${res.boundExtraCount} 本附加世界书（可在角色「更多 → 链接的世界书」查看）`;
                    await renderExportTab();
                } else {
                    if (statusEl) statusEl.textContent = `⚠️ 补挂未完全完成（已挂附加 ${res?.boundExtraCount ?? 0}/${res?.expectedExtraCount ?? 0} 本）：${res?.error || res?.presetError || '请检查控制台日志'}`;
                    btn.disabled = false;
                    btn.textContent = '🔧 重检并补挂本卡内置世界书与预设';
                }
            } catch (err) {
                if (statusEl) statusEl.textContent = `❌ 补挂失败：${err?.message || err}`;
                btn.disabled = false;
                btn.textContent = '🔧 重检并补挂本卡内置世界书与预设';
            }
        });

        const pfxInput = bodyEl.querySelector('#stcap-export-pfx');
        const pfxPreview = bodyEl.querySelector('#stcap-pfx-preview');
        const refreshPfxPreview = () => {
            const p = normalizeFrontPrefix(pfxInput.value);
            const fit = fitPrefixedNameToByteBudget(p, info.cleanBaseName, LUKER_SAFE_CARD_NAME_BYTES, { compactEmoji: true });
            pfxPreview.innerHTML = `导出卡名预览：<b>${escapeHtml(fit.name)}</b> <span style="color:${fit.adjusted ? '#facc15' : '#86efac'};">(${fit.finalBytes}/${LUKER_SAFE_CARD_NAME_BYTES}B${fit.adjusted ? ' · 已自动精简以兼容分叉' : ' · 分叉安全'})</span>`;
        };
        pfxInput.addEventListener('input', refreshPfxPreview);
        bodyEl.querySelector('#stcap-regen-pfx')?.addEventListener('click', () => {
            pfxInput.value = makeFreshPrefix('S');
            refreshPfxPreview();
        });

        const updateWbCnt = () => {
            bodyEl.querySelector('#stcap-wb-cnt').textContent = String(bodyEl.querySelectorAll('.stcap-wb-cb:checked').length);
        };
        bodyEl.querySelector('#stcap-wb-list')?.addEventListener('change', updateWbCnt);
        bodyEl.querySelector('#stcap-wb-bound')?.addEventListener('click', () => {
            const bSet = new Set(info.worldbookOptions.filter(w => w.defaultChecked).map(w => w.name));
            bodyEl.querySelectorAll('.stcap-wb-cb').forEach(cb => { cb.checked = bSet.has(cb.value); });
            updateWbCnt();
        });
        bodyEl.querySelector('#stcap-wb-all')?.addEventListener('click', () => {
            bodyEl.querySelectorAll('.stcap-wb-cb').forEach(cb => { cb.checked = true; });
            updateWbCnt();
        });
        bodyEl.querySelector('#stcap-wb-filter')?.addEventListener('input', (e) => {
            const q = e.target.value.trim().toLowerCase();
            bodyEl.querySelectorAll('#stcap-wb-list .stcap-item').forEach(row => {
                row.style.display = (!q || (row.dataset.name || '').includes(q)) ? 'flex' : 'none';
            });
        });
        bodyEl.querySelector('#stcap-chat-none')?.addEventListener('click', () => {
            bodyEl.querySelectorAll('.stcap-chat-cb').forEach(cb => { cb.checked = false; });
        });
        bodyEl.querySelector('#stcap-chat-all')?.addEventListener('click', () => {
            bodyEl.querySelectorAll('.stcap-chat-cb').forEach(cb => { cb.checked = true; });
        });

        const runExport = async (format) => {
            const statusEl = footerEl.querySelector('#stcap-status');
            const btns = footerEl.querySelectorAll('button');
            btns.forEach(b => { b.disabled = true; });
            try {
                const prefix = normalizeFrontPrefix(pfxInput.value);
                const cardNameFit = fitPrefixedNameToByteBudget(prefix, info.cleanBaseName, LUKER_SAFE_CARD_NAME_BYTES, { compactEmoji: true });
                const finalCardName = cardNameFit.name;
                const selectedOrigWbs = [...bodyEl.querySelectorAll('.stcap-wb-cb:checked')].map(c => c.value);
                const hasExplicitPrimary = Boolean(info.primaryWb && selectedOrigWbs.includes(info.primaryWb));
                if (hasExplicitPrimary) {
                    selectedOrigWbs.sort((a, b) => Number(b === info.primaryWb) - Number(a === info.primaryWb));
                }

                statusEl.textContent = `正在读取 ${selectedOrigWbs.length} 本世界书...`;
                const bundledBooks = [];
                const usedBookNames = new Set();
                for (let i = 0; i < selectedOrigWbs.length; i++) {
                    const origWbName = selectedOrigWbs[i];
                    const prefixedWbName = allocateUniquePrefixedName(prefix, origWbName, LUKER_REPO_MAX_BYTES, usedBookNames).name;
                    const wbData = await apiPost('/api/worldinfo/get', { name: origWbName });
                    const rawObj = (wbData && typeof wbData === 'object' && !Array.isArray(wbData)) ? wbData : { entries: {} };
                    const wbCopy = JSON.parse(JSON.stringify(rawObj));
                    if (!wbCopy.entries || typeof wbCopy.entries !== 'object') wbCopy.entries = {};
                    wbCopy.name = prefixedWbName;
                    bundledBooks.push({
                        name: prefixedWbName,
                        is_primary: hasExplicitPrimary ? (origWbName === info.primaryWb) : (i === 0),
                        data: wbCopy,
                    });
                }

                let bundledPreset = null;
                if (bodyEl.querySelector('#stcap-inc-preset')?.checked) {
                    const origPresetName = bodyEl.querySelector('#stcap-preset-sel')?.value || info.activePresetName;
                    if (origPresetName && info.pm) {
                        const rawP = info.pm.getCompletionPresetByName?.(origPresetName) || info.pm.getPresetSettings?.(origPresetName);
                        if (rawP) {
                            const prefixedPresetName = fitPrefixedNameToByteBudget(prefix, origPresetName, LUKER_REPO_MAX_BYTES).name;
                            const pCopy = JSON.parse(JSON.stringify(rawP));
                            pCopy.name = prefixedPresetName;
                            if (Array.isArray(pCopy?.extensions?.regex_scripts)) {
                                pCopy.extensions.regex_scripts = pCopy.extensions.regex_scripts.map(rx => ({
                                    ...rx,
                                    scriptName: applyFrontPrefix(prefix, rx.scriptName || 'Regex'),
                                }));
                            }
                            bundledPreset = { api_id: 'openai', name: prefixedPresetName, data: pCopy };
                        }
                    }
                }

                const selectedChatIds = [...bodyEl.querySelectorAll('.stcap-chat-cb:checked')].map(c => c.value);
                const rawBundledChats = [];
                const usedChatIds = new Set();
                const chatIdMap = new Map();
                for (const cid of selectedChatIds) {
                    const msgs = await apiPost('/api/chats/get', { ch_name: info.charObj.name, file_name: cid, avatar_url: info.avatar });
                    if (Array.isArray(msgs)) {
                        const safeCid = shortenChatIdForLuker(cid, prefix, usedChatIds, LUKER_SAFE_CHAT_ID_BYTES);
                        chatIdMap.set(cid, safeCid);
                        rawBundledChats.push({ file_id: safeCid, messages: msgs });
                    }
                }
                const bundledChats = rawBundledChats.map(ch => ({
                    file_id: ch.file_id,
                    messages: remapChatReferences(ch.messages, chatIdMap),
                }));

                // Fetch clean avatar image
                const ctx = getCtx();
                const headers = ctx.getRequestHeaders ? ctx.getRequestHeaders() : {};
                let pureAvatarBytes = null;
                const expResp = await fetch('/api/characters/export', {
                    method: 'POST',
                    headers,
                    body: JSON.stringify({ format: 'png', avatar_url: info.avatar }),
                });
                if (expResp.ok) {
                    pureAvatarBytes = stripPngToPureImage(new Uint8Array(await expResp.arrayBuffer()));
                } else {
                    const imgResp = await fetch(`/characters/${encodeURIComponent(info.avatar)}`);
                    pureAvatarBytes = stripPngToPureImage(new Uint8Array(await imgResp.arrayBuffer()));
                }

                // Build V2 Card with embedded manifest + compressed bundle + TavernHelper fallback
                const cardCopy = JSON.parse(JSON.stringify(info.charObj));
                for (const runtimeKey of ['chat', 'create_date', 'avatar', 'json_data', 'date_added', 'chat_size', 'date_last_chat', 'data_size', 'shallow', 'character_book']) {
                    delete cardCopy[runtimeKey];
                }
                cardCopy.name = finalCardName;
                cardCopy.spec = 'chara_card_v2';
                cardCopy.spec_version = '2.0';
                cardCopy.data = cardCopy.data || {};
                cardCopy.data.name = finalCardName;
                // Remove stale embedded character_book so ST/TauriTavern will not import old unprefixed lorebook or overwrite extensions.world
                delete cardCopy.data.character_book;
                cardCopy.data.extensions = cardCopy.data.extensions || {};

                const primaryBookObj = bundledBooks.find(b => b.is_primary) || bundledBooks[0] || null;
                const primaryWbName = primaryBookObj ? primaryBookObj.name : '';
                const extraWbNames = bundledBooks.filter(b => b !== primaryBookObj).map(b => b.name);
                const allWbNames = primaryBookObj ? [primaryWbName, ...extraWbNames] : [];

                if (primaryWbName) {
                    cardCopy.data.extensions.world = primaryWbName;
                } else {
                    delete cardCopy.data.extensions.world;
                }
                if (bodyEl.querySelector('#stcap-inc-sregex')?.checked && info.scopedRegex.length) {
                    cardCopy.data.extensions.regex_scripts = info.scopedRegex.map(rx => ({
                        ...rx,
                        scriptName: applyFrontPrefix(prefix, rx.scriptName || 'Regex'),
                    }));
                }

                cardCopy.data.extensions.st_capsule_manifest = {
                    spec: BUNDLE_SPEC,
                    version: EXT_VERSION,
                    bundle_id: prefix.replace(/[【】\[\]\s]/g, ''),
                    prefix,
                    exported_at: new Date().toISOString(),
                    primary_worldbook: primaryWbName,
                    extra_worldbooks: extraWbNames,
                    all_worldbooks: allWbNames,
                    bound_preset: bundledPreset ? { api_id: 'openai', name: bundledPreset.name } : null,
                    has_chats: bundledChats.length > 0,
                    chat_count: bundledChats.length,
                    chat_ids: bundledChats.map(c => c.file_id),
                };

                statusEl.textContent = '正在 GZIP 压缩多世界书与专属预设进单张角色卡...';
                cardCopy.data.extensions.st_capsule_bundle = await gzipStringToBase64(JSON.stringify({
                    worldbooks: bundledBooks,
                    preset: bundledPreset,
                    chats: bundledChats,
                }));
                // Preserve all original TavernHelper scripts & variables while updating/appending the fallback installer
                cardCopy.data.extensions.tavern_helper = mergeTavernHelperBootstrapScript(
                    cardCopy.data.extensions.tavern_helper,
                    prefix,
                );

                const safeFileBase = sanitizeDownloadName(finalCardName);
                let outBytes;
                let outName;
                let mimeType;
                let extSuffix;

                if (format === 'charx') {
                    outBytes = buildCharXBytes(pureAvatarBytes, cardCopy);
                    outName = `${safeFileBase}.charx`;
                    mimeType = 'application/octet-stream';
                    extSuffix = '.charx';
                } else {
                    outBytes = buildCleanCardPngBytes(pureAvatarBytes, cardCopy);
                    outName = `${safeFileBase}.png`;
                    mimeType = 'image/png';
                    extSuffix = '.png';
                }

                const mb = (outBytes.byteLength / 1048576).toFixed(2);
                const saved = await saveGeneratedPayload({ bytes: outBytes, filename: outName, mimeType, extSuffix });
                statusEl.textContent = `✅ 已生成全内置单卡 ${outName} (${mb} MB)`;
                if (saved.staged?.ok) {
                    const dlBox = bodyEl.querySelector('#stcap-export-dl-box');
                    dlBox.style.display = 'block';
                    dlBox.innerHTML = `
                      <div class="stcap-section" style="border-color:rgba(74,222,128,0.45);background:rgba(74,222,128,0.1);">
                        <div style="font-size:12px;color:#86efac;font-weight:700;">📥 若未自动弹出保存框，点击下方直链保存 (${mb} MB)：</div>
                        <a href="${escapeHtml(saved.staged.fullUrl)}" download="${escapeHtml(outName)}" target="_blank" class="stcap-primary-btn" style="text-decoration:none;display:inline-block;width:fit-content;">点击下载 ${escapeHtml(outName)}</a>
                      </div>
                    `;
                }
            } catch (err) {
                console.error('[ST-Capsule v2] Export error:', err);
                statusEl.textContent = `❌ 导出失败：${err?.message || err}`;
            } finally {
                btns.forEach(b => { b.disabled = false; });
            }
        };

        footerEl.querySelector('#stcap-btn-charx')?.addEventListener('click', () => runExport('charx'));
        footerEl.querySelector('#stcap-btn-png')?.addEventListener('click', () => runExport('png'));
    }

    function renderImportTab() {
        const isTT = isTauriTavernHost();
        bodyEl.innerHTML = `
          <div class="stcap-dropzone" id="stcap-dropzone">
            <div style="font-size:15px;font-weight:700;color:#e9d5ff;">点击选择全内置角色卡 (.charx / .png) 或旧版胶囊 (.stcapsule.json)</div>
            <div style="font-size:12px;color:#94a3b8;margin-top:6px;">
              注：v${EXT_VERSION} 全内置 .charx / .png 角色卡在标准酒馆 / Luker 也可直接用自带的「导入角色卡」按钮导入；${isTT ? '当前已识别为 TauriTavern 环境，通过此处导入 .charx 时将自动无损转为 .png 导入并自动挂齐全部世界书与预设。' : '若宿主后端不支持 .charx（如 TauriTavern），通过此处导入会自动无损转为 .png 并挂齐全部世界书与预设。'}
            </div>
            <input type="file" id="stcap-file-in" accept=".charx,.png,.json,application/octet-stream,image/png,application/json" style="display:none;" />
          </div>
          <div id="stcap-imp-info"></div>
        `;
        footerEl.innerHTML = `
          <div class="stcap-status" id="stcap-imp-status">请选择要导入的文件</div>
          <button type="button" class="stcap-primary-btn" id="stcap-imp-go" disabled>⚡ 一键导入角色卡并自动挂齐世界书与预设</button>
        `;

        const dz = bodyEl.querySelector('#stcap-dropzone');
        const fi = bodyEl.querySelector('#stcap-file-in');
        const infoBox = bodyEl.querySelector('#stcap-imp-info');
        const stEl = footerEl.querySelector('#stcap-imp-status');
        const goBtn = footerEl.querySelector('#stcap-imp-go');
        let selectedFile = null;
        let selectedFileBytes = null;
        let selectedParsedCard = null;
        let selectedIsCharX = false;

        dz.addEventListener('click', () => fi.click());
        fi.addEventListener('change', async () => {
            if (!fi.files?.[0]) return;
            selectedFile = fi.files[0];
            selectedFileBytes = null;
            selectedParsedCard = null;
            selectedIsCharX = false;
            try {
                const u8 = new Uint8Array(await selectedFile.arrayBuffer());
                selectedFileBytes = u8;
                let cardObj = null;
                if (isZipBytes(u8) || selectedFile.name.toLowerCase().endsWith('.charx')) {
                    selectedIsCharX = true;
                    const extracted = await extractCardAndAvatarFromCharX(u8);
                    cardObj = extracted.cardObj;
                } else if (isPngBytes(u8)) {
                    const chunks = extractPngChunks(u8);
                    for (const ch of chunks) {
                        if (ch.name === 'tEXt') {
                            const dec = decodeTextChunk(ch.data);
                            if (dec && (dec.keyword === 'ccv3' || dec.keyword === 'chara')) {
                                cardObj = JSON.parse(base64ToUtf8(dec.text));
                                break;
                            }
                        }
                    }
                } else {
                    const parsed = JSON.parse(new TextDecoder('utf-8').decode(u8));
                    cardObj = parsed.spec === 'st_capsule_v1' ? parsed.character?.card : parsed;
                }
                selectedParsedCard = cardObj;
                const mf = cardObj?.data?.extensions?.st_capsule_manifest;
                const cName = cardObj?.data?.name || cardObj?.name || selectedFile.name;
                const extraCount = Array.isArray(mf?.extra_worldbooks) ? mf.extra_worldbooks.length : 0;
                const totalBooks = Array.isArray(mf?.all_worldbooks) ? mf.all_worldbooks.length : 0;
                const ttHint = (isTT && selectedIsCharX)
                    ? `<div style="margin-top:4px;color:#86efac;">🔄 检测到 TauriTavern：点击导入后将自动把 .charx 无损重封为 .png 上传，并自动挂齐全部世界书与预设。</div>`
                    : '';
                infoBox.innerHTML = `
                  <div class="stcap-section">
                    <div class="stcap-section-title">✅ 已识别卡片：${escapeHtml(cName)}</div>
                    <div style="font-size:12px;color:#cbd5e1;line-height:1.6;">
                      ${mf ? `内置唯一前缀：<b>${escapeHtml(mf.prefix)}</b> · 内置世界书：<b>${totalBooks} 本</b>（${mf.primary_worldbook ? `1 主 + ${extraCount} 附加` : `${extraCount} 附加`}） · 专属预设：<b>${escapeHtml(mf.bound_preset?.name || '无')}</b>` : '普通标准角色卡'}
                      ${ttHint}
                    </div>
                  </div>
                `;
                stEl.textContent = `准备就绪：${cName}`;
                goBtn.disabled = false;
            } catch (err) {
                stEl.textContent = `❌ 文件解析失败：${err?.message || err}`;
                goBtn.disabled = true;
            }
        });

        async function uploadCharacterFileToHost(fileToUpload, fileType) {
            const ctx = getCtx();
            const fd = new FormData();
            fd.append('avatar', fileToUpload, fileToUpload.name);
            fd.append('file_type', fileType);
            const headers = ctx.getRequestHeaders ? { ...ctx.getRequestHeaders() } : {};
            delete headers['Content-Type'];

            const resp = await fetch('/api/characters/import', { method: 'POST', headers, body: fd });
            const rawText = await resp.text().catch(() => '');
            let parsedJson = null;
            try { parsedJson = rawText ? JSON.parse(rawText) : null; } catch {}
            return {
                ok: resp.ok,
                status: resp.status,
                json: parsedJson,
                text: rawText,
                errorText: parsedJson?.error || rawText || `HTTP ${resp.status}`,
            };
        }

        goBtn.addEventListener('click', async () => {
            if (!selectedFile) return;
            goBtn.disabled = true;
            try {
                const ctx = getCtx();
                const isCharX = selectedIsCharX || selectedFile.name.toLowerCase().endsWith('.charx');
                let ext = isCharX ? 'charx'
                    : selectedFile.name.toLowerCase().endsWith('.png') ? 'png' : 'json';
                let uploadFile = selectedFile;
                let convertedToPng = false;

                if (isCharX && isTauriTavernHost()) {
                    stEl.textContent = '检测到 TauriTavern，正在将 .charx 无损转为 .png...';
                    const conv = await convertCharXFileToPngFile(selectedFile, selectedFileBytes);
                    uploadFile = conv.pngFile;
                    ext = 'png';
                    convertedToPng = true;
                }

                stEl.textContent = convertedToPng
                    ? '正在以无损 .png 格式向 TauriTavern 导入角色卡主体...'
                    : '正在向酒馆导入角色卡主体...';

                let uploadRes = await uploadCharacterFileToHost(uploadFile, ext);

                // Automatic lossless .charx -> .png retry if backend rejects charx (e.g. TauriTavern / older ST)
                const rejectedCharx = isCharX && !convertedToPng && (
                    !uploadRes.ok || uploadRes.json?.error || !uploadRes.json?.file_name
                ) && (
                    uploadRes.status === 400 ||
                    uploadRes.status === 415 ||
                    /unsupported|charx|bad request/i.test(String(uploadRes.errorText || ''))
                );

                if (rejectedCharx) {
                    stEl.textContent = '当前宿主不支持直导 .charx，正在自动无损转为 .png 重试导入...';
                    const conv = await convertCharXFileToPngFile(selectedFile, selectedFileBytes);
                    uploadFile = conv.pngFile;
                    ext = 'png';
                    convertedToPng = true;
                    uploadRes = await uploadCharacterFileToHost(uploadFile, 'png');
                }

                const rJson = uploadRes.json;
                if (!uploadRes.ok || !rJson || rJson.error || !rJson.file_name) {
                    throw new Error(uploadRes.errorText || '导入角色卡接口返回失败');
                }

                const rawFileName = String(rJson.file_name);
                const newAvatar = /\.(?:png|webp|jpe?g|gif)$/i.test(rawFileName)
                    ? rawFileName
                    : `${rawFileName}.png`;
                const targetStem = rawFileName.replace(/\.(?:png|webp|jpe?g|gif)$/i, '');
                if (typeof ctx.getCharacters === 'function') await ctx.getCharacters();
                const freshChars = getCtx().characters || [];
                const newChid = freshChars.findIndex(c => {
                    if (!c || !c.avatar) return false;
                    return c.avatar === newAvatar
                        || c.avatar === rawFileName
                        || String(c.avatar).replace(/\.(?:png|webp|jpe?g|gif)$/i, '') === targetStem;
                });
                const fallbackCardObj = rJson.character || selectedParsedCard;

                if (newChid >= 0) {
                    stEl.textContent = '正在自动解包并挂接全部世界书与专属预设...';
                    const installRes = await ensureCardBundleInstalled(newChid, {
                        forceReinstall: true,
                        switchPreset: true,
                        avatarHint: newAvatar,
                        fallbackCardObj,
                    });
                    if (installRes && !installRes.skipped) {
                        if (installRes.ok) {
                            const convNote = convertedToPng ? '（已自动无损转 PNG 兼容导入）' : '';
                            stEl.textContent = `✅ 导入并自动挂接完成：${rJson.file_name}（${installRes.primaryBound ? '1 主 + ' : ''}${installRes.boundExtraCount} 附加世界书）${convNote}`;
                        } else {
                            stEl.textContent = `⚠️ 角色卡已导入，但资产部分异常（附加世界书已挂 ${installRes.boundExtraCount ?? 0}/${installRes.expectedExtraCount ?? 0} 本）：${installRes.error || installRes.presetError || '可在导出页点击重检补挂'}`;
                        }
                    } else {
                        stEl.textContent = `✅ 导入完成：${rJson.file_name}`;
                    }

                    // Check for same-series older cards with existing chats and offer one-click migration
                    const importedChar = (getCtx().characters || [])[newChid];
                    if (importedChar) {
                        findSameSeriesOldCardsWithChats(importedChar).then(matches => {
                            if (!matches || matches.length === 0) return;
                            const topMatch = matches[0];
                            const totalReal = matches.reduce((sum, m) => sum + (m.realChats || m.totalChats), 0);
                            const oldHint = rootEl.querySelector('#stcap-imp-mig-hint');
                            if (oldHint) oldHint.remove();
                            const banner = document.createElement('div');
                            banner.id = 'stcap-imp-mig-hint';
                            banner.className = 'stcap-hint-banner';
                            banner.innerHTML = `
                              <div style="flex:1 1 180px;line-height:1.5;">
                                <b>🔄 发现同系列旧版聊天记录</b>：共 ${matches.length} 张旧卡（如 <b>${escapeHtml(topMatch.char.name)}</b> 有 ${topMatch.totalChats} 条聊天，合计约 ${totalReal} 条有效记录），可无损复制并适配到新版。
                              </div>
                              <button type="button" class="stcap-primary-btn" style="padding:7px 12px !important;font-size:12px !important;">前往一键迁移</button>
                            `;
                            banner.querySelector('button')?.addEventListener('click', () => {
                                switchModalTab('migrate', {
                                    sourceAvatar: topMatch.char.avatar,
                                    targetAvatar: importedChar.avatar,
                                });
                            });
                            infoBox.appendChild(banner);
                        }).catch(() => {});
                    }
                } else {
                    stEl.textContent = `✅ 角色卡已导入（${rJson.file_name}），点进角色后将自动完成世界书与预设部署`;
                }
            } catch (err) {
                stEl.textContent = `❌ 导入失败：${err?.message || err}`;
            } finally {
                goBtn.disabled = false;
            }
        });
    }

    async function renderCleanTab() {
        bodyEl.innerHTML = `<div style="padding:20px;text-align:center;color:#94a3b8;">正在扫描带前缀/后缀的世界书与预设批次...</div>`;
        footerEl.innerHTML = `<div class="stcap-status">可在此一键清理旧测试包残留的世界书与预设</div>`;

        const ctx = getCtx();
        const { pmMod } = await getHostMods();
        const getPresetManager = pmMod.getPresetManager || ctx.getPresetManager;
        const pm = typeof getPresetManager === 'function' ? getPresetManager('openai') : null;

        let worldNames = [];
        try {
            const s = await apiPost('/api/settings/get', {});
            worldNames = s.world_names || [];
        } catch {}
        const presetNames = pm?.getAllPresets?.() || [];
        const chars = ctx.characters || [];

        // Group by either front prefix 【...】 / [...] OR legacy trailing [AGY...]
        const groups = new Map();
        const addGroupItem = (tag, kind, itemName) => {
            if (!tag) return;
            if (!groups.has(tag)) groups.set(tag, { tag, books: [], presets: [], cards: [] });
            groups.get(tag)[kind].push(itemName);
        };

        for (const w of worldNames) {
            const tag = extractLeadingPrefix(w) || extractTrailingTag(w);
            if (tag) addGroupItem(tag, 'books', w);
        }
        for (const p of presetNames) {
            const tag = extractLeadingPrefix(p) || extractTrailingTag(p);
            if (tag) addGroupItem(tag, 'presets', p);
        }
        for (const c of chars) {
            const mfPfx = c?.data?.extensions?.st_capsule_manifest?.prefix;
            const cName = c?.name || '';
            const tag = mfPfx || extractLeadingPrefix(cName) || (cName.includes('[AGY1127]') ? '[AGY1127]' : '');
            if (tag) addGroupItem(tag, 'cards', cName);
        }

        if (groups.size === 0) {
            bodyEl.innerHTML = `<div class="stcap-section" style="text-align:center;padding:24px;color:#86efac;">当前酒馆非常干净，没有任何带批次前缀/后缀的世界书或预设。</div>`;
            return;
        }

        bodyEl.innerHTML = [...groups.values()].map(g => `
          <div class="stcap-section">
            <div class="stcap-section-head">
              <div>
                <span class="stcap-section-title">批次标识：${escapeHtml(g.tag)}</span>
                <span class="stcap-item-sub" style="margin-left:8px;">
                  ${g.cards.length ? `🟢 关联在用角色卡 (${g.cards.length})` : '🟠 无关联角色卡 (历史残留)'}
                </span>
              </div>
              <button type="button" class="stcap-danger-btn" data-clean-tag="${escapeHtml(g.tag)}">
                🗑️ 清理该批次 (${g.books.length} 本书 + ${g.presets.length} 预设)
              </button>
            </div>
            <div style="font-size:12px;color:#94a3b8;">
              世界书 ${g.books.length} 本 · 预设 ${g.presets.length} 套 ${g.cards.length ? `· 角色卡：${escapeHtml(g.cards.join('、'))}（注：若直接去角色列表删除该角色卡，也会自动连带删除这些世界书和预设）` : ''}
            </div>
          </div>
        `).join('');

        bodyEl.querySelectorAll('[data-clean-tag]').forEach(btn => {
            btn.addEventListener('click', async () => {
                const tag = btn.dataset.cleanTag;
                const grp = groups.get(tag);
                if (!grp) return;
                btn.disabled = true;
                btn.textContent = '正在清理...';
                try {
                    // Force clean regardless of remaining char if user clicked explicit clean button
                    const res = await deleteBundleAssetsByPrefixOrManifest({
                        prefix: '',
                        worldbookNames: grp.books,
                        presetName: grp.presets[0] || '',
                        deletedAvatar: '__manual_force__',
                    });
                    for (const extraP of grp.presets.slice(1)) {
                        await apiPost('/api/presets/delete', { name: extraP, apiId: 'openai' }).catch(() => {});
                    }
                    if (window.toastr) window.toastr.success(`已清理批次 ${tag}：${res.deletedBooks} 本世界书`);
                    await renderCleanTab();
                } catch (err) {
                    btn.textContent = '清理出错';
                    console.error(err);
                }
            });
        });
    }

    async function renderMigrateTab(opts = {}) {
        bodyEl.innerHTML = `<div style="padding:20px;text-align:center;color:#94a3b8;">正在读取角色列表与聊天目录...</div>`;
        footerEl.innerHTML = `<div class="stcap-status">仅复制并适配到目标卡，绝不修改或删除旧卡原记录</div>`;

        const ctx = getCtx();
        const { extMod } = await getHostMods();
        const extension_settings = extMod.extension_settings || ctx.extensionSettings || {};
        const allChars = (ctx.characters || []).filter(c => c && c.avatar);

        if (allChars.length < 2) {
            bodyEl.innerHTML = `
              <div class="stcap-section" style="text-align:center;padding:24px;">
                <div style="font-size:14px;font-weight:700;color:#fde047;">至少需要 2 张角色卡才能执行跨版本聊天迁移</div>
                <div style="font-size:12px;color:#94a3b8;margin-top:6px;">导入新版角色卡后，即可在此将旧版聊天记录一键复制并适配到新版。</div>
              </div>
            `;
            return;
        }

        const activeChar = (ctx.characterId !== undefined && ctx.characterId !== null)
            ? ctx.characters?.[ctx.characterId]
            : null;
        let selectedTargetAvatar = opts.targetAvatar && allChars.some(c => c.avatar === opts.targetAvatar)
            ? opts.targetAvatar
            : (activeChar?.avatar || allChars[0].avatar);

        const targetCharInit = allChars.find(c => c.avatar === selectedTargetAvatar) || allChars[0];
        const initSeriesKey = getCharacterSeriesKey(targetCharInit.name);
        const sameSeriesInit = allChars.filter(c => c.avatar !== selectedTargetAvatar && getCharacterSeriesKey(c.name) === initSeriesKey);
        const otherCharsInit = allChars.filter(c => c.avatar !== selectedTargetAvatar && getCharacterSeriesKey(c.name) !== initSeriesKey);

        let selectedSourceAvatar = opts.sourceAvatar && allChars.some(c => c.avatar === opts.sourceAvatar && c.avatar !== selectedTargetAvatar)
            ? opts.sourceAvatar
            : (sameSeriesInit[0]?.avatar || otherCharsInit[0]?.avatar || '');

        // Quick scan chat counts for same-series candidates so the user immediately sees which old version has chats
        const seriesCountMap = new Map();
        if (sameSeriesInit.length > 0 && sameSeriesInit.length <= 20) {
            await Promise.all(sameSeriesInit.map(async c => {
                const list = await fetchCharacterChatList(c.avatar);
                const real = list.filter(x => x.chat_items > 1).length;
                seriesCountMap.set(c.avatar, { total: list.length, real, latest: list[0]?.sort_time || 0 });
            }));
            if (!opts.sourceAvatar) {
                const sorted = [...sameSeriesInit].sort((a, b) => {
                    const sa = seriesCountMap.get(a.avatar) || { real: 0, total: 0, latest: 0 };
                    const sb = seriesCountMap.get(b.avatar) || { real: 0, total: 0, latest: 0 };
                    return (sb.real - sa.real) || (sb.latest - sa.latest) || (sb.total - sa.total);
                });
                if (sorted[0]?.avatar) selectedSourceAvatar = sorted[0].avatar;
            }
        }

        bodyEl.innerHTML = `
          <div class="stcap-mig-grid">
            <div class="stcap-mig-card-box">
              <div class="stcap-mig-card-head">
                <img class="stcap-mig-avatar" id="stcap-mig-src-img" alt="" />
                <div style="min-width:0;flex:1;">
                  <div style="font-size:11px;font-weight:700;color:#93c5fd;">源角色卡（从哪复制旧聊天）</div>
                  <div style="font-size:11px;color:#94a3b8;" id="stcap-mig-src-sub">仅读取，不会改动原记录</div>
                </div>
              </div>
              <select class="stcap-mig-select" id="stcap-mig-src-sel"></select>
            </div>
            <button type="button" class="stcap-mig-swap" id="stcap-mig-swap" title="互换源卡与目标卡">⇄</button>
            <div class="stcap-mig-card-box">
              <div class="stcap-mig-card-head">
                <img class="stcap-mig-avatar" id="stcap-mig-tgt-img" alt="" />
                <div style="min-width:0;flex:1;">
                  <div style="font-size:11px;font-weight:700;color:#86efac;">目标角色卡（适配写入到新版）</div>
                  <div style="font-size:11px;color:#94a3b8;" id="stcap-mig-tgt-sub">自动改名、重映射分支链与 128B 防超长</div>
                </div>
              </div>
              <select class="stcap-mig-select" id="stcap-mig-tgt-sel"></select>
            </div>
          </div>

          <div class="stcap-section">
            <div class="stcap-section-head">
              <div class="stcap-section-title" id="stcap-mig-list-title">💬 选择要复制适配的聊天记录</div>
              <div class="stcap-mini-actions">
                <button type="button" class="stcap-mini-btn" id="stcap-mig-sel-new">全选未迁移</button>
                <button type="button" class="stcap-mini-btn" id="stcap-mig-sel-all">全选</button>
                <button type="button" class="stcap-mini-btn" id="stcap-mig-sel-none">全不选</button>
              </div>
            </div>
            <input type="text" class="stcap-search" id="stcap-mig-search" placeholder="搜索聊天时间、分支名或正文预览..." />
            <div id="stcap-mig-branch-warn" style="display:none;"></div>
            <div class="stcap-mig-list" id="stcap-mig-list"></div>
          </div>

          <details class="stcap-details" id="stcap-mig-adv">
            <summary>⚙️ 高级适配选项（默认无需修改）</summary>
            <div class="stcap-details-body">
              <label style="display:flex;flex-direction:column;gap:4px;">
                <span>第 0 楼开场白处理：</span>
                <select class="stcap-mig-select" id="stcap-mig-greeting-mode">
                  <option value="keep" selected>保留旧聊天原第 0 楼开场白（推荐，最稳不割裂剧情）</option>
                  <option value="append_target_swipe">保留旧开场白，并把新版指定开场白追加为备用 Swipe</option>
                  <option value="replace_with_target">替换为新版指定开场白</option>
                </select>
              </label>
              <label id="stcap-mig-greeting-idx-wrap" style="display:none;flex-direction:column;gap:4px;">
                <span>选择新版开场白：</span>
                <select class="stcap-mig-select" id="stcap-mig-greeting-idx"></select>
              </label>
              <label style="display:flex;flex-direction:column;gap:4px;">
                <span>遇到已迁移过的聊天：</span>
                <select class="stcap-mig-select" id="stcap-mig-conflict">
                  <option value="skip" selected>跳过已迁移条目（防重复堆积，推荐）</option>
                  <option value="copy">另存为新副本（自动加 _m2 序号）</option>
                </select>
              </label>
              <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
                <input type="checkbox" id="stcap-mig-rename" checked style="width:16px;height:16px;accent-color:#a855f7;" />
                <span>自动将旧卡角色名与助手楼层名更新为目标新版卡名</span>
              </label>
              <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
                <input type="checkbox" id="stcap-mig-clear-twi" checked style="width:16px;height:16px;accent-color:#a855f7;" />
                <span>清理旧批次世界书的粘性/冷却残留状态（timedWorldInfo）</span>
              </label>
            </div>
          </details>

          <div id="stcap-mig-result"></div>
        `;

        footerEl.innerHTML = `
          <div class="stcap-status" id="stcap-mig-status">仅复制，不删旧卡记录</div>
          <button type="button" class="stcap-primary-btn" id="stcap-mig-go" disabled>🚀 一键复制并适配到新版</button>
        `;

        const srcSel = bodyEl.querySelector('#stcap-mig-src-sel');
        const tgtSel = bodyEl.querySelector('#stcap-mig-tgt-sel');
        const srcImg = bodyEl.querySelector('#stcap-mig-src-img');
        const tgtImg = bodyEl.querySelector('#stcap-mig-tgt-img');
        const srcSub = bodyEl.querySelector('#stcap-mig-src-sub');
        const tgtSub = bodyEl.querySelector('#stcap-mig-tgt-sub');
        const swapBtn = bodyEl.querySelector('#stcap-mig-swap');
        const listEl = bodyEl.querySelector('#stcap-mig-list');
        const listTitleEl = bodyEl.querySelector('#stcap-mig-list-title');
        const searchEl = bodyEl.querySelector('#stcap-mig-search');
        const branchWarnEl = bodyEl.querySelector('#stcap-mig-branch-warn');
        const greetModeSel = bodyEl.querySelector('#stcap-mig-greeting-mode');
        const greetIdxWrap = bodyEl.querySelector('#stcap-mig-greeting-idx-wrap');
        const greetIdxSel = bodyEl.querySelector('#stcap-mig-greeting-idx');
        const conflictSel = bodyEl.querySelector('#stcap-mig-conflict');
        const renameCb = bodyEl.querySelector('#stcap-mig-rename');
        const clearTwiCb = bodyEl.querySelector('#stcap-mig-clear-twi');
        const resultEl = bodyEl.querySelector('#stcap-mig-result');
        const stEl = footerEl.querySelector('#stcap-mig-status');
        const goBtn = footerEl.querySelector('#stcap-mig-go');

        let currentChats = []; // enriched source chat list
        let currentMigratedMap = new Map();
        let selectedIds = new Set();

        function populateCardSelects() {
            const curTgt = allChars.find(c => c.avatar === selectedTargetAvatar) || allChars[0];
            selectedTargetAvatar = curTgt.avatar;
            const tKey = getCharacterSeriesKey(curTgt.name);

            const sameSeries = allChars.filter(c => c.avatar !== selectedTargetAvatar && getCharacterSeriesKey(c.name) === tKey);
            const others = allChars.filter(c => c.avatar !== selectedTargetAvatar && getCharacterSeriesKey(c.name) !== tKey);

            // Sort same-series by known chat count desc then name desc
            sameSeries.sort((a, b) => {
                const sa = seriesCountMap.get(a.avatar);
                const sb = seriesCountMap.get(b.avatar);
                if (sa && sb) return (sb.real - sa.real) || (sb.total - sa.total);
                return b.name.localeCompare(a.name, 'zh-CN');
            });

            if (!selectedSourceAvatar || selectedSourceAvatar === selectedTargetAvatar || !allChars.some(c => c.avatar === selectedSourceAvatar)) {
                selectedSourceAvatar = sameSeries[0]?.avatar || others[0]?.avatar || '';
            }

            const renderOpt = (c) => {
                const stat = seriesCountMap.get(c.avatar);
                const suffix = stat ? ` (${stat.total} 条聊天)` : '';
                return `<option value="${escapeHtml(c.avatar)}">${escapeHtml(c.name)}${escapeHtml(suffix)}</option>`;
            };

            let srcHtml = '';
            if (sameSeries.length > 0) {
                srcHtml += `<optgroup label="📌 同系列版本（推荐）">${sameSeries.map(renderOpt).join('')}</optgroup>`;
            }
            if (others.length > 0) {
                srcHtml += `<optgroup label="📂 其他角色卡">${others.map(renderOpt).join('')}</optgroup>`;
            }
            srcSel.innerHTML = srcHtml;
            srcSel.value = selectedSourceAvatar;

            // Target selector: put active card & same-series at top
            const tgtSame = allChars.filter(c => getCharacterSeriesKey(c.name) === tKey);
            const tgtOthers = allChars.filter(c => getCharacterSeriesKey(c.name) !== tKey);
            let tgtHtml = '';
            if (tgtSame.length > 0) {
                tgtHtml += `<optgroup label="📌 当前/同系列版本">${tgtSame.map(c => `<option value="${escapeHtml(c.avatar)}">${escapeHtml(c.name)}</option>`).join('')}</optgroup>`;
            }
            if (tgtOthers.length > 0) {
                tgtHtml += `<optgroup label="📂 其他角色卡">${tgtOthers.map(c => `<option value="${escapeHtml(c.avatar)}">${escapeHtml(c.name)}</option>`).join('')}</optgroup>`;
            }
            tgtSel.innerHTML = tgtHtml;
            tgtSel.value = selectedTargetAvatar;

            srcImg.src = selectedSourceAvatar ? `/characters/${encodeURIComponent(selectedSourceAvatar)}` : '';
            tgtImg.src = selectedTargetAvatar ? `/characters/${encodeURIComponent(selectedTargetAvatar)}` : '';
        }

        function sortChatsWithBranchGrouping(chats) {
            const byId = new Map(chats.map(c => [c.file_id, c]));
            const childrenMap = new Map();
            const roots = [];
            for (const c of chats) {
                if (c.parentStem && byId.has(c.parentStem)) {
                    if (!childrenMap.has(c.parentStem)) childrenMap.set(c.parentStem, []);
                    childrenMap.get(c.parentStem).push(c);
                } else {
                    roots.push(c);
                }
            }
            roots.sort((a, b) => (b.sort_time || 0) - (a.sort_time || 0));
            const out = [];
            const visit = (node) => {
                out.push(node);
                const kids = childrenMap.get(node.file_id) || [];
                kids.sort((a, b) => a.file_id.localeCompare(b.file_id));
                for (const k of kids) visit(k);
            };
            for (const r of roots) visit(r);
            return out;
        }

        function findMissingLinkedIds() {
            const idSet = new Set(currentChats.map(c => c.file_id));
            const missing = new Set();
            for (const c of currentChats) {
                if (selectedIds.has(c.file_id) && c.parentStem && idSet.has(c.parentStem) && !selectedIds.has(c.parentStem)) {
                    missing.add(c.parentStem);
                }
                if (c.parentStem && selectedIds.has(c.parentStem) && !selectedIds.has(c.file_id)) {
                    missing.add(c.file_id);
                }
            }
            return [...missing];
        }

        function updateSelectionSummary() {
            const count = selectedIds.size;
            const missingLinked = findMissingLinkedIds();
            if (missingLinked.length > 0) {
                branchWarnEl.style.display = 'flex';
                branchWarnEl.className = 'stcap-warn-banner';
                branchWarnEl.innerHTML = `
                  <span>提示：有 ${missingLinked.length} 条关联的主线或子分支尚未勾选，一起迁移可保持分支树完整。</span>
                  <button type="button" class="stcap-mini-btn" id="stcap-mig-add-linked" style="border-color:rgba(250,204,21,0.6);color:#fef08a;">补选关联分支</button>
                `;
                branchWarnEl.querySelector('#stcap-mig-add-linked')?.addEventListener('click', () => {
                    for (const id of missingLinked) selectedIds.add(id);
                    renderChatRows();
                });
            } else {
                branchWarnEl.style.display = 'none';
            }

            goBtn.disabled = count === 0 || !selectedSourceAvatar || !selectedTargetAvatar || selectedSourceAvatar === selectedTargetAvatar;
            goBtn.textContent = count > 0
                ? `🚀 一键复制并适配到新版（已选 ${count} 条）`
                : '🚀 请先勾选要迁移的聊天记录';
        }

        function renderChatRows() {
            const kw = String(searchEl.value || '').trim().toLowerCase();
            const filtered = currentChats.filter(c => {
                if (!kw) return true;
                return c.file_id.toLowerCase().includes(kw)
                    || c.shortLabel.toLowerCase().includes(kw)
                    || c.preview.toLowerCase().includes(kw);
            });

            if (filtered.length === 0) {
                listEl.innerHTML = `<div style="padding:16px;text-align:center;color:#94a3b8;font-size:12px;">${currentChats.length === 0 ? '该源角色卡当前没有任何聊天记录。' : '没有匹配的聊天记录。'}</div>`;
                updateSelectionSummary();
                return;
            }

            listEl.innerHTML = filtered.map(c => {
                const isMig = currentMigratedMap.has(c.file_id);
                const checked = selectedIds.has(c.file_id);
                const kindClass = c.kind === 'branch' ? 'branch' : (c.kind === 'ckpt' ? 'ckpt' : 'main');
                const floorText = c.chat_items <= 1 ? '仅开场白' : `${c.chat_items} 楼`;
                const timeStr = formatChatTimeShort(c.last_mes || c.sort_time);
                const rowCls = [
                    'stcap-mig-row',
                    c.kind !== 'main' ? 'is-branch' : '',
                    isMig ? 'is-migrated' : '',
                ].filter(Boolean).join(' ');
                return `
                  <label class="${rowCls}" title="${escapeHtml(c.file_id)}">
                    <input type="checkbox" class="stcap-mig-cb" data-id="${escapeHtml(c.file_id)}" ${checked ? 'checked' : ''} />
                    <div class="stcap-mig-info">
                      <div class="stcap-mig-top">
                        <span class="stcap-mig-pill ${kindClass}">${escapeHtml(c.badgeLabel)}</span>
                        <span class="stcap-mig-title">${escapeHtml(c.shortLabel)}</span>
                        <span class="stcap-mig-pill ${c.chat_items <= 1 ? 'empty' : ''}">${escapeHtml(floorText)}</span>
                        ${timeStr ? `<span class="stcap-item-sub">${escapeHtml(timeStr)}</span>` : ''}
                        ${isMig ? `<span class="stcap-mig-pill done">已迁移</span>` : ''}
                      </div>
                      <div class="stcap-mig-preview">${escapeHtml(c.preview)}</div>
                    </div>
                  </label>
                `;
            }).join('');

            listEl.querySelectorAll('.stcap-mig-cb').forEach(cb => {
                cb.addEventListener('change', () => {
                    const id = cb.dataset.id;
                    if (cb.checked) selectedIds.add(id);
                    else selectedIds.delete(id);
                    updateSelectionSummary();
                });
            });
            updateSelectionSummary();
        }

        async function refreshTargetGreetings() {
            const tgtIdx = (getCtx().characters || []).findIndex(c => c?.avatar === selectedTargetAvatar);
            let tgtObj = allChars.find(c => c.avatar === selectedTargetAvatar);
            if (tgtIdx >= 0) {
                const resolved = await resolveFullCharacter(tgtIdx, { avatarHint: selectedTargetAvatar }).catch(() => null);
                if (resolved?.charObj) tgtObj = resolved.charObj;
            }
            const greetings = getTargetGreetingsList(tgtObj);
            greetIdxSel.innerHTML = greetings.map(g => `<option value="${g.index}">${escapeHtml(g.label)}</option>`).join('');
        }

        async function loadPairChats() {
            resultEl.innerHTML = '';
            listEl.innerHTML = `<div style="padding:16px;text-align:center;color:#94a3b8;font-size:12px;">正在加载聊天列表...</div>`;
            goBtn.disabled = true;

            const srcChar = allChars.find(c => c.avatar === selectedSourceAvatar);
            const tgtChar = allChars.find(c => c.avatar === selectedTargetAvatar);
            if (!srcChar || !tgtChar) return;

            const [srcChats, tgtChats] = await Promise.all([
                fetchCharacterChatList(srcChar.avatar),
                fetchCharacterChatList(tgtChar.avatar),
            ]);
            seriesCountMap.set(srcChar.avatar, {
                total: srcChats.length,
                real: srcChats.filter(x => x.chat_items > 1).length,
                latest: srcChats[0]?.sort_time || 0,
            });

            const tgtIdSet = new Set(tgtChats.map(c => c.file_id));
            currentMigratedMap = getMigratedMapForPair(extension_settings, srcChar.avatar, tgtChar.avatar, tgtIdSet);
            currentChats = sortChatsWithBranchGrouping(srcChats);

            // Default selection: all chats not yet migrated to target (prioritize >1 floor, fallback to all unmigrated)
            selectedIds = new Set();
            const unmigratedReal = currentChats.filter(c => !currentMigratedMap.has(c.file_id) && c.chat_items > 1);
            const defaultPool = unmigratedReal.length > 0
                ? unmigratedReal
                : currentChats.filter(c => !currentMigratedMap.has(c.file_id));
            for (const c of defaultPool) selectedIds.add(c.file_id);

            const migCount = currentChats.filter(c => currentMigratedMap.has(c.file_id)).length;
            srcSub.textContent = `共 ${currentChats.length} 条聊天（${currentChats.length - migCount} 条未迁移）`;
            tgtSub.textContent = `当前已有 ${tgtChats.length} 条聊天（绝不覆盖）`;
            listTitleEl.textContent = `💬 源卡聊天列表 (${currentChats.length} 条${migCount ? ` · ${migCount} 条已迁移` : ''})`;

            renderChatRows();
            refreshTargetGreetings();
        }

        populateCardSelects();
        await loadPairChats();

        srcSel.addEventListener('change', async () => {
            selectedSourceAvatar = srcSel.value;
            srcImg.src = selectedSourceAvatar ? `/characters/${encodeURIComponent(selectedSourceAvatar)}` : '';
            await loadPairChats();
        });
        tgtSel.addEventListener('change', async () => {
            selectedTargetAvatar = tgtSel.value;
            populateCardSelects();
            await loadPairChats();
        });
        swapBtn.addEventListener('click', async () => {
            const oldSrc = selectedSourceAvatar;
            selectedSourceAvatar = selectedTargetAvatar;
            selectedTargetAvatar = oldSrc;
            populateCardSelects();
            await loadPairChats();
        });
        searchEl.addEventListener('input', renderChatRows);

        bodyEl.querySelector('#stcap-mig-sel-new')?.addEventListener('click', () => {
            selectedIds = new Set(currentChats.filter(c => !currentMigratedMap.has(c.file_id)).map(c => c.file_id));
            renderChatRows();
        });
        bodyEl.querySelector('#stcap-mig-sel-all')?.addEventListener('click', () => {
            selectedIds = new Set(currentChats.map(c => c.file_id));
            renderChatRows();
        });
        bodyEl.querySelector('#stcap-mig-sel-none')?.addEventListener('click', () => {
            selectedIds = new Set();
            renderChatRows();
        });
        greetModeSel.addEventListener('change', () => {
            greetIdxWrap.style.display = greetModeSel.value === 'keep' ? 'none' : 'flex';
        });

        goBtn.addEventListener('click', async () => {
            const srcChar = allChars.find(c => c.avatar === selectedSourceAvatar);
            const tgtChar = allChars.find(c => c.avatar === selectedTargetAvatar);
            if (!srcChar || !tgtChar || selectedIds.size === 0) return;

            goBtn.disabled = true;
            resultEl.innerHTML = '';
            try {
                const res = await migrateChatsBetweenCharacters({
                    sourceChar: srcChar,
                    targetChar: tgtChar,
                    selectedChatIds: [...selectedIds],
                    options: {
                        renameAssistant: Boolean(renameCb.checked),
                        clearTimedWorldInfo: Boolean(clearTwiCb.checked),
                        greetingMode: greetModeSel.value,
                        greetingIndex: Number(greetIdxSel.value || 0),
                        conflictMode: conflictSel.value,
                    },
                    onProgress: (msg) => { stEl.textContent = msg; },
                });

                const summaryText = `已完成：成功复制并回读校验 ${res.verifiedCount}/${res.writtenCount} 条${res.skippedCount ? `，跳过已迁移 ${res.skippedCount} 条` : ''}${res.failedItems.length ? `，失败 ${res.failedItems.length} 条` : ''}`;
                stEl.textContent = res.ok ? `✅ ${summaryText}` : `⚠️ ${summaryText}`;
                if (window.toastr) {
                    if (res.ok) window.toastr.success(summaryText, '聊天记录迁移完成');
                    else window.toastr.warning(summaryText, '聊天记录迁移部分完成');
                }

                await loadPairChats();

                const tgtChid = (getCtx().characters || []).findIndex(c => c?.avatar === tgtChar.avatar);
                resultEl.innerHTML = `
                  <div class="stcap-hint-banner" style="background:rgba(22,163,74,0.14) !important;border-color:rgba(74,222,128,0.45) !important;color:#dcfce7 !important;">
                    <div style="flex:1 1 180px;line-height:1.5;">
                      <b>${res.ok ? '✅ 迁移适配完成' : '⚠️ 迁移部分完成'}</b>：${escapeHtml(summaryText)}。源旧卡记录保持原样未被删改。
                    </div>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;">
                      ${tgtChid >= 0 ? `<button type="button" class="stcap-primary-btn" id="stcap-mig-open-tgt" style="padding:6px 11px !important;font-size:12px !important;">切换到目标卡查看</button>` : ''}
                      <button type="button" class="stcap-mini-btn" id="stcap-mig-go-clean" style="padding:6px 10px !important;">🧹 前往批次清理</button>
                    </div>
                  </div>
                `;
                resultEl.querySelector('#stcap-mig-open-tgt')?.addEventListener('click', async () => {
                    const liveCtx = getCtx();
                    if (typeof liveCtx.selectCharacterById === 'function' && tgtChid >= 0) {
                        closeModal();
                        await liveCtx.selectCharacterById(tgtChid);
                    }
                });
                resultEl.querySelector('#stcap-mig-go-clean')?.addEventListener('click', () => {
                    switchModalTab('clean');
                });
            } catch (err) {
                stEl.textContent = `❌ 迁移失败：${err?.message || err}`;
            } finally {
                updateSelectionSummary();
            }
        });
    }

    if (initialTab === 'export') await renderExportTab();
    else if (initialTab === 'import') renderImportTab();
    else if (initialTab === 'migrate') await renderMigrateTab(modalOpts);
    else await renderCleanTab();
}

// ============================================================================
// 8. Mounting, Event Listeners & Background New-Card Scanner
// ============================================================================
function mountUiControls() {
    ensureCriticalStyles();

    const drawerTarget = document.getElementById('extensions_settings2') || document.getElementById('extensions_settings');
    if (drawerTarget && !document.getElementById('st_capsule_packer_container')) {
        const wrap = document.createElement('div');
        wrap.className = 'extension_container';
        wrap.id = 'st_capsule_packer_container';
        wrap.innerHTML = `
          <div class="inline-drawer">
            <div class="inline-drawer-toggle inline-drawer-header">
              <b>📦 全内置角色卡打包器 v${EXT_VERSION} (多世界书+预设+删卡全清)</b>
              <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
            </div>
            <div class="inline-drawer-content">
              <div class="stcap-drawer-box">
                <div style="color:#94a3b8;line-height:1.5;">
                  将多本绑定世界书、专属预设与正则直接内嵌进单张 <code>.charx</code> / <code>.png</code> 角色卡（统一前置唯一前缀，点卡自动装齐并切换预设，删卡自动连带全删；支持 TauriTavern 无损导入 .charx）。
                </div>
                <div class="stcap-btn-row">
                  <button type="button" class="stcap-trigger-btn" id="stcap-open-export">📤 打包单卡导出</button>
                  <button type="button" class="stcap-trigger-btn" id="stcap-open-import">📥 导入单卡</button>
                  <button type="button" class="stcap-trigger-btn" id="stcap-open-migrate">🔄 聊天迁移</button>
                  <button type="button" class="stcap-trigger-btn" id="stcap-open-clean">🧹 前缀残留清理</button>
                </div>
              </div>
            </div>
          </div>
        `;
        drawerTarget.appendChild(wrap);
    }

    const wandMenu = document.getElementById('extensionsMenu');
    if (wandMenu && !document.getElementById('stcap-wand-item')) {
        const wandItem = document.createElement('div');
        wandItem.id = 'stcap-wand-item';
        wandItem.className = 'list-group-item flex-container flexGap5 interactable';
        wandItem.tabIndex = 0;
        wandItem.innerHTML = `
          <div class="fa-solid fa-box-archive extensionsMenuExtensionButton"></div>
          <span>全内置角色卡打包 / 迁移 / 清理 (v${EXT_VERSION})</span>
        `;
        wandMenu.appendChild(wandItem);
    }
}

function bindGlobalClicksOnce() {
    if (window.__stcapV2ClickBound) return;
    window.__stcapV2ClickBound = true;
    document.addEventListener('click', (e) => {
        const t = e.target;
        if (!(t instanceof Element)) return;
        if (t.closest('#stcap-open-export') || t.closest('#stcap-wand-item')) {
            e.preventDefault(); e.stopPropagation();
            openCapsuleModal('export');
        } else if (t.closest('#stcap-open-import')) {
            e.preventDefault(); e.stopPropagation();
            openCapsuleModal('import');
        } else if (t.closest('#stcap-open-migrate')) {
            e.preventDefault(); e.stopPropagation();
            openCapsuleModal('migrate');
        } else if (t.closest('#stcap-open-clean')) {
            e.preventDefault(); e.stopPropagation();
            openCapsuleModal('clean');
        }
    }, true);
}

async function bootExtensionV2() {
    window.__ST_CAPSULE_PACKER_V2_ACTIVE__ = true;
    bindGlobalClicksOnce();
    mountUiControls();

    let attempts = 0;
    const timer = setInterval(() => {
        attempts++;
        mountUiControls();
        if (document.getElementById('st_capsule_packer_container') || attempts > 20) clearInterval(timer);
    }, 1000);

    try {
        const ctx = getCtx();
        const { scriptMod } = await getHostMods();
        const evSource = ctx.eventSource || scriptMod.eventSource;
        const evTypes = ctx.eventTypes || ctx.event_types || scriptMod.event_types || {};

        if (evSource && typeof evSource.on === 'function') {
            if (evTypes.APP_READY) evSource.on(evTypes.APP_READY, () => { mountUiControls(); handleChatChangedAutoHooks(); });
            if (evTypes.CHAT_CHANGED) evSource.on(evTypes.CHAT_CHANGED, handleChatChangedAutoHooks);
            if (evTypes.OAI_PRESET_CHANGED_AFTER) evSource.on(evTypes.OAI_PRESET_CHANGED_AFTER, handleUserManualPresetChanged);
            if (evTypes.PRESET_CHANGED) evSource.on(evTypes.PRESET_CHANGED, handleUserManualPresetChanged);
            if (evTypes.CHARACTER_DELETED) evSource.on(evTypes.CHARACTER_DELETED, handleCharacterDeletedEvent);
        }

        // Track newly added avatars (works even if a card was deleted & another imported, or if characters are shallow)
        let knownAvatars = new Set((getCtx().characters || []).map(c => c?.avatar).filter(Boolean));
        let scanBusy = false;
        setInterval(async () => {
            if (scanBusy) return;
            const liveCtx = getCtx();
            const curChars = liveCtx.characters || [];
            const curAvatars = new Set(curChars.map(c => c?.avatar).filter(Boolean));
            const addedIndices = [];
            for (let i = 0; i < curChars.length; i++) {
                const av = curChars[i]?.avatar;
                if (av && !knownAvatars.has(av)) {
                    addedIndices.push(i);
                }
            }
            knownAvatars = curAvatars;
            if (addedIndices.length === 0) return;

            scanBusy = true;
            try {
                for (const idx of addedIndices) {
                    const ch = (getCtx().characters || [])[idx];
                    if (!ch?.avatar || installedSessionSignatures.has(ch.avatar) || installingAvatars.has(ch.avatar)) continue;
                    // For shallow newly-imported cards, resolveFullCharacter will inspect full metadata via unshallow / API
                    const { manifest } = await resolveFullCharacter(idx, { avatarHint: ch.avatar });
                    if (manifest?.spec === BUNDLE_SPEC && !installedSessionSignatures.has(ch.avatar)) {
                        const inst = await ensureCardBundleInstalled(idx, { switchPreset: getCtx().characterId === idx, avatarHint: ch.avatar });
                        if (inst?.ok && window.toastr) {
                            findSameSeriesOldCardsWithChats(ch).then(matches => {
                                if (!matches || matches.length === 0) return;
                                const top = matches[0];
                                const totalChats = matches.reduce((s, m) => s + m.totalChats, 0);
                                window.toastr.info(
                                    `检测到同系列旧版（如 ${top.char.name}）共有 ${totalChats} 条聊天记录，点击此提示可一键复制适配到新版`,
                                    '🔄 可迁移旧版聊天',
                                    {
                                        timeOut: 10000,
                                        extendedTimeOut: 4000,
                                        onclick: () => openCapsuleModal('migrate', {
                                            sourceAvatar: top.char.avatar,
                                            targetAvatar: ch.avatar,
                                        }),
                                    },
                                );
                            }).catch(() => {});
                        }
                    }
                }
            } finally {
                scanBusy = false;
            }
        }, 2500);
    } catch (err) {
        console.warn('[ST-Capsule v2] Event hook setup warning:', err);
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootExtensionV2);
} else {
    bootExtensionV2();
}
