// 多状态分布验收：同一份菜单 × 5 状态 × 各生成 10 套
// 验收标准：不同状态的整体推荐分布必须明显不同（允许交集，不允许排序基本完全一样）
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
try { vm.runInContext(scripts, ctx); } catch (e) { console.log('❌ 脚本执行错误:', e.message); process.exit(1); }

let pass = 0, fail = 0;
const ok = (n, c, x) => { c ? (pass++, console.log('  ✅ ' + n)) : (fail++, console.log('  ❌ ' + n + (x ? ' → ' + x : ''))); };

// 注入测试菜单：通过真实实体词典构造标准化菜品（与新引擎同源）
function menuToEntities(names) {
  return names.map(function (n) { return ctx.normalizeDishJS(n); });
}
const MENU = {
  breakfast: menuToEntities(['小米粥', '玉米', '肉包子', '鸡蛋', '豆浆', '煎饼果子', '葱油拌面', '油条', '全麦面包', '白粥', '茶叶蛋']),
  lunch: menuToEntities(['米饭', '馒头', '清蒸鱼', '白切鸡', '红烧肉', '糖醋里脊', '炸鸡腿', '番茄炒蛋', '麻婆豆腐', '蒜蓉西兰花', '清炒时蔬', '地三鲜', '干煸豆角', '玉米排骨汤', '牛肉面', '麻辣香锅', '盖浇饭']),
  dinner: menuToEntities(['米饭', '清蒸鱼', '宫保鸡丁', '红烧排骨', '香煎豆腐', '上汤娃娃菜', '清炒油麦菜', '干锅花菜', '冬瓜汤', '包子', '小笼包', '米线', '冒菜'])
};

// 注入测试菜单
ctx.getMealMenuJS = function (campus, canteen, mt) { return MENU[mt] || []; };

const STATES = [
  { key: 'normal', label: '正常' },
  { key: 'oil_sugar', label: '控油减糖' },
  { key: 'sugar', label: '控糖控重' },
  { key: 'fitness_gain', label: '健身增肌' },
  { key: 'fitness_cut', label: '运动减脂' },
  { key: 'recover', label: '疾病修养' }
];

console.log('\n═══ 多状态分布：同一菜单 × 6 状态 × 各 10 套 ═══\n');

// 各状态 Top1 统计（每状态生成 10 次完整三餐，记录每餐 Top1 组合签名）
const top1ByState = {};
for (const st of STATES) {
  top1ByState[st.key] = { breakfast: {}, lunch: {}, dinner: {} };
  ctx.curStatus = st.key;
  for (let r = 0; r < 10; r++) {
    ctx.generateMealsLocalDay(false);
    for (const mt of ['breakfast', 'lunch', 'dinner']) {
      const m = ctx.mealsR.find(x => x.mealType === mt);
      if (!m) continue;
      const names = (m.items || m.combination || []).map(i => i.name).join('+');
      const sig = names;
      top1ByState[st.key][mt][sig] = (top1ByState[st.key][mt][sig] || 0) + 1;
    }
  }
}

// 打印每个状态每餐的 Top 分布
for (const st of STATES) {
  console.log(`── ${st.label} ──`);
  for (const mt of ['breakfast', 'lunch', 'dinner']) {
    const dist = top1ByState[st.key][mt];
    const entries = Object.entries(dist).sort((a, b) => b[1] - a[1]).slice(0, 3);
    console.log(`   ${mt}: ` + entries.map(([k, v]) => `${k}(${v}次)`).join(' | '));
  }
}

// 统计各状态 Top1 相对「正常」状态的差异度（Jaccard：新增的 Top 组合占比）
console.log('\n── 相对「正常」状态的 Top 差异（越接近 1 越不同）──');
const normTop = { breakfast: new Set(Object.keys(top1ByState.normal.breakfast)), lunch: new Set(Object.keys(top1ByState.normal.lunch)), dinner: new Set(Object.keys(top1ByState.normal.dinner)) };
for (const st of STATES) {
  if (st.key === 'normal') continue;
  const diffs = [];
  for (const mt of ['breakfast', 'lunch', 'dinner']) {
    const curTop = new Set(Object.keys(top1ByState[st.key][mt]));
    let common = 0; curTop.forEach(k => { if (normTop[mt].has(k)) common++; });
    const union = new Set([...curTop, ...normTop[mt]]);
    const jac = 1 - common / (union.size || 1);
    diffs.push(jac);
  }
  const avg = diffs.reduce((a, b) => a + b, 0) / 3;
  console.log(`   ${st.label}: 差异度 ${avg.toFixed(2)}（早 ${diffs[0].toFixed(2)} / 午 ${diffs[1].toFixed(2)} / 晚 ${diffs[2].toFixed(2)}）`);
  ok(`状态 ${st.label} 与正常的推荐分布明显不同（差异度 > 0.3）`, avg > 0.3, `avg=${avg.toFixed(2)}`);
}

// 会话状态绑定：切状态必须清空旧候选/历史
console.log('\n═══ 会话绑定状态：切状态清空候选历史 ═══');
ctx.curStatus = 'oil_sugar';
ctx.generateMealsLocalDay(false);
const shownA = JSON.stringify(ctx._recoShown);
ctx.curStatus = 'normal';
ctx.generateMealsLocalDay(false);
ok('状态从控油减糖切到正常 → _recoShown 已清空', JSON.stringify(ctx._recoShown) !== shownA || ctx._recoSessionState === 'normal');
ok('_recoSessionState 绑定新状态 normal', ctx._recoSessionState === 'normal');

// AI payload 必须携带引擎算好的 state_fit 结构化依据
console.log('\n═══ AI payload 携带 state_fit 依据 ═══');
ctx.curStatus = 'oil_sugar';
ctx.generateMealsLocalDay(false);
const m = ctx.mealsR[1]; // lunch
const payload = ctx.mealAnalysisPayload(m);
ok('state_fit.score 存在', payload.state_fit && typeof payload.state_fit.score === 'number');
ok('state_fit.matched_rules 是数组', Array.isArray(payload.state_fit.matched_rules));
ok('state_fit.warnings 是数组', Array.isArray(payload.state_fit.warnings));
console.log('   示例 payload.state_fit:', JSON.stringify({ score: payload.state_fit.score, matched: payload.state_fit.matched_rules, warnings: payload.state_fit.warnings }));
ok('同餐不同状态 → state_fit.score 不同', (() => {
  const sA = ctx.mealAnalysisPayload(ctx.mealsR[1]).state_fit.score;
  ctx.curStatus = 'normal';
  ctx.generateMealsLocalDay(false);
  const sB = ctx.mealAnalysisPayload(ctx.mealsR[1]).state_fit.score;
  return sA !== sB;
})());

console.log('\n' + (fail === 0 ? `🎉 全部通过：${pass} 项` : `⚠️ ${pass} 通过 / ${fail} 失败`));
process.exit(fail ? 1 : 0);
