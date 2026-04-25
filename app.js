// ====== API設定 ======
// 実APIサーバーのベースURL (例: "https://your-app.fly.dev" や "https://xxxx.trycloudflare.com")
// 空文字 "" のままだとモックデータで動作する。
// 端末ごとに切り替えたい場合はブラウザのDevTools Consoleで:
//   localStorage.setItem('sedori_api_base', 'https://...');  // で上書き
//   localStorage.removeItem('sedori_api_base');               // で解除（モックに戻す）
const API_BASE_URL_DEFAULT = '';
const API_BASE_URL = (typeof localStorage !== 'undefined' && localStorage.getItem('sedori_api_base')) || API_BASE_URL_DEFAULT;

// ====== Hardcoded criteria (Claude/userが直接編集する) ======
// 基準を更新したい場合はこの配列を編集する。
// keywords: スペース区切りでAND検索
// excludeKeywords: 含まれていたら除外
// maxBuyPriceNew: 新品の仕入れ上限（円）, null なら新品は対象外
// maxBuyPriceUsed: 中古の仕入れ上限（円）, null なら中古は対象外
const CRITERIA = [
  {
    id: 'gshock-gmw-b5000d-1jf',
    name: 'G-SHOCK GMW-B5000D-1JF',
    keywords: 'GMW-B5000D-1JF',
    excludeKeywords: '',
    maxBuyPriceNew: 37000,
    maxBuyPriceUsed: 24000,
    notes: '新品¥37,000以下 / 中古¥24,000以下で仕入れ',
  },
];

// ====== State ======
const STORAGE_KEY = 'sedori_app_v2';

const state = {
  pickups: [],
  currentTab: 'search',
  hasResearched: false,
};

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const data = JSON.parse(raw);
    state.pickups = data.pickups || [];
    state.hasResearched = data.hasResearched || false;
  } catch (e) {
    console.warn('loadState failed', e);
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      pickups: state.pickups,
      hasResearched: state.hasResearched,
    }));
  } catch (e) {
    console.warn('saveState failed', e);
  }
}

// ====== Utilities ======
function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
function yen(n) {
  return '¥' + Number(n || 0).toLocaleString('ja-JP');
}
function formatRemaining(endIso) {
  const end = new Date(endIso).getTime();
  const now = Date.now();
  const diff = end - now;
  if (diff <= 0) return '終了';
  const h = Math.floor(diff / 3600000);
  const m = Math.floor((diff % 3600000) / 60000);
  if (h >= 24) return `残り${Math.floor(h / 24)}日`;
  if (h > 0) return `残り${h}時間`;
  return `残り${m}分`;
}
function placeholderImage(seed) {
  const hue = (seed.split('').reduce((a, c) => a + c.charCodeAt(0), 0) * 37) % 360;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200">
    <rect width="200" height="200" fill="hsl(${hue},45%,78%)"/>
    <text x="100" y="115" text-anchor="middle" font-size="64" fill="hsl(${hue},35%,55%)" font-family="sans-serif">📦</text>
  </svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}
function conditionLabel(c) {
  return c === 'new' ? '新品' : c === 'used' ? '中古' : '不明';
}
function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ====== Mock Yahoo Auctions data ======
// 実APIが来たら researchYahooAuctions の中身だけ差し替える
const MOCK_AUCTION_POOL = [
  // G-SHOCK GMW-B5000D-1JF — 4件マッチする想定
  { title: 'CASIO G-SHOCK GMW-B5000D-1JF 新品未使用 タグ付き 国内正規', price: 34800, bidCount: 18, condition: 'new', tags: ['G-SHOCK','GMW-B5000D-1JF','CASIO','新品','フルメタル'] },
  { title: 'G-SHOCK GMW-B5000D-1JF 新品 即決可 シルバー', price: 38500, bidCount: 7, condition: 'new', tags: ['G-SHOCK','GMW-B5000D-1JF','CASIO','新品'] },
  { title: 'G-SHOCK GMW-B5000D-1JF 中古美品 ベルト交換済み', price: 22500, bidCount: 24, condition: 'used', tags: ['G-SHOCK','GMW-B5000D-1JF','CASIO','中古'] },
  { title: 'CASIO G-SHOCK GMW-B5000D-1JF フルメタル 中古 動作良好', price: 26800, bidCount: 11, condition: 'used', tags: ['G-SHOCK','GMW-B5000D-1JF','CASIO','中古'] },
  { title: 'G-SHOCK GMW-B5000D-1JF 美品 箱・保証書あり', price: 23800, bidCount: 33, condition: 'used', tags: ['G-SHOCK','GMW-B5000D-1JF','CASIO','中古'] },
  { title: 'G-SHOCK GMW-B5000D-1JF ジャンク 動作未確認 部品取り', price: 12000, bidCount: 5, condition: 'used', tags: ['G-SHOCK','GMW-B5000D-1JF','CASIO','ジャンク','中古'] },
  { title: 'CASIO G-SHOCK GMW-B5000D-1JF 新品 美品 即発送', price: 36500, bidCount: 41, condition: 'new', tags: ['G-SHOCK','GMW-B5000D-1JF','CASIO','新品'] },
  // 別モデル（マッチしない例）
  { title: 'G-SHOCK GMW-B5000GD-9JF ゴールド 新品', price: 58000, bidCount: 12, condition: 'new', tags: ['G-SHOCK','GMW-B5000GD-9JF','CASIO','新品'] },
  { title: 'G-SHOCK DW-5600E 中古', price: 4500, bidCount: 8, condition: 'used', tags: ['G-SHOCK','DW-5600E','CASIO','中古'] },
];

/**
 * 実API（FastAPI バックエンド）を呼ぶ
 */
async function researchViaApi(criteriaList) {
  // 現状バックエンドは固定基準（GMW-B5000D-1JF）の /search/gmw のみ対応。
  // 複数基準対応は後でバックエンド側を拡張する想定。
  const c = criteriaList[0];
  const res = await fetch(`${API_BASE_URL}/search/gmw`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`API ${res.status}: ${txt.slice(0, 200)}`);
  }
  const data = await res.json();
  const items = (data.items || []).map(item => {
    const cond = item.condition === '新品' ? 'new'
              : item.condition === '中古' ? 'used'
              : 'used'; // 不明 は中古扱いで上限チェック
    const threshold = cond === 'new' ? c.maxBuyPriceNew : c.maxBuyPriceUsed;
    const price = Number(item.price || 0);
    return {
      id: uid(),
      title: item.title || '(タイトル不明)',
      currentPrice: price,
      bidCount: 0,
      condition: cond,
      endTime: item.end_time || null,
      url: item.url || `https://auctions.yahoo.co.jp/search/search?p=${encodeURIComponent(c.keywords)}`,
      imageUrl: placeholderImage(item.title || 'unknown'),
      matchedCriterionId: c.id,
      matchedCriterionName: c.name,
      threshold: threshold,
      margin: threshold != null ? threshold - price : 0,
    };
  });
  // 余裕額の大きい順
  items.sort((a, b) => b.margin - a.margin);
  return items;
}

/**
 * ヤフオクから候補を取得（モック）
 * 実API差し替え時はこの関数の中身を fetch + 整形に置き換える。
 */
async function researchYahooAuctions(criteriaList) {
  // API_BASE_URL が設定されていれば実APIを呼ぶ
  if (API_BASE_URL) {
    return await researchViaApi(criteriaList);
  }

  await new Promise(r => setTimeout(r, 700));

  const results = [];
  const now = Date.now();
  for (const c of criteriaList) {
    const keywords = (c.keywords || '').toLowerCase().split(/\s+/).filter(Boolean);
    const excludes = (c.excludeKeywords || '').toLowerCase().split(/\s+/).filter(Boolean);
    if (keywords.length === 0) continue;

    for (const item of MOCK_AUCTION_POOL) {
      const haystack = (item.title + ' ' + (item.tags || []).join(' ')).toLowerCase();
      if (!keywords.every(k => haystack.includes(k))) continue;
      if (excludes.some(k => haystack.includes(k))) continue;

      // 条件別の仕入れ上限を取得
      const threshold = item.condition === 'new' ? c.maxBuyPriceNew : c.maxBuyPriceUsed;
      if (threshold == null) continue; // この条件は対象外
      if (item.price > threshold) continue; // 上限オーバー

      results.push({
        id: uid(),
        title: item.title,
        currentPrice: item.price,
        bidCount: item.bidCount,
        condition: item.condition,
        endTime: new Date(now + (1 + Math.random() * 3) * 24 * 3600 * 1000).toISOString(),
        url: `https://auctions.yahoo.co.jp/search/search?p=${encodeURIComponent(c.keywords)}`,
        imageUrl: placeholderImage(item.title),
        matchedCriterionId: c.id,
        matchedCriterionName: c.name,
        threshold,
        margin: threshold - item.price, // 上限までの余裕
      });
    }
  }
  // 余裕額の大きい順
  results.sort((a, b) => b.margin - a.margin);
  // 同タイトル重複削除
  const seen = new Set();
  return results.filter(r => {
    if (seen.has(r.title)) return false;
    seen.add(r.title);
    return true;
  });
}

// ====== Rendering ======
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

function render() {
  $('#headerTitle').textContent = state.currentTab === 'search' ? '仕入れる' : '基準';

  $('#tab-search').hidden = state.currentTab !== 'search';
  $('#tab-criteria').hidden = state.currentTab !== 'criteria';

  $$('.tabbar__item').forEach(btn => {
    btn.classList.toggle('is-active', btn.dataset.tab === state.currentTab);
  });

  $('#activeCriteriaCount').textContent = CRITERIA.length;
  $('#researchBtn').disabled = CRITERIA.length === 0;

  renderResults();
  renderCriteria();
}

function renderResults() {
  const grid = $('#resultsGrid');
  const empty = $('#searchEmpty');
  const header = $('#resultsHeader');

  if (!state.hasResearched && state.pickups.length === 0) {
    grid.innerHTML = '';
    header.hidden = true;
    empty.hidden = false;
    empty.querySelector('p').textContent = 'リサーチボタンを押して開始';
    empty.querySelector('.empty__sub').textContent = `登録済み基準: ${CRITERIA.length}件`;
    return;
  }

  if (state.pickups.length === 0) {
    grid.innerHTML = '';
    header.hidden = false;
    $('#resultsCount').textContent = '0件';
    empty.hidden = false;
    empty.querySelector('p').textContent = '条件にマッチする商品が見つかりませんでした';
    empty.querySelector('.empty__sub').textContent = '基準のキーワードや上限価格を見直してください';
    return;
  }

  empty.hidden = true;
  header.hidden = false;
  $('#resultsCount').textContent = `${state.pickups.length}件`;

  grid.innerHTML = state.pickups.map(p => `
    <button class="item-card" data-pickup-id="${p.id}">
      <div class="item-card__media">
        <img src="${p.imageUrl}" alt="" loading="lazy" />
        <span class="item-card__badge">${escapeHtml(conditionLabel(p.condition))}</span>
        <span class="item-card__profit item-card__profit--positive">余裕${yen(p.margin)}</span>
      </div>
      <div class="item-card__body">
        <p class="item-card__title">${escapeHtml(p.title)}</p>
        <span class="item-card__price">${yen(p.currentPrice)}</span>
        <div class="item-card__meta">
          <span>入札 ${p.bidCount}</span>
          <span>${formatRemaining(p.endTime)}</span>
        </div>
      </div>
    </button>
  `).join('');
}

function renderCriteria() {
  const list = $('#criteriaList');
  const empty = $('#criteriaEmpty');

  if (CRITERIA.length === 0) {
    list.innerHTML = '';
    empty.hidden = false;
    return;
  }
  empty.hidden = true;

  list.innerHTML = CRITERIA.map(c => {
    const newRow = c.maxBuyPriceNew != null
      ? `<div><span class="criterion-card__stat-label">新品 上限</span><br><span class="criterion-card__stat-value">${yen(c.maxBuyPriceNew)}</span></div>`
      : `<div><span class="criterion-card__stat-label">新品</span><br><span class="criterion-card__stat-value" style="color:#bbb">対象外</span></div>`;
    const usedRow = c.maxBuyPriceUsed != null
      ? `<div><span class="criterion-card__stat-label">中古 上限</span><br><span class="criterion-card__stat-value">${yen(c.maxBuyPriceUsed)}</span></div>`
      : `<div><span class="criterion-card__stat-label">中古</span><br><span class="criterion-card__stat-value" style="color:#bbb">対象外</span></div>`;
    const exclude = c.excludeKeywords
      ? `<p class="criterion-card__keywords" style="color:#999">🚫 除外: ${escapeHtml(c.excludeKeywords)}</p>`
      : '';
    const note = c.notes
      ? `<p class="criterion-card__keywords" style="color:#999;font-size:11px">📝 ${escapeHtml(c.notes)}</p>`
      : '';
    return `
      <div class="criterion-card">
        <div class="criterion-card__head">
          <h3 class="criterion-card__name">${escapeHtml(c.name)}</h3>
        </div>
        <p class="criterion-card__keywords">🔍 ${escapeHtml(c.keywords)}</p>
        ${exclude}
        <div class="criterion-card__stats">
          ${newRow}
          ${usedRow}
        </div>
        ${note}
      </div>
    `;
  }).join('');
}

// ====== Item Detail Modal ======
function openItemModal(pickupId) {
  const p = state.pickups.find(x => x.id === pickupId);
  if (!p) return;
  $('#itemModalBody').innerHTML = `
    <div class="item-detail__media"><img src="${p.imageUrl}" alt="" /></div>
    ${p.matchedCriterionName ? `<div class="item-detail__matched">マッチ基準: ${escapeHtml(p.matchedCriterionName)}</div>` : ''}
    <h2 class="item-detail__title">${escapeHtml(p.title)}</h2>
    <div class="item-detail__price-row">
      <div>
        <div class="item-detail__price-label">現在価格 (${conditionLabel(p.condition)})</div>
        <div class="item-detail__price">${yen(p.currentPrice)}</div>
      </div>
      <div style="text-align:right">
        <div class="item-detail__price-label">入札 / 残り</div>
        <div style="font-weight:600">${p.bidCount}件 / ${formatRemaining(p.endTime)}</div>
      </div>
    </div>
    <div class="item-detail__profit-box">
      <div class="item-detail__profit-row"><span>仕入れ上限 (${conditionLabel(p.condition)})</span><span>${yen(p.threshold)}</span></div>
      <div class="item-detail__profit-row"><span>現在価格</span><span>−${yen(p.currentPrice)}</span></div>
      <div class="item-detail__profit-row item-detail__profit-row--total is-positive">
        <span>上限まで余裕</span>
        <span>+${yen(p.margin)}</span>
      </div>
    </div>
    <a class="item-detail__cta" href="${p.url}" target="_blank" rel="noopener">ヤフオクで詳細を見る</a>
  `;
  $('#itemModal').hidden = false;
}

function closeAllModals() {
  $('#itemModal').hidden = true;
}

// ====== Research action ======
async function doResearch() {
  if (CRITERIA.length === 0) return;
  const btn = $('#researchBtn');
  btn.classList.add('btn-primary--loading');
  btn.disabled = true;
  try {
    const results = await researchYahooAuctions(CRITERIA);
    state.pickups = results;
    state.hasResearched = true;
    saveState();
    render();
    const mode = API_BASE_URL ? 'API' : 'モック';
    toast(`[${mode}] ${results.length}件の候補が見つかりました`);
  } catch (e) {
    console.error(e);
    toast(`リサーチに失敗: ${e.message || e}`);
  } finally {
    btn.classList.remove('btn-primary--loading');
    btn.disabled = false;
  }
}

// ====== Toast ======
let toastTimer;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2200);
}

// ====== Event wiring ======
function init() {
  loadState();

  $$('.tabbar__item').forEach(btn => {
    btn.addEventListener('click', () => {
      state.currentTab = btn.dataset.tab;
      render();
    });
  });

  $('#researchBtn').addEventListener('click', doResearch);

  $('#resultsGrid').addEventListener('click', (e) => {
    const card = e.target.closest('[data-pickup-id]');
    if (card) openItemModal(card.dataset.pickupId);
  });

  document.addEventListener('click', (e) => {
    if (e.target.matches('[data-close]')) closeAllModals();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeAllModals();
  });

  render();
}

init();
