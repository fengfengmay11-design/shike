// 验收数据生成：从真实引擎跑出用户要求的 4 类验收内容（与页面同一套代码）。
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
vm.runInContext(scripts, ctx);

// 同一用户、同一食堂（示例食堂菜单，保证可复现）
const MENU = {
  breakfast: ['小米粥','玉米','肉包子','鸡蛋','豆浆','煎饼果子','葱油拌面','油条','全麦面包','白粥','茶叶蛋'],
  lunch: ['米饭','馒头','清蒸鱼','白切鸡','红烧肉','糖醋里脊','炸鸡腿','番茄炒蛋','麻婆豆腐','蒜蓉西兰花','清炒时蔬','地三鲜','干煸豆角','玉米排骨汤','牛肉面','麻辣香锅','盖浇饭'],
  dinner: ['米饭','清蒸鱼','宫保鸡丁','红烧排骨','香煎豆腐','上汤娃娃菜','清炒油麦菜','干锅花菜','冬瓜汤','包子','小笼包','米线','冒菜']
};
ctx.getMealMenuJS = function (campus, canteen, mt) { return MENU[mt].map(n => ctx.normalizeDishJS(n)); };
ctx.userCampus = '示例校区'; ctx.userCanteen = '示例食堂';

function toMealObj(m, mt, stLabel, stKey) {
  return {
    items: (m.combination || []).map(d => ({ name: d.name, ms: d.ms, role: d.role, meal_role: d.meal_role, meal_structure: d.meal_structure })),
    mealType: ({ breakfast: '早餐', lunch: '午餐', dinner: '晚餐' }[mt] || '午餐'), structure: m.structure, prefs: [], avoidances: [],
    current_state_key: stKey, current_state: stLabel, state_fit: m.stateFit
  };
}
function genAll(st) {
  ctx.curStatus = st.key; ctx.ensureRecoSession(st.key);
  const prior = []; const out = {};
  for (const mt of ['breakfast','lunch','dinner']) {
    const m = ctx.genOneMeal(mt, st.label, [], prior);
    const note = ctx.generateMealNote(m, mt, prior, [], []);
    const ai = ctx.ruleMealAnalysis(toMealObj(m, mt, st.label, st.key), st.label);
    out[mt] = { combo: (m.combination||[]).map(d=>d.name).join(' + '), note: note, ai: ai, fit: m.stateFit };
    prior.push({ mealType: mt, items: (m.combination||[]).map(d=>({name:d.name})) });
  }
  return out;
}
const STATES = [
  { key:'normal', label:'正常' },
  { key:'oil_sugar', label:'控油减糖' },
  { key:'fitness_gain', label:'健身增肌' }
];

console.log('\n########## 1) 三种状态 × 早/午/晚 + 💡 + 🤖 ##########');
for (const st of STATES) {
  const r = genAll(st);
  console.log('\n===== 状态：' + st.label + ' =====');
  for (const mt of ['breakfast','lunch','dinner']) {
    console.log('【' + ({breakfast:'早餐',lunch:'午餐',dinner:'晚餐'}[mt]) + '】' + r[mt].combo);
    console.log('   💡 这一顿建议：' + r[mt].note);
    console.log('   🤖 AI餐食分析：' + r[mt].ai);
    console.log('   [state_fit=' + (r[mt].fit?r[mt].fit.score:'-') + ']');
  }
}

console.log('\n########## 2) 控油减糖/晚餐 连续“换一个”10 次（走真实 genOneMeal 路径：去重 + 餐型轮换） ##########');
(() => {
  const st = { key:'oil_sugar', label:'控油减糖' };
  ctx.curStatus = st.key; ctx.ensureRecoSession(st.key);
  const mt='dinner';
  const seen = [];
  for (let i=1;i<=10;i++){
    const m = ctx.genOneMeal(mt, st.label, [], []);
    const names = (m.combination||[]).map(d=>d.name).join('+');
    console.log('  换' + i + '：' + names);
    seen.push(names);
  }
  const uniq = new Set(seen).size;
  console.log('  → 10 次共出现 ' + uniq + ' 种不同方案（去重' + (10-uniq) + ' 次），' + (uniq>=5?'去重/轮换正常 ✅':'疑似重复过多 ⚠️'));
})();

console.log('\n########## 3) 状态切换：candidate_pool / state_fit / 最终推荐 重算 ##########');
(() => {
  const mt='dinner';
  for (const st of STATES) {
    ctx.curStatus = st.key; ctx.ensureRecoSession(st.key);
    const dishes = ctx.getMealMenuJS(null,null,mt);
    const combos = ctx.buildCombosJS(dishes, mt, st.key).filter(c=>ctx.validateComboJS(c,mt));
    const scored = combos.map(c=>({c, final:ctx.comboScoreJS(c,mt,st.label,[]), fit:c.__stateFit||ctx.stateFitScoreJS(c,st.key)}));
    scored.sort((a,b)=>b.final-a.final);
    const top = scored[0];
    console.log('  ' + st.label + '：候选池=' + combos.length + ' | #1=' + top.c.map(d=>d.name).join('+') + ' | state_fit=' + top.fit.score + ' | final=' + top.final);
  }
})();

console.log('\n########## 4) 固定同一顿「米饭+清蒸鱼+青菜」× 两状态 AI 必须点名具体匹配点 ##########');
(() => {
  const fixed=['米饭','清蒸鱼','青菜'];
  for (const st of [{key:'oil_sugar',label:'控油减糖'},{key:'fitness_gain',label:'健身增肌'}]) {
    const items=fixed.map(n=>ctx.normalizeDishJS(n));
    const fit=ctx.stateFitScoreJS(items, st.key);
    const meal={items:items.map(d=>({name:d.name,ms:d.ms,role:d.role,meal_role:d.meal_role,meal_structure:d.meal_structure})),mealType:'晚餐',structure:'combo',prefs:[],avoidances:[],current_state_key:st.key,current_state:st.label,state_fit:fit};
    console.log('  ' + st.label + ' → ' + ctx.ruleMealAnalysis(meal, st.label));
  }
})();
