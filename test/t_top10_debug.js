// P0-4 开发验收：同一用户/食堂/菜单 × 3+ 状态 → Top10 对比
// 记录：原始菜品数 → 餐次过滤 → 忌口过滤 → 合法餐型 → 每套 state_fit_score → final_score
const fs = require('fs'), vm = require('vm'), path = require('path');
const html = fs.readFileSync(path.join('/Users/tornadoli/WorkBuddy/2026-07-10-11-54-35/meiri-shike', 'index.html'), 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n');
const store = {};
function mkEl() { return { _cls: new Set(), style: {}, dataset: {}, children: [], innerHTML: '', textContent: '', classList: { add() {}, remove() {}, contains() { return false; }, toggle() {} }, appendChild(c) { this.children.push(c); return c; }, querySelector() { return null; }, querySelectorAll: () => [], addEventListener() {}, scrollIntoView() {} }; }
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
try { vm.runInContext(scripts, ctx); } catch (e) { console.log('❌ 脚本错误:', e.message); process.exit(1); }

// 同一份菜单（模拟同一食堂同一天）
const MENU = {
  breakfast: ['小米粥', '玉米', '肉包子', '鸡蛋', '豆浆', '煎饼果子', '葱油拌面', '油条', '全麦面包', '白粥', '茶叶蛋'],
  lunch: ['米饭', '馒头', '清蒸鱼', '白切鸡', '红烧肉', '糖醋里脊', '炸鸡腿', '番茄炒蛋', '麻婆豆腐', '蒜蓉西兰花', '清炒时蔬', '地三鲜', '干煸豆角', '玉米排骨汤', '牛肉面', '麻辣香锅', '盖浇饭'],
  dinner: ['米饭', '清蒸鱼', '宫保鸡丁', '红烧排骨', '香煎豆腐', '上汤娃娃菜', '清炒油麦菜', '干锅花菜', '冬瓜汤', '包子', '小笼包', '米线', '冒菜']
};
ctx.getMealMenuJS = function (campus, canteen, mt) { return MENU[mt].map(n => ctx.normalizeDishJS(n)); };

const STATES = [
  { key: 'normal', label: '正常' },
  { key: 'oil_sugar', label: '控油减糖' },
  { key: 'fitness_gain', label: '健身增肌' }
];

console.log('══════════════ P0-4 开发验收：Top10 对比（同一食堂同一天） ══════════════');
for (const st of STATES) {
  ctx.curStatus = st.key;
  ctx.ensureRecoSession(st.key);
  for (const mt of ['breakfast', 'lunch', 'dinner']) {
    const dishes = ctx.getMealMenuJS(null, null, mt);
    const avoids = [];
    const afterAvoid = avoids.length ? dishes.filter(d => !avoids.some(a => d.name.indexOf(a) >= 0)) : dishes;
    const combos = ctx.buildCombosJS(afterAvoid, mt, st.key);
    const valid = combos.filter(c => ctx.validateComboJS(c, mt));
    const scored = valid.map(c => ({ c, final: ctx.comboScoreJS(c, mt, st.label, []), fit: c.__stateFit || ctx.stateFitScoreJS(c, st.key) }));
    scored.sort((a, b) => b.final - a.final);
    console.log(`\n── ${st.label} / ${mt} ──`);
    console.log(`  原始菜品=${afterAvoid.length} → 合法餐型候选=${valid.length}`);
    scored.slice(0, 10).forEach((x, i) => {
      const t = ctx.comboTypeSigJS(x.c);
      console.log(`  #${i + 1} [final=${x.final}] [state_fit=${x.fit.score}] [${t}] ${x.c.map(d => d.name).join('+')}`);
    });
  }
}
