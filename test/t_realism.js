// 场景真实度验收：pairingRealismScoreJS（结构合法 ≠ 点餐自然）
// 完全基于实体信号（meal_structure / pairing_mode / 主食类型 / 主餐类型 / 配菜数量 / 当前餐次），不写菜名黑名单。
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
const N = n => ctx.normalizeDishJS(n);
const combo = (...names) => names.map(N);

console.log('══════════════ 场景真实度：pairingRealismScoreJS ══════════════');

// 1) 教科书正餐：米饭+清蒸鱼+青菜（午晚餐）→ 真实度高（>=0.5，应有正向鼓励）
const textbook = combo('米饭', '清蒸鱼', '青菜');
const rTextbook = ctx.pairingRealismScoreJS(textbook, 'dinner');
ok(rTextbook.score >= 0.5, '米饭+清蒸鱼+青菜 场景真实度 ≥ 0.5（实际 ' + rTextbook.score + '）');

// 2) 牛肉面（单品主餐，午晚餐）→ 自带完整餐食，无另点正餐桌菜 → 中性偏高（不误杀）
const noodle = combo('牛肉面');
const rNoodle = ctx.pairingRealismScoreJS(noodle, 'lunch');
ok(rNoodle.score >= 0.5, '牛肉面 场景真实度 ≥ 0.5（实际 ' + rNoodle.score + '）');

// 3) 麻辣香锅+米饭（主餐+可选碳水）→ 合理 → 中性
const spicy = combo('麻辣香锅', '米饭');
const rSpicy = ctx.pairingRealismScoreJS(spicy, 'dinner');
ok(rSpicy.score >= 0.5, '麻辣香锅+米饭 场景真实度 ≥ 0.5（实际 ' + rSpicy.score + '）');

// 4) 包子+清蒸鱼（午晚餐）→ 早餐单品混进正餐 → 真实度明显偏低（<0.5）
const baoFish = combo('包子', '清蒸鱼');
const rBaoFish = ctx.pairingRealismScoreJS(baoFish, 'dinner');
ok(rBaoFish.score < 0.5, '包子+清蒸鱼（晚餐）场景真实度 < 0.5（实际 ' + rBaoFish.score + '）');
ok(rBaoFish.reasons.length > 0, '包子+清蒸鱼 给出不自然原因：' + (rBaoFish.reasons[0] || '无'));

// 5) 包子+清蒸鱼+炒菜（午晚餐）→ 比“包子+清蒸鱼”更不自然（惩罚更大）
const baoFishVeg = combo('包子', '清蒸鱼', '青菜');
const rBaoFishVeg = ctx.pairingRealismScoreJS(baoFishVeg, 'dinner');
ok(rBaoFishVeg.score < rBaoFish.score, '包子+清蒸鱼+青菜 比 包子+清蒸鱼 更不自然（' + rBaoFishVeg.score + ' < ' + rBaoFish.score + '）');

// 6) 早餐场景：包子+豆浆 → 自然（不误杀早餐搭配）
const baoMilk = combo('包子', '豆浆');
const rBaoMilk = ctx.pairingRealismScoreJS(baoMilk, 'breakfast');
ok(rBaoMilk.score >= 0.5, '包子+豆浆（早餐）场景真实度 ≥ 0.5（实际 ' + rBaoMilk.score + '）');

// 7) 早餐的“早餐单品+正餐桌菜”也不应被午餐/晚餐规则误伤（早餐本就不触发 R1）
const baoFishBrk = ctx.pairingRealismScoreJS(baoFish, 'breakfast');
ok(baoFishBrk.score >= 0.5, '包子+清蒸鱼（早餐）不因 R1 被罚（实际 ' + baoFishBrk.score + '）');

console.log('\n══════════════ 集成：真实度进入 comboScoreJS 排序 ══════════════');
// 8) 集成：控油减糖/晚餐下，教科书组合 final 必须高于“包子+清蒸鱼”
ctx.curStatus = 'oil_sugar'; ctx.ensureRecoSession('oil_sugar');
const dinnerMenu = ['米饭', '清蒸鱼', '宫保鸡丁', '红烧排骨', '香煎豆腐', '上汤娃娃菜', '清炒油麦菜', '干锅花菜', '冬瓜汤', '包子', '小笼包', '米线', '冒菜'].map(N);
const build = (...names) => names.map(N);
const textbookCombo = build('米饭', '清蒸鱼', '清炒油麦菜', '冬瓜汤');
const baoCombo = build('包子', '清蒸鱼');
const fTextbook = ctx.comboScoreJS(textbookCombo, 'dinner', '控油减糖', []);
const fBao = ctx.comboScoreJS(baoCombo, 'dinner', '控油减糖', []);
ok(fTextbook > fBao, '控油减糖/晚餐：米饭+清蒸鱼+清炒油麦菜+冬瓜汤 final(' + fTextbook + ') > 包子+清蒸鱼 final(' + fBao + ')');

// 9) 集成：combo.__realism 被记录
ok(baoCombo.__realism && baoCombo.__realism.score < 0.5, '包子+清蒸鱼 的 __realism 已记录且 <0.5（' + (baoCombo.__realism ? baoCombo.__realism.score : 'undefined') + '）');

console.log('\n' + (fail === 0 ? '🎉 全部通过：' + pass + ' 项' : '⚠️ ' + fail + ' 项失败，' + pass + ' 项通过'));
process.exit(fail === 0 ? 0 : 1);
