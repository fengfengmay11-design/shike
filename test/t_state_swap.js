/* 回归：①「换一个」不打开详情 ② AI分析真正接入 current_state（新：焦点驱动、不强制状态名、点名具体菜） */
const fs = require('fs'), vm = require('vm'), path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n');

// ── DOM / storage 桩 ──
const store = {};
function mkEl(tag) {
  const el = {
    tagName: tag, _cls: new Set(), style: {}, dataset: {}, children: [],
    innerHTML: '', textContent: '', _listeners: {},
    classList: { add: c => el._cls.add(c), remove: c => el._cls.delete(c), contains: c => el._cls.has(c), toggle: (c, f) => f ? el._cls.add(c) : el._cls.delete(c) },
    appendChild(c) { el.children.push(c); c.parentNode = el; return c; },
    querySelector(sel) {
      const cls = sel.replace(/\[.*?\]/, '').replace('.', '');
      const attr = /\[data-mt="(.*?)"\]/.exec(sel);
      const walk = n => { for (const c of n.children || []) { if (c._cls.has(cls) && (!attr || c.dataset.mt === attr[1])) return c; const r = walk(c); if (r) return r; } return null; };
      return walk(el);
    },
    addEventListener(t, fn) { (el._listeners[t] = el._listeners[t] || []).push(fn); },
    scrollIntoView() {}, focus() {}, remove() {},
  };
  return el;
}
const els = {};
const doc = {
  getElementById: id => (els[id] = els[id] || mkEl('div')),
  createElement: mkEl,
  querySelector: sel => { const m = /\[data-mt="(.*?)"\]/.exec(sel); const c = els.meals2; return c ? c.querySelector(sel) : null; },
  querySelectorAll: () => [], addEventListener() {}, body: mkEl('body'),
};
const ctx = {
  document: doc, window: { addEventListener() {}, matchMedia: () => ({ matches: false }) },
  localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => store[k] = String(v), removeItem: k => delete store[k] },
  console, setTimeout: (f) => { f(); return 0; }, clearTimeout() {}, fetch: () => Promise.reject(new Error('offline')),
  Math, Date, JSON, parseInt, parseFloat, isNaN, encodeURIComponent, decodeURIComponent, AbortSignal: { timeout: () => null },
  navigator: { userAgent: 'node' }, alert() {}, location: { href: '', search: '' },
};
ctx.globalThis = ctx; ctx.self = ctx;
vm.createContext(ctx);
try { vm.runInContext(scripts, ctx); } catch (e) { console.log('⚠️ 脚本执行中断（对纯函数测试通常无影响）:', e.message); }

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✅ ' + name); }
  else { fail++; console.log('  ❌ ' + name + (extra ? '  → ' + extra : '')); }
}
const S = s => String(s == null ? '' : s);

// 复刻真实 mealAnalysisPayload 的 state_fit 构造（不传 state_fit 焦点选择会失真）
function makeMeal(names, mtCn, stKey, stLabel, opts) {
  opts = opts || {};
  const items = names.map(n => ctx.normalizeDishJS(n));
  const itemsL = items.map(d => ({ name: d.name, role: d.meal_role, ms: d.meal_structure, oil: ctx.oilLevelJS(d.name), sugar: ctx.sugarLevelJS(d.name) }));
  const hasStandalone = itemsL.some(it => ['complete_meal', 'with_carb'].indexOf(it.ms) >= 0);
  const structure = opts.structure || (hasStandalone ? 'main' : 'combo');
  const fit = ctx.evalStateFitJS(itemsL, stKey, stLabel);
  const ef = ctx.stateFitScoreJS(itemsL, stKey);
  return {
    mealType: mtCn, structure,
    items: itemsL, prefs: [], avoidances: opts.avoidances || [], preferences: [],
    current_state: stLabel, current_state_key: stKey,
    breakfast: opts.breakfast || [], lunch: opts.lunch || [], dinner: opts.dinner || [],
    state_fit: { score: ef.score, matched_rules: ef.matched, warnings: ef.warnings, level: fit.level, good: fit.good, bad: fit.bad, carbNames: fit.carbNames, spicy: fit.spicy },
    status: stLabel,
  };
}

console.log('\n═══ 1. 「换一个」事件隔离 ═══');
const src = scripts;
ok('swapMeal 内不再调用 openMeal（不打开详情）',
  !/function doSwapMeal[\s\S]*?\n}/.exec(src)[0].includes('openMeal('),
  '仍存在 openMeal 调用');
ok('swapMeal 本体不含 openMeal', !/function swapMeal\(mt\)\s*\{[\s\S]*?\n\}/.exec(src)[0].includes('openMeal('));
ok('换一个按钮无内联 onclick', !/meal-swap"\s+onclick=/.test(src));
ok('按钮带 data-mt 供定位', /class="meal-swap" data-mt="/.test(src));
ok('绑定处调用 stopPropagation', /stopPropagation\(\)/.test(src) && /stopImmediatePropagation/.test(src));
ok('卡片 click 内有 meal-swap 兜底判断', /classList\.contains\('meal-swap'\)\)\s*return/.test(src));
ok('openMeal 记录 _openMealIdx', /_openMealIdx = i;/.test(src));
ok('closeMealDetail 复位 _openMealIdx', /closeMealDetail\(\)\s*\{\s*_openMealIdx = -1;/.test(src));
ok('renderMealDetail 每次都重新分析 AI', /function renderMealDetail[\s\S]*?fetchNutritionAI\(m\);/.test(src));
ok('存在 loading 状态函数', typeof ctx.setSwapLoading === 'function');

console.log('\n═══ 2. 模拟点击行为 ═══');
if (typeof ctx.bindMealCard === 'function') {
  let opened = 0, swapped = 0;
  ctx.openMeal = () => { opened++; };
  ctx.swapMeal = () => { swapped++; };
  const card = mkEl('div');
  const btn = mkEl('button'); btn._cls.add('meal-swap'); btn.dataset.mt = 'lunch';
  card.appendChild(btn);
  ctx.bindMealCard(card, 1, { mealType: 'lunch' });
  let stopped = false;
  const ev = { target: btn, preventDefault() {}, stopPropagation() { stopped = true; }, stopImmediatePropagation() { stopped = true; } };
  (btn._listeners.click || []).forEach(fn => fn.call(btn, ev));
  ok('点按钮 → 调用了 swapMeal', swapped === 1);
  ok('点按钮 → 阻断了冒泡', stopped);
  ok('点按钮 → 未打开详情', opened === 0, 'opened=' + opened);
  card.onclick(ev);
  ok('冒泡兜底 → 仍未打开详情', opened === 0, 'opened=' + opened);
  card.onclick({ target: card, preventDefault() {}, stopPropagation() {} });
  ok('点卡片本体 → 正常打开详情', opened === 1, 'opened=' + opened);
} else { fail++; console.log('  ❌ bindMealCard 未定义'); }

console.log('\n═══ 3. AI 分析必须体现 current_state（状态参与推理，但不强制状态名、不以“当前是”开头）═══');
const R = ctx.ruleMealAnalysis;
ctx.resetAnalysisHistoryJS();
const dinner = makeMeal(['馒头', '清蒸鱼', '土豆炖豆角'], '晚餐', 'sugar', '控糖控重', {});
ctx.resetAnalysisHistoryJS();
const normalDinner = makeMeal(['馒头', '清蒸鱼', '土豆炖豆角'], '晚餐', 'normal', '正常', {});
const aSugar = S(R(dinner, '控糖控重'));
const aNormal = S(R(normalDinner, '正常'));
console.log('   控糖控重 →', aSugar);
console.log('   正常     →', aNormal);
ok('状态不同 → 分析不同（状态确实参与推理）', aSugar !== aNormal);
ok('不以“当前是”开头', !aSugar.includes('当前是') && !aNormal.includes('当前是'));
ok('不硬套状态名（控糖控重不必在文本出现）', !aSugar.includes('控糖控重'));
ok('正常状态不扯健康目标', !aNormal.includes('控糖控重'));
ok('无旧模板「主食、主菜和配菜已经齐全」', !aSugar.includes('主食、主菜和配菜已经齐全') && !aNormal.includes('主食、主菜和配菜已经齐全'));

console.log('\n═══ 4. 不匹配必须点名具体菜（不许圆场，不套“匹配度”旧话术）═══');
ctx.resetAnalysisHistoryJS();
const congyou = S(R(makeMeal(['葱油拌面'], '午餐', 'oil_sugar', '控油减糖', { structure: 'main' }), '控油减糖'));
console.log('   控油减糖+葱油拌面 →', congyou);
ok('高油菜被点名且判为不合适（非圆场）', congyou.includes('葱油拌面') && /油|重|留意/.test(congyou) && !/符合|清淡/.test(congyou));
ok('给出更轻的替代方向', /清蒸|清炒|白灼|炖煮|少油|蒸煮/.test(congyou));

ctx.resetAnalysisHistoryJS();
const qingzheng = S(R(makeMeal(['米饭', '清蒸鱼', '青菜'], '午餐', 'oil_sugar', '控油减糖', {}), '控油减糖'));
console.log('   控油减糖+米饭+清蒸鱼+青菜 →', qingzheng);
ok('清淡餐被认可（点名具体清淡菜）', (qingzheng.includes('清蒸鱼') || qingzheng.includes('青菜')) && !/偏油|偏重|留意|不匹配/.test(qingzheng));
ok('匹配与不匹配文案确实不同', qingzheng !== congyou);

console.log('\n═══ 5. 忌口优先级最高 ═══');
ctx.resetAnalysisHistoryJS();
const avoidTxt = S(R(makeMeal(['米饭', '香辣鸡腿'], '晚餐', 'oil_sugar', '控油减糖', { avoidances: ['鸡'] }), '控油减糖'));
console.log('   忌口鸡 →', avoidTxt);
ok('忌口排在第一句', avoidTxt.startsWith('注意：这顿里含你忌口'));

console.log('\n═══ 6. 状态规则表与油糖分级 ═══');
ok('STATE_RULES_JS 已定义', ctx.STATE_RULES_JS && ctx.STATE_RULES_JS.oil_sugar);
ok('控油减糖油上限=1', ctx.STATE_RULES_JS.oil_sugar.maxOil === 1);
ok('正常状态无限制(null)', ctx.STATE_RULES_JS.normal === null);
ok('葱油拌面判定为高油', ctx.oilLevelJS('葱油拌面') === 3, 'oil=' + ctx.oilLevelJS('葱油拌面'));
ok('清蒸鱼判定为低油', ctx.oilLevelJS('清蒸鱼') === 0);
ok('糖醋里脊判定为高糖', ctx.sugarLevelJS('糖醋里脊') === 3);
const fit = ctx.evalStateFitJS([{ name: '葱油拌面', ms: 'carb_main' }], 'oil_sugar', '控油减糖');
ok('evalStateFitJS 能识别不匹配', fit.bad.length === 1 && fit.level === 'fair');

console.log('\n═══ 7. 各状态下同一顿餐的分析必须有区别 ═══');
const base = ['米饭', '红烧肉', '清炒时蔬'];
const outs = {};
['normal', 'oil_sugar', 'sugar', 'fitness_cut', 'recover'].forEach(k => {
  const label = { normal: '正常', oil_sugar: '控油减糖', sugar: '控糖控重', fitness_cut: '运动减脂', recover: '疾病修养' }[k];
  ctx.resetAnalysisHistoryJS();
  outs[k] = S(R(makeMeal(base, '午餐', k, label, {}), label));
  console.log('   ' + label.padEnd(5) + ' →', outs[k]);
});
ok('5 种状态产出至少 3 种不同文案', new Set(Object.values(outs)).size >= 3, '实际 ' + new Set(Object.values(outs)).size + ' 种');
ok('控油减糖对红烧肉点名且判不匹配', outs.oil_sugar.includes('红烧肉') && /油|重|留意/.test(outs.oil_sugar));
ok('正常状态不提健康目标', !outs.normal.includes('控油减糖') && !outs.normal.includes('控糖控重'));

console.log('\n═══ 8. payload 必须固定携带 current_state ═══');
['current_state', 'current_state_key', 'meal_type', 'current_meal', 'preferences', 'avoidances', 'breakfast', 'lunch', 'dinner', 'state_fit']
  .forEach(k => ok('payload 含 ' + k, new RegExp('\\b' + k + ':').test(src)));

console.log('\n────────────────────────────');
console.log(fail === 0 ? `🎉 全部通过：${pass} 项` : `⚠️ ${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
