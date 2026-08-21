// 状态控制验收（对应需求 八/九/五/六/十）：
//   八、状态差异验收：同菜单只改状态，三状态早餐 Top10 的候选池与排名必须产生合理变化
//   九、控油减糖专项：早餐菜单含 肉夹馍/葱油拌面/鸡蛋/豆浆/清汤面/馄饨/粥 时，
//       清汤面/馄饨/粥 必须优先，肉夹馍/葱油拌面 必须降权（进淘汰/降级层，不进 Top10）
//   五/六/十、AI 点评不能替错误推荐圆场：无匹配餐食时诚实说“匹配度一般/偏小份/选择较少”，
//           绝不无脑“正常吃就好”
const fs = require('fs'), vm = require('vm'), path = require('path');
const html = fs.readFileSync(path.join('/Users/tornadoli/WorkBuddy/2026-07-10-11-54-35/meiri-shike', 'index.html'), 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n');
const store = {};
function mkEl() { return { _cls: new Set(), style: {}, dataset: {}, children: [], innerHTML: '', textContent: '', classList: { add() {}, remove() {}, contains() { return false; }, toggle() {} }, appendChild(c) { this.children.push(c); return c; }, querySelector() { return null; }, querySelectorAll: () => [], addEventListener() {}, scrollIntoView() {} }; }
const els = {};
const ctx = {
  document: { getElementById: id => (els[id] = els[id] || mkEl()), createElement: mkEl, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, body: mkEl() },
  window: { addEventListener() {}, __RECO_DEBUG: false },
  localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => (store[k] = String(v)), removeItem: k => delete store[k] },
  console, setTimeout: f => { f(); return 0; }, clearTimeout() {}, fetch: () => Promise.reject(new Error('x')),
  Math, Date, JSON, parseInt, parseFloat, isNaN, encodeURIComponent, decodeURIComponent,
  AbortSignal: { timeout: () => null }, navigator: { userAgent: 'node' }, alert() {}, location: { href: '', search: '' }
};
ctx.globalThis = ctx;
vm.createContext(ctx);
try { vm.runInContext(scripts, ctx); } catch (e) { console.log('❌ 脚本错误:', e.message); process.exit(1); }

// 复刻 genOneMeal 的打分管线（去掉“换一个”去重），拿到按 final 排序的 TopN 与每候选 state_fit。
function topNForState(mt, stKey, stLabel, menuNames, n) {
  ctx.curStatus = stKey;
  ctx.ensureRecoSession(stKey);
  const dishes = menuNames.map(function (nm) { return ctx.normalizeDishJS(nm); });
  const combos = ctx.buildCombosJS(dishes, mt, stKey);
  const valid = combos.filter(function (c) { return ctx.validateComboJS(c, mt); });
  const MIN_MAIN = 0.65, MIN_FALLBACK = 0.4;
  const scored = valid.map(function (c) {
    const f = ctx.stateFitScoreJS(c, stKey);
    const final = ctx.comboScoreJS(c, mt, stLabel, []);
    const fitScore = (f && f.score != null) ? f.score : 0.5;
    return { combo: c, final: final, fitScore: fitScore, fitBucket: Math.round(fitScore * 10) };
  });
  const mainPool = scored.filter(function (s) { return s.fitScore >= MIN_MAIN; });
  const usePool = (mainPool.length >= 3) ? mainPool : scored.filter(function (s) { return s.fitScore >= MIN_FALLBACK; });
  if (!usePool.length) usePool = scored;
  usePool.sort(function (a, b) { return (b.final - a.final); });
  return usePool.slice(0, n).map(function (s, i) {
    return { rank: i + 1, name: s.combo.map(function (d) { return d.name; }).join('+'), stateFit: s.fitScore, fitBucket: s.fitBucket, final: s.final };
  });
}
function rankOf(top, substr) { for (let i = 0; i < top.length; i++) if (top[i].name.indexOf(substr) >= 0) return top[i].rank; return 0; }
function inTop(top, substr) { return rankOf(top, substr) > 0; }
function nameSet(top) { return new Set(top.map(t => t.name)); }

let pass = 0, fail = 0;
const ok = (n, c, x) => { c ? (pass++, console.log('  ✅ ' + n)) : (fail++, console.log('  ❌ ' + n + (x ? ' → ' + x : ''))); };

// 需求九/八 共用的早餐菜单：只改状态，菜单不变
const BREAKFAST = ['肉夹馍', '葱油拌面', '鸡蛋', '豆浆', '清汤面', '馄饨', '粥'];

console.log('\n═══ 需求九 & 八：同早餐菜单，三状态 Top10（菜名 / state_fit / 桶位 / final）═══');
const normalTop = topNForState('breakfast', 'normal', '正常', BREAKFAST, 10);
const oilTop = topNForState('breakfast', 'oil_sugar', '控油减糖', BREAKFAST, 10);
const fitTop = topNForState('breakfast', 'fitness_cut', '运动减脂', BREAKFAST, 10);
[['正常', normalTop], ['控油减糖', oilTop], ['运动减脂', fitTop]].forEach(function (p) {
  console.log('\n── ' + p[0] + ' ──');
  p[1].forEach(function (t) { console.log('   #' + t.rank + '  state_fit=' + t.stateFit + '  桶=' + t.fitBucket + '  final=' + t.final + '  ' + t.name); });
});

console.log('\n── 需求九：控油减糖专项 ──');
ok('控油减糖 Top1 == 清汤面（清汤面必须排第一，不再默认肉夹馍）', oilTop[0].name === '清汤面', '实际 Top1=' + oilTop[0].name);
ok('控油减糖 馄饨 进 Top5', inTop(oilTop, '馄饨') && rankOf(oilTop, '馄饨') <= 5, 'rank=' + rankOf(oilTop, '馄饨'));
ok('控油减糖 粥 进 Top5（以“粥+…”组合体现）', inTop(oilTop, '粥') && rankOf(oilTop, '粥') <= 5, 'rank=' + rankOf(oilTop, '粥'));
ok('控油减糖 葱油拌面 不进 Top10（命中 downrank → 淘汰层）', !inTop(oilTop, '葱油拌面'));
ok('控油减糖 肉夹馍 不进 Top10（油超上限 → 淘汰层，不默认 Top1）', !inTop(oilTop, '肉夹馍'));

console.log('\n── 需求八：状态差异验收（候选池 + 排名必须随状态变化）──');
ok('正常状态候选池含 葱油拌面/肉夹馍（无状态惩罚，油重项存活）', inTop(normalTop, '葱油拌面') || inTop(normalTop, '肉夹馍'));
ok('控油减糖候选池剔除 葱油拌面 与 肉夹馍（状态真正控制排序）', !inTop(oilTop, '葱油拌面') && !inTop(oilTop, '肉夹馍'));
ok('正常 与 控油减糖 候选池不同（状态改变了推荐结果，非仅改文案）',
   (inTop(normalTop, '葱油拌面') || inTop(normalTop, '肉夹馍')) && !inTop(oilTop, '葱油拌面') && !inTop(oilTop, '肉夹馍'));
ok('运动减脂 同样淘汰 葱油拌面/肉夹馍（状态控制生效）', !inTop(fitTop, '葱油拌面') && !inTop(fitTop, '肉夹馍'));
// 排序变化：运动减脂(高蛋白)下 鸡蛋+豆浆 的状态适配桶位 ≥ 控油减糖（蛋白状态抬升蛋类组合）
const eggOs = oilTop.find(t => t.name.indexOf('鸡蛋+豆浆') >= 0);
const eggFc = fitTop.find(t => t.name.indexOf('鸡蛋+豆浆') >= 0);
ok('运动减脂 vs 控油减糖：蛋白状态抬升“鸡蛋+豆浆”组合（桶位升高/排名靠前）',
   eggFc && eggOs && eggFc.fitBucket >= eggOs.fitBucket,
   'fitCut桶=' + (eggFc && eggFc.fitBucket) + ' oil桶=' + (eggOs && eggOs.fitBucket));
// 三状态 Top5 集合不可能全部相同（正常 Top5 与 控油减糖 Top5 必须存在差异）
const diff85 = !(nameSet(normalTop.slice(0, 5)).size === nameSet(oilTop.slice(0, 5)).size && [...nameSet(normalTop.slice(0, 5))].every(n => nameSet(oilTop.slice(0, 5)).has(n)));
ok('正常 Top5 集合 ≠ 控油减糖 Top5 集合（状态产生合理变化）', diff85);

console.log('\n═══ 需求五/六/十：无匹配餐食时 💡 诚实，不圆场 ═══');
// 10a：食堂只有油重项（肉夹馍+葱油拌面），控油减糖 → 必须诚实
ctx.curStatus = 'oil_sugar'; ctx.ensureRecoSession('oil_sugar');
ctx.getMealMenuJS = function () { return ['肉夹馍', '葱油拌面'].map(function (nm) { return ctx.normalizeDishJS(nm); }); };
const mPoor = ctx.genOneMeal('breakfast', '控油减糖', [], []);
ok('仅油重项时 insufficientMatch=true（前端据此显示“与控油减糖匹配选择较少”）', mPoor.insufficientMatch === true);
const notePoor = ctx.generateMealNote(mPoor, 'breakfast', [], [], []);
ok('仅油重项时 💡 不写“正常吃就好”（不替错误推荐圆场）', notePoor.indexOf('正常吃就好') < 0, 'note=' + notePoor);

// 10b：非独立成餐、含油重项的组合 → 必须诚实说“偏小份/匹配度一般”
const mCombo = { items: [{ name: '肉夹馍', ms: 'combo_component', role: '主食' }, { name: '豆浆', ms: 'drink', role: '饮品' }], hasStandalone: false, allowExtraCarb: false };
ctx.curStatus = 'oil_sugar';
const noteCombo = ctx.generateMealNote(mCombo, 'breakfast', [], [], []);
ok('含肉夹馍的组合在控油减糖下诚实提示（偏小份 / 匹配度一般）',
   noteCombo.indexOf('偏小份') >= 0 || noteCombo.indexOf('匹配度一般') >= 0, 'note=' + noteCombo);

console.log('\n' + (fail === 0 ? `🎉 全部通过：${pass} 项` : `⚠️ ${pass} 通过 / ${fail} 失败`));
process.exit(fail ? 1 : 0);
