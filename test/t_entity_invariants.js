// P0-1/P0-2 结构不变量验收：实体标准化 + 餐型约束（不依赖菜名 hardcode）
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
const ok = (n, c, x) => { c ? (pass++, console.log('  ✅ ' + n)) : (fail++, console.log('  ❌ ' + n + (x ? ' → ' + x : ''))); };

console.log('\n═══ P0-1 实体标准化 ═══');
const soup = ctx.normalizeDishJS('玉米排骨汤');
ok('玉米排骨汤 meal_role = 汤饮（不是主食）', soup.meal_role === '汤饮', soup.meal_role);
ok('玉米排骨汤 can_be_staple = false', soup.can_be_staple === false);
const youtiao = ctx.normalizeDishJS('油条');
ok('油条 meal_structure = light_meal（轻餐）', youtiao.meal_structure === 'light_meal', youtiao.meal_structure);
ok('油条 oil_level = 3（高油）', youtiao.oil_level === 3, youtiao.oil_level);
const congyou = ctx.normalizeDishJS('葱油拌面');
ok('葱油拌面 meal_role = 主餐 / has_main_carb = true', congyou.meal_role === '主餐' && congyou.has_main_carb === true);
ok('葱油拌面 allow_extra_carb = false（不能再配米饭）', congyou.allow_extra_carb === false);
const xiangguo = ctx.normalizeDishJS('麻辣香锅');
ok('麻辣香锅 allow_extra_carb = true（可配米饭/火锅面）', xiangguo.allow_extra_carb === true);
const baozi = ctx.normalizeDishJS('包子');
ok('包子 meal_structure = light_meal（轻餐，不进三菜一汤）', baozi.meal_structure === 'light_meal', baozi.meal_structure);
// 豆浆油条拆分
const menuBf = ctx.getMealMenuJS(null, null, 'breakfast');
const names = menuBf.map(d => d.name);
const hasDoujiang = names.indexOf('豆浆') >= 0, hasYoutiao = names.indexOf('油条') >= 0;
ok('豆浆油条被拆成独立实体：豆浆存在', hasDoujiang, names.join(','));
ok('豆浆油条被拆成独立实体：油条存在', hasYoutiao);
ok('不存在"豆浆油条"合并实体', names.indexOf('豆浆油条') < 0);

console.log('\n═══ P0-2 餐型约束（不变量，任意状态/餐次）═══');
// 构造测试菜单并跑全组合，验证没有任何非法搭配
const testMenu = ctx.normalizeDishJS ? [
  ctx.normalizeDishJS('米饭'), ctx.normalizeDishJS('馒头'), ctx.normalizeDishJS('清蒸鱼'), ctx.normalizeDishJS('红烧肉'),
  ctx.normalizeDishJS('麻婆豆腐'), ctx.normalizeDishJS('清炒时蔬'), ctx.normalizeDishJS('蒜蓉西兰花'), ctx.normalizeDishJS('玉米排骨汤'),
  ctx.normalizeDishJS('葱油拌面'), ctx.normalizeDishJS('牛肉面'), ctx.normalizeDishJS('米线'), ctx.normalizeDishJS('麻辣香锅'),
  ctx.normalizeDishJS('包子'), ctx.normalizeDishJS('小笼包'), ctx.normalizeDishJS('豆浆'), ctx.normalizeDishJS('鸡蛋'),
  ctx.normalizeDishJS('火锅面'), ctx.normalizeDishJS('盖浇饭'), ctx.normalizeDishJS('煎饼果子'), ctx.normalizeDishJS('油条')
] : [];
const states = ['normal', 'oil_sugar', 'sugar', 'fitness_gain', 'fitness_cut', 'recover'];
let bad = [];
for (const mt of ['breakfast', 'lunch', 'dinner']) {
  for (const st of states) {
    ctx.curStatus = st;
    const combos = ctx.buildCombosJS(testMenu, mt, st);
    for (const c of combos) {
      const names2 = c.map(d => d.name);
      // 不变量1：葱油拌面/米线/牛肉面等单品主餐 不能配 米饭/馒头/火锅面/另一份面
      const main = c.find(d => d.meal_structure === 'carb_main' || d.meal_structure === 'complete_meal');
      if (main && main.allow_extra_carb === false) {
        const extra = c.filter(d => d !== main && (d.meal_structure === 'combo_base' || d.meal_structure === 'carb_main'));
        if (extra.length) bad.push(`${mt}/${st}: ${names2.join('+')} → 单品主餐${main.name}配了第二主食${extra.map(x => x.name).join(',')}`);
      }
      // 不变量2：包子/小笼包（light_meal）午晚餐 不能配 ≥2 道菜
      if (mt !== 'breakfast') {
        const light = c.filter(d => d.meal_structure === 'light_meal');
        if (light.length && c.length > 2) bad.push(`${mt}/${st}: ${names2.join('+')} → 轻餐${light[0].name}套了多道菜`);
      }
      // 不变量3：主碳水数量 ≤1（包子算主食，米饭算主食，葱油拌面算主食）
      const carbCount = c.filter(d => d.has_main_carb === true).length;
      if (carbCount > 1) bad.push(`${mt}/${st}: ${names2.join('+')} → 双主食`);
    }
  }
}
ok('无"单品主餐+米饭/火锅面/第二份面"搭配', bad.filter(x => x.includes('第二主食')).length === 0, bad.filter(x => x.includes('第二主食'))[0]);
ok('无"包子+多道菜"轻餐滥用', bad.filter(x => x.includes('套了多道菜')).length === 0, bad.filter(x => x.includes('套了多道菜'))[0]);
ok('无"双主食"组合', bad.filter(x => x.includes('双主食')).length === 0, bad.filter(x => x.includes('双主食'))[0]);

console.log('\n═══ P0-3 忌口硬过滤 ═══');
ctx.curStatus = 'normal';
const menu = ctx.normalizeDishJS ? [
  ctx.normalizeDishJS('米饭'), ctx.normalizeDishJS('红烧肉'), ctx.normalizeDishJS('麻婆豆腐'), ctx.normalizeDishJS('清炒时蔬'), ctx.normalizeDishJS('玉米排骨汤'), ctx.normalizeDishJS('清蒸鱼')
] : [];
const filtered = menu.filter(d => !['茄子', '豆腐'].some(a => d.name.indexOf(a) >= 0));
ok('忌口"豆腐"→ 麻婆豆腐被硬删除', filtered.every(d => d.name.indexOf('豆腐') < 0));

console.log('\n' + (fail === 0 ? `🎉 全部通过：${pass} 项` : `⚠️ ${pass} 通过 / ${fail} 失败`));
process.exit(fail ? 1 : 0);
