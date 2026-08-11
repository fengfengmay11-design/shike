// 关键验收（按新需求重写）：固定完全相同的一顿饭，放在两个不同状态下，
// 🤖 AI 分析必须点名“这顿与当前状态匹配/不匹配在哪里”（基于餐食事实，而非状态名），
// 且两状态说法明显不同；同时不强制出现状态名、不以“当前是”开头、不含套话。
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

// 复刻真实 mealAnalysisPayload 的 state_fit 构造
function makeMeal(dishNames, stKey, stLabel, others) {
  const items = dishNames.map(n => ctx.normalizeDishJS(n));
  const itemsL = items.map(d => ({ name: d.name, role: d.meal_role, ms: d.meal_structure, oil: ctx.oilLevelJS(d.name), sugar: ctx.sugarLevelJS(d.name) }));
  const hasStandalone = itemsL.some(it => ['complete_meal','with_carb'].indexOf(it.ms) >= 0);
  const structure = hasStandalone ? 'main' : 'combo';
  const fit = ctx.evalStateFitJS(itemsL, stKey, stLabel);
  const ef = ctx.stateFitScoreJS(itemsL, stKey);
  return {
    items: itemsL, mealType: '晚餐',
    structure, prefs: [], avoidances: [],
    current_state_key: stKey, current_state: stLabel,
    breakfast: (others && others.breakfast) || [], lunch: (others && others.lunch) || [], dinner: (others && others.dinner) || [],
    state_fit: { score: ef.score, matched_rules: ef.matched, warnings: ef.warnings, level: fit.level, good: fit.good, bad: fit.bad, carbNames: fit.carbNames, spicy: fit.spicy },
    mealType: '晚餐', status: stLabel
  };
}

console.log('══════════════ 固定餐食「米饭+清蒸鱼+青菜」× 两状态 ══════════════');
const fixed = ['米饭', '清蒸鱼', '青菜'];
const oilMeal = makeMeal(fixed, 'oil_sugar', '控油减糖');
const fitMeal = makeMeal(fixed, 'fitness_gain', '健身增肌');
const oilText = ctx.ruleMealAnalysis(oilMeal, '控油减糖');
const fitText = ctx.ruleMealAnalysis(fitMeal, '健身增肌');
console.log('  控油减糖 →', oilText);
console.log('  健身增肌 →', fitText);
ok(oilText !== fitText, '同一顿饭，两状态 AI 文本明显不同');
ok(oilText.indexOf('当前是') < 0 && fitText.indexOf('当前是') < 0, '两段都不以“当前是”开头');
ok(hasCliche(oilText).length === 0 && hasCliche(fitText).length === 0, '两段都不含高频套话');
ok(oilText.indexOf('青菜') >= 0 || oilText.indexOf('蔬菜') >= 0, '控油减糖版点名“青菜/蔬菜”（清淡匹配点，来自餐食事实）');
ok(fitText.indexOf('高蛋白') >= 0 || fitText.indexOf('鱼') >= 0, '健身增肌版点名“高蛋白/鱼”（蛋白匹配点，来自餐食事实）');
// 两状态不应同时只靠状态名区分：要求基于“具体菜”的匹配点不同
ok((oilText.indexOf('蔬菜') >= 0 || oilText.indexOf('青菜') >= 0) && (fitText.indexOf('鱼') >= 0 || fitText.indexOf('高蛋白') >= 0), '两状态分别点名了各自与状态对应的具体菜，而非只换状态名');

console.log('\n══════════════ 含不匹配项的餐食：必须点名具体菜 ══════════════');
const warnMeal = makeMeal(['米饭', '红烧肉', '青菜'], 'oil_sugar', '控油减糖');
const warnText = ctx.ruleMealAnalysis(warnMeal, '控油减糖');
console.log('  控油减糖/米饭+红烧肉+青菜 →', warnText);
ok(warnText.indexOf('红烧肉') >= 0, '含偏油菜时，AI 点名了“红烧肉”而非只换前缀');
ok(warnText.indexOf('当前是') < 0, '含偏油菜也不以“当前是”开头');

console.log('\n══════════════ 正常状态不走状态模板 ══════════════');
const normalMeal = makeMeal(fixed, 'normal', '正常');
const normalText = ctx.ruleMealAnalysis(normalMeal, '正常');
console.log('  正常 →', normalText);
ok(normalText.indexOf('控油减糖') < 0 && normalText.indexOf('健身增肌') < 0, '正常状态不强行套用状态名');
ok(normalText.indexOf('当前是') < 0, '正常状态不以“当前是”开头');

console.log('\n══════════════ 💡 与 🤖 必须明显不同 ══════════════');
// 💡 由 generateMealNote 生成（需走 genOneMeal 路径才能得到 m.note，这里直接校验函数）
const noteOil = ctx.generateMealNote({ combination: fixed.map(n => ctx.normalizeDishJS(n)), hasStandalone: false, allowExtraCarb: false }, 'dinner', [], [], []);
console.log('  💡 控油减糖建议:', noteOil);
ok(noteOil.length <= 18, '💡 建议极短（≤18字，单一行动）');
ok(noteOil.indexOf(oilText.slice(0, 6)) < 0, '💡 与 🤖 开头不重复（不解释 why）');

console.log('\n' + (fail === 0 ? '🎉 全部通过：' + pass + ' 项' : '⚠️ ' + fail + ' 项失败，' + pass + ' 项通过'));
process.exit(fail === 0 ? 0 : 1);
