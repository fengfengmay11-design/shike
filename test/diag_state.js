// 诊断：状态是否真的进入推荐算法？
// 同一份菜单 × 5 种状态，打印每个候选组合的分数明细 + Top5 排序
const fs = require('fs'), vm = require('vm'), path = require('path');
const html = fs.readFileSync(path.join('/Users/tornadoli/WorkBuddy/2026-07-10-11-54-35/meiri-shike', 'index.html'), 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n');
const store = {};
function mkEl() { return { _cls: new Set(), style: {}, dataset: {}, children: [], innerHTML: '', textContent: '', classList: { add() {}, remove() {}, contains() { return false; }, toggle() {} }, appendChild(c) { this.children.push(c); return c; }, querySelector() { return null; }, addEventListener() {}, scrollIntoView() {} }; }
const els = {};
const ctx = {
  document: { getElementById: id => (els[id] = els[id] || mkEl()), createElement: mkEl, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, body: mkEl() },
  window: { addEventListener() {} },
  localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => (store[k] = String(v)), removeItem: k => delete store[k] },
  console, setTimeout: f => { f(); return 0; }, clearTimeout() {}, fetch: () => Promise.reject(new Error('x')),
  Math, Date, JSON, parseInt, parseFloat, isNaN, encodeURIComponent, decodeURIComponent,
  AbortSignal: { timeout: () => null }, navigator: { userAgent: 'node' }, alert() {}, location: { href: '', search: '' }
};
ctx.globalThis = ctx;
vm.createContext(ctx);
try { vm.runInContext(scripts, ctx); } catch (e) { console.log('❌ 脚本执行错误:', e.message); process.exit(1); }

// ── 固定一份"真实感"菜单（午/晚餐）──
const DISHES = [
  { name: '米饭', ms: 'combo_component', role: 'staple', pairing: 'combo_base' },
  { name: '馒头', ms: 'combo_component', role: 'staple', pairing: 'combo_base' },
  { name: '清蒸鱼', ms: 'side', role: 'protein', pairing: 'combo_base' },
  { name: '白切鸡', ms: 'side', role: 'protein', pairing: 'combo_base' },
  { name: '红烧肉', ms: 'side', role: 'protein', pairing: 'combo_base' },
  { name: '糖醋里脊', ms: 'side', role: 'protein', pairing: 'combo_base' },
  { name: '炸鸡腿', ms: 'side', role: 'protein', pairing: 'combo_base' },
  { name: '番茄炒蛋', ms: 'side', role: 'protein', pairing: 'combo_base' },
  { name: '麻婆豆腐', ms: 'side', role: 'protein', pairing: 'combo_base' },
  { name: '蒜蓉西兰花', ms: 'side', role: 'vegetable', pairing: 'combo_base' },
  { name: '清炒时蔬', ms: 'side', role: 'vegetable', pairing: 'combo_base' },
  { name: '地三鲜', ms: 'side', role: 'vegetable', pairing: 'combo_base' },
  { name: '干煸四季豆', ms: 'side', role: 'vegetable', pairing: 'combo_base' },
  { name: '葱油拌面', ms: 'carb_main', role: 'complete_meal', pairing: 'standalone' },
  { name: '玉米排骨汤', ms: 'side', role: 'soup', pairing: 'combo_base' }
];

const STATES = [
  { key: 'normal', label: '正常' },
  { key: 'oil_sugar', label: '控油减糖' },
  { key: 'sugar', label: '控糖控重' },
  { key: 'fitness_gain', label: '健身增肌' },
  { key: 'fitness_cut', label: '运动减脂' },
  { key: 'recover', label: '疾病修养' }
];

function comboName(c) { return c.map(d => d.name).join('+'); }

console.log('══════════════════════════════════════════════════════════');
console.log('诊断：同一菜单 × 6 状态 → 候选排序是否显著不同？');
console.log('══════════════════════════════════════════════════════════');

// 直接构造候选池（等价 buildCombosJS 午晚餐普通组合：米饭/馒头 × 蛋白 × 蔬菜）
const staples = DISHES.filter(d => d.ms === 'combo_component');
const proteins = DISHES.filter(d => d.ms === 'side' && d.role === 'protein');
const vegetables = DISHES.filter(d => d.ms === 'side' && d.role === 'vegetable');
const soups = DISHES.filter(d => d.role === 'soup');
const pool = [];
staples.forEach(st => proteins.forEach(pr => vegetables.forEach(vg => {
  const c = [st, pr, vg];
  if (ctx.validateComboJS(c, 'lunch')) pool.push(c);
})));
staples.forEach(st => proteins.forEach(pr => {
  vegetables.forEach(vg => {
    const c = [st, pr, vg, soups[0]];
    if (ctx.validateComboJS(c, 'lunch')) pool.push(c);
  });
}));
console.log('候选池大小:', pool.length);

let maxGap = 0, maxGapPair = '';
for (const s of STATES) {
  ctx.curStatus = s.key;
  const scored = pool.map(c => ({ c, sc: ctx.comboScoreJS(c, 'lunch', s.label, []) }));
  scored.sort((a, b) => b.sc - a.sc);
  const top5 = scored.slice(0, 5);
  console.log(`\n── 状态: ${s.label} (${s.key}) ──`);
  top5.forEach((t, i) => console.log(`   #${i + 1} [${t.sc}] ${comboName(t.c)}`));
}
console.log('\n（观察：若 6 个状态的 Top5 完全一样，说明状态未进入排序）');
