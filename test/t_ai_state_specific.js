// 关键验收：固定完全相同的一顿饭，放在两个不同状态下，
// 🤖 AI 分析必须明确回答“这顿与当前状态匹配/不匹配在哪里”，且两状态说法明显不同（不只是换前缀模板）。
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

function makeMeal(dishNames, stKey, stLabel) {
  const items = dishNames.map(n => ctx.normalizeDishJS(n));
  const fit = ctx.stateFitScoreJS(items, stKey);
  return {
    items: items.map(d => ({ name: d.name, ms: d.ms, role: d.role, meal_role: d.meal_role, meal_structure: d.meal_structure })),
    mealType: '晚餐',
    structure: 'combo',
    prefs: [],
    avoidances: [],
    current_state_key: stKey,
    current_state: stLabel,
    state_fit: fit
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
ok(oilText.indexOf('控油减糖') >= 0 && fitText.indexOf('健身增肌') >= 0, '两状态都点名了当前状态');
ok(oilText.indexOf('青菜') >= 0 || oilText.indexOf('蔬菜') >= 0, '控油减糖版点名了“青菜/蔬菜”（清淡匹配点）');
ok(fitText.indexOf('高蛋白') >= 0 || fitText.indexOf('鱼') >= 0, '健身增肌版点名了“高蛋白/鱼”（蛋白匹配点）');

console.log('\n══════════════ 含不匹配项的餐食：必须点名具体菜 ══════════════');
const warnMeal = makeMeal(['米饭', '红烧肉', '青菜'], 'oil_sugar', '控油减糖');
const warnText = ctx.ruleMealAnalysis(warnMeal, '控油减糖');
console.log('  控油减糖/米饭+红烧肉+青菜 →', warnText);
ok(warnText.indexOf('红烧肉') >= 0, '含偏油菜时，AI 点名了“红烧肉”而非只换前缀');

console.log('\n══════════════ 正常状态不走状态模板 ══════════════');
const normalMeal = makeMeal(fixed, 'normal', '正常');
const normalText = ctx.ruleMealAnalysis(normalMeal, '正常');
console.log('  正常 →', normalText);
ok(normalText.indexOf('控油减糖') < 0 && normalText.indexOf('健身增肌') < 0, '正常状态不强行套用状态模板');

console.log('\n' + (fail === 0 ? '🎉 全部通过：' + pass + ' 项' : '⚠️ ' + fail + ' 项失败，' + pass + ' 项通过'));
process.exit(fail === 0 ? 0 : 1);
