// 自然度验收（按新需求）：同一天生成 早/午/晚 三段 AI 分析，放在一起看：
// 开头不同 / 焦点不同 / 表达结构不同 / 结论不同 / 无套话 / 不以“当前是”开头。
// 同时验证：跨多个状态都能产出差异化、非模板的文字；当天历史去重生效。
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

let pass = 0, fail = 0;
function ok(cond, msg) { if (cond) { pass++; console.log('  ✅ ' + msg); } else { fail++; console.log('  ❌ ' + msg); } }

const CLICHES = ['营养均衡','搭配合理','蛋白质丰富','饱腹感强','整体不重','正常食量即可','适合当前状态','不需要继续加菜','作为晚餐','作为早餐','作为午餐','当前是','卡路里','热量适中','比较合理','比较完整'];
function hasCliche(t) { return CLICHES.filter(c => t.indexOf(c) >= 0); }

function makeMeal(dishNames, mtEn, stKey, stLabel, others) {
  const items = dishNames.map(n => ctx.normalizeDishJS(n));
  const itemsL = items.map(d => ({ name: d.name, role: d.meal_role, ms: d.meal_structure, oil: ctx.oilLevelJS(d.name), sugar: ctx.sugarLevelJS(d.name) }));
  const hasStandalone = itemsL.some(it => ['complete_meal','with_carb'].indexOf(it.ms) >= 0);
  const structure = hasStandalone ? 'main' : 'combo';
  const fit = ctx.evalStateFitJS(itemsL, stKey, stLabel);
  const ef = ctx.stateFitScoreJS(itemsL, stKey);
  return {
    items: itemsL, meal_type: mtEn, mealType: { breakfast:'早餐', lunch:'午餐', dinner:'晚餐' }[mtEn],
    structure, prefs: [], avoidances: [],
    current_state_key: stKey, current_state: stLabel,
    breakfast: (others && others.breakfast) || [], lunch: (others && others.lunch) || [], dinner: (others && others.dinner) || [],
    state_fit: { score: ef.score, matched_rules: ef.matched, warnings: ef.warnings, level: fit.level, good: fit.good, bad: fit.bad, carbNames: fit.carbNames, spicy: fit.spicy },
    status: stLabel
  };
}

// 模拟“一天”，每顿分析前把已分析的餐次喂进 others，并重置历史（状态切换/新一天）
function analyzeDay(meals, stKey, stLabel) {
  ctx.resetAnalysisHistoryJS();
  const others = { breakfast: [], lunch: [], dinner: [] };
  const res = [];
  meals.forEach((m, i) => {
    const p = makeMeal(m.names, m.mt, stKey, stLabel, others);
    const r = ctx.analyzeMealFocusJS(p, stLabel);
    res.push(r);
    if (m.mt === 'breakfast') others.breakfast = m.names.slice();
    if (m.mt === 'lunch') others.lunch = m.names.slice();
    if (m.mt === 'dinner') others.dinner = m.names.slice();
  });
  return res;
}

console.log('══════════════ 同天 早/午/晚 对比（控油减糖）═════════════');
const dayOil = analyzeDay([
  { mt: 'breakfast', names: ['小米粥','鸡蛋','豆浆'] },
  { mt: 'lunch', names: ['米饭','清蒸鱼','清炒时蔬','玉米排骨汤'] },
  { mt: 'dinner', names: ['冒菜'] }
], 'oil_sugar', '控油减糖');
dayOil.forEach((r, i) => console.log('  ' + ['早','午','晚'][i] + ' → [' + r.focus.join('+') + '/' + r.exprType + '] ' + r.text));
ok(new Set(dayOil.map(r => r.text)).size === 3, '早午晚三段文字各不相同');
ok(new Set(dayOil.map(r => r.opening)).size === 3, '早午晚开头各不相同');
ok(new Set(dayOil.map(r => r.focus.join('+'))).size === 3, '早午晚分析焦点各不相同');
ok(new Set(dayOil.map(r => r.exprType)).size >= 2, '早午晚表达结构有变化（≥2种）');
dayOil.forEach((r, i) => ok(r.text.indexOf('当前是') < 0, ['早','午','晚'][i] + '不以“当前是”开头'));
dayOil.forEach((r, i) => ok(hasCliche(r.text).length === 0, ['早','午','晚'][i] + '无高频套话'));

console.log('\n══════════════ 同天 早/午/晚 对比（运动减脂）═════════════');
const dayFit = analyzeDay([
  { mt: 'breakfast', names: ['包子','豆浆'] },
  { mt: 'lunch', names: ['牛肉面'] },
  { mt: 'dinner', names: ['面条','清炖鸡','白灼菜心'] }
], 'fitness_cut', '运动减脂');
dayFit.forEach((r, i) => console.log('  ' + ['早','午','晚'][i] + ' → [' + r.focus.join('+') + '/' + r.exprType + '] ' + r.text));
ok(new Set(dayFit.map(r => r.text)).size === 3, '运动减脂 早午晚三段文字各不相同');
ok(new Set(dayFit.map(r => r.opening)).size === 3, '运动减脂 早午晚开头各不相同');
ok(new Set(dayFit.map(r => r.focus.join('+'))).size === 3, '运动减脂 早午晚分析焦点各不相同');
dayFit.forEach((r, i) => ok(r.text.indexOf('当前是') < 0, '运动减脂 ' + ['早','午','晚'][i] + '不以“当前是”开头'));

console.log('\n══════════════ 不同餐食触发不同分析重点（同状态 运动减脂）═════════════');
// 三种差异很大的餐食，焦点不应雷同
const trio = ['面条+清炖鸡+白灼菜心', '牛肉面', '麻辣香锅+米饭'].map(s => s.split('+'));
const trioRes = trio.map(names => {
  ctx.resetAnalysisHistoryJS();
  const p = makeMeal(names, 'dinner', 'fitness_cut', '运动减脂', {});
  return ctx.analyzeMealFocusJS(p, '运动减脂');
});
trioRes.forEach((r, i) => console.log('  ' + trio[i].join('+') + ' → 焦点=' + r.focus.join('+') + ' 结构=' + r.exprType + ' | ' + r.text));
const trioFoci = trioRes.map(r => r.focus.join('+'));
ok(new Set(trioFoci).size >= 2, '三种不同餐食分析焦点明显不同（≥2种）');
ok(trioRes[2].text.indexOf('麻辣香锅') >= 0, '麻辣香锅被点名（问题焦点生效）');
ok(trioRes[2].text.indexOf('油量克制') < 0 && trioRes[2].text.indexOf('算克制') < 0, '麻辣香锅不出现“油量克制”这类与事实相反的话');

console.log('\n══════════════ 多状态批量：均无“当前是”开头、无套话 ══════════════');
const states = [['normal','正常'], ['oil_sugar','控油减糖'], ['fitness_gain','健身增肌'], ['fitness_cut','运动减脂'], ['sugar','控糖'], ['recover','恢复调理'], ['overtime','熬夜加班'], ['study','备考']];
let allOk = true;
states.forEach(([sk, sl]) => {
  ctx.resetAnalysisHistoryJS();
  const p = makeMeal(['米饭','清蒸鱼','青菜'], 'dinner', sk, sl, {});
  const t = ctx.ruleMealAnalysis(p, sl);
  if (t.indexOf('当前是') >= 0 || hasCliche(t).length) { allOk = false; console.log('  ❌ ' + sl + ' → ' + t); }
});
ok(allOk, '8 个状态下固定餐食均不以“当前是”开头、无套话');

console.log('\n' + (fail === 0 ? '🎉 全部通过：' + pass + ' 项' : '⚠️ ' + fail + ' 项失败，' + pass + ' 项通过'));
process.exit(fail === 0 ? 0 : 1);
