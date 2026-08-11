/* 回归：①「换一个」不打开详情 ② AI分析真正接入 current_state */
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

// 真实模拟：构造卡片并点击按钮，验证不会打开详情
console.log('\n═══ 2. 模拟点击行为 ═══');
if (typeof ctx.bindMealCard === 'function') {
  let opened = 0, swapped = 0;
  ctx.openMeal = () => { opened++; };
  ctx.swapMeal = () => { swapped++; };
  const card = mkEl('div');
  const btn = mkEl('button'); btn._cls.add('meal-swap'); btn.dataset.mt = 'lunch';
  card.appendChild(btn);
  ctx.bindMealCard(card, 1, { mealType: 'lunch' });
  // 点击按钮：模拟先触发按钮监听（阻断冒泡），再看卡片是否被触发
  let stopped = false;
  const ev = { target: btn, preventDefault() {}, stopPropagation() { stopped = true; }, stopImmediatePropagation() { stopped = true; } };
  (btn._listeners.click || []).forEach(fn => fn.call(btn, ev));
  ok('点按钮 → 调用了 swapMeal', swapped === 1);
  ok('点按钮 → 阻断了冒泡', stopped);
  ok('点按钮 → 未打开详情', opened === 0, 'opened=' + opened);
  // 冒泡兜底：即便事件冒到卡片，也不能开详情
  card.onclick(ev);
  ok('冒泡兜底 → 仍未打开详情', opened === 0, 'opened=' + opened);
  // 点卡片空白处 → 必须打开详情
  card.onclick({ target: card, preventDefault() {}, stopPropagation() {} });
  ok('点卡片本体 → 正常打开详情', opened === 1, 'opened=' + opened);
} else { fail++; console.log('  ❌ bindMealCard 未定义'); }

console.log('\n═══ 3. AI 分析必须体现 current_state ═══');
const R = ctx.ruleMealAnalysis;
const dinner = {
  mealType: '晚餐', structure: 'combo',
  items: [{ name: '馒头', ms: 'combo_component' }, { name: '清蒸鱼', ms: 'side' }, { name: '土豆炖豆角', ms: 'side' }],
  prefs: [], avoidances: [], preferences: [],
};
const aSugar = S(R(Object.assign({}, dinner, { current_state: '控糖控重', current_state_key: 'sugar' }), '控糖控重'));
const aNormal = S(R(Object.assign({}, dinner, { current_state: '正常', current_state_key: 'normal' }), '正常'));
console.log('   控糖控重 →', aSugar);
console.log('   正常     →', aNormal);
ok('控糖控重时出现状态名', aSugar.includes('控糖控重'));
ok('控糖控重时点出淀粉重复（馒头/土豆）', aSugar.includes('淀粉') || (aSugar.includes('馒头') && aSugar.includes('土豆')));
ok('同一顿：状态不同 → 分析不同', aSugar !== aNormal);
ok('正常状态不硬扯健康目标', !aNormal.includes('控糖控重'));
ok('不再出现旧模板「主食、主菜和配菜已经齐全」', !aSugar.includes('主食、主菜和配菜已经齐全') && !aNormal.includes('主食、主菜和配菜已经齐全'));

console.log('\n═══ 4. 不匹配必须明说不匹配（不许圆场）═══');
const congyou = S(R({
  mealType: '午餐', structure: 'main', current_state: '控油减糖', current_state_key: 'oil_sugar',
  items: [{ name: '葱油拌面', ms: 'carb_main' }], prefs: [], avoidances: [],
}, '控油减糖'));
console.log('   控油减糖+葱油拌面 →', congyou);
ok('指出与目标匹配度不高/一般', /匹配度(不高|一般)/.test(congyou));
ok('给出更清淡的替代方向', /清蒸|清炒|白灼|炖煮/.test(congyou));
ok('不使用「完整简餐」为其开脱作为首句', congyou.indexOf('控油减糖') < congyou.indexOf('完整的简餐') || !congyou.includes('完整的简餐'));

const qingzheng = S(R({
  mealType: '午餐', structure: 'combo', current_state: '控油减糖', current_state_key: 'oil_sugar',
  items: [{ name: '米饭', ms: 'combo_component' }, { name: '清蒸鱼', ms: 'side' }, { name: '青菜', ms: 'side' }],
  prefs: [], avoidances: [],
}, '控油减糖'));
console.log('   控油减糖+清蒸鱼 →', qingzheng);
ok('清淡餐被判为匹配', /符合|清淡/.test(qingzheng) && !/匹配度不高/.test(qingzheng));
ok('匹配与不匹配文案确实不同', qingzheng !== congyou);

console.log('\n═══ 5. 忌口优先级最高 ═══');
const avoidTxt = S(R({
  mealType: '晚餐', structure: 'combo', current_state: '控油减糖', current_state_key: 'oil_sugar',
  items: [{ name: '米饭', ms: 'combo_component' }, { name: '香辣鸡腿', ms: 'side' }],
  prefs: [], avoidances: ['鸡'],
}, '控油减糖'));
console.log('   忌口鸡 →', avoidTxt);
ok('忌口排在第一句', avoidTxt.startsWith('注意：当前餐食含有你的忌口'));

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
const base = { mealType: '午餐', structure: 'combo', items: [{ name: '米饭', ms: 'combo_component' }, { name: '红烧肉', ms: 'side' }, { name: '清炒时蔬', ms: 'side' }], prefs: [], avoidances: [] };
const outs = {};
['normal', 'oil_sugar', 'sugar', 'fitness_cut', 'recover'].forEach(k => {
  const label = { normal: '正常', oil_sugar: '控油减糖', sugar: '控糖控重', fitness_cut: '运动减脂', recover: '疾病修养' }[k];
  outs[k] = S(R(Object.assign({}, base, { current_state: label, current_state_key: k }), label));
  console.log('   ' + label.padEnd(5) + ' →', outs[k]);
});
ok('5 种状态产出至少 3 种不同文案', new Set(Object.values(outs)).size >= 3, '实际 ' + new Set(Object.values(outs)).size + ' 种');
ok('控油减糖对红烧肉判不匹配', /匹配度/.test(outs.oil_sugar));
ok('正常状态不提健康目标', !/匹配度/.test(outs.normal));

console.log('\n═══ 8. payload 必须固定携带 current_state ═══');
['current_state', 'current_state_key', 'meal_type', 'current_meal', 'preferences', 'avoidances', 'breakfast', 'lunch', 'dinner', 'state_fit']
  .forEach(k => ok('payload 含 ' + k, new RegExp('\\b' + k + ':').test(src)));

console.log('\n────────────────────────────');
console.log(fail === 0 ? `🎉 全部通过：${pass} 项` : `⚠️ ${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
