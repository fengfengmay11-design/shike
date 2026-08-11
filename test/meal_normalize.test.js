// 回归测试：出口一致性校正（根治"两张皮"）
// 从真实的 index.html 抽取 normalizeMeal / normalizeMeals，验证任意污染场景都能被校正。
// 运行：node test/meal_normalize.test.js
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const HTML = path.join(__dirname, '..', 'index.html');

const html = fs.readFileSync(HTML, 'utf8');
const start = html.indexOf('var FLAVOR_SHORT');
const marker = html.indexOf('function normalizeMeals(arr)');
if (start < 0 || marker < 0) { console.error('❌ 未找到 normalizeMeal 定义'); process.exit(1); }
let i = html.indexOf('{', marker), depth = 0, end = -1;
for (; i < html.length; i++) {
  if (html[i] === '{') depth++;
  else if (html[i] === '}') { depth--; if (depth === 0) { end = i + 1; break; } }
}
const code = html.slice(start, end);
const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(code + '\nthis.normalizeMeal=normalizeMeal;this.normalizeMeals=normalizeMeals;', sandbox);

let fail = 0;
function assert(cond, msg) {
  if (cond) console.log('  ✅ ' + msg);
  else { console.log('  ❌ ' + msg); fail++; }
}

console.log('【1】用户截图场景：蒸饺 + 川味/糙米饭/酸辣土豆丝（最严重两张皮）');
let m1 = { dishName: '蒸饺', cuisine: '川味', staple: { name: '糙米饭', kcal: 200 },
           dishes: [{ name: '酸辣土豆丝', kcal: 300 }], totalKcal: 500, mealType: 'breakfast' };
sandbox.normalizeMeal(m1);
assert(m1.dishes[0].name === '蒸饺', '详情主菜名 == 卡片标题（蒸饺）');
assert(m1.cuisine === '食堂菜', '风味缩写 cuisine 已转「食堂菜」');
assert(m1.dishesText.indexOf('蒸饺') >= 0, 'dishesText 由主菜名派生');

console.log('【2】粤式/家常/日式/西式/轻食 所有风味缩写都应被转');
['粤式', '家常', '日式', '西式', '轻食', '湘', '鲁'].forEach(function (c) {
  let m = { dishName: '番茄炒蛋', cuisine: c, totalKcal: 500 };
  sandbox.normalizeMeal(m);
  assert(m.cuisine === '食堂菜', '「' + c + '」→ 食堂菜');
});

console.log('【3】正常餐（食堂菜+主菜同源）不被破坏');
let m2 = { dishName: '肉夹馍', cuisine: '食堂菜', staple: { name: '米饭', kcal: 200 },
           dishes: [{ name: '肉夹馍', kcal: 300 }], totalKcal: 500, mealType: 'lunch' };
sandbox.normalizeMeal(m2);
assert(m2.cuisine === '食堂菜' && m2.dishes[0].name === '肉夹馍', '正常餐保持正确');

console.log('【4】缺字段边界（无 staple / 无 dishes）自动补全');
let m3 = { dishName: '豆浆', totalKcal: 280, mealType: 'breakfast' };
sandbox.normalizeMeal(m3);
assert(m3.staple && typeof m3.staple === 'object', 'staple 被补全');
assert(m3.dishes[0].name === '豆浆', 'dishes 由 dishName 派生');
assert(m3.cuisine === '食堂菜', 'cuisine 被补全');

console.log('【5】无名称meal 安全返回不报错');
let m4 = { cuisine: '川', totalKcal: 500 };
sandbox.normalizeMeal(m4);
assert(true, '无 dishName 的 meal 不抛异常');

console.log('【6】normalizeMeals 批量处理数组');
let arr = [{ dishName: 'A', cuisine: '川味', totalKcal: 400 },
           { dishName: 'B', cuisine: '粤式', totalKcal: 400 }];
sandbox.normalizeMeals(arr);
assert(arr[0].cuisine === '食堂菜' && arr[1].cuisine === '食堂菜', '批量校正所有元素');

console.log(fail === 0 ? '\n✅ 全部通过：出口一致性校正已根治两张皮' : '\n❌ 有 ' + fail + ' 项失败');
process.exit(fail === 0 ? 0 : 1);
