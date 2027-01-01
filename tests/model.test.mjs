import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultState, validateState, parseMoney, money, summarize, targetCapital, reserve,
  forecast, goalProgress, dateKey, monthKey, id } from '../src/finance/model.js';
import { STORAGE_KEY, exportJSON, importJSON, loadState, saveState, resetState } from '../src/storage/store.js';

function fixture() {
  const s = defaultState();
  Object.assign(s.settings, {
    income: 25_000_00, savings: 7_500_00, essentialPct: 50, personalPct: 25,
    passive: 15_000_00, yieldPct: 8, reserveMonths: 4, opening: 200_00,
    salary: [{day: 3, amount: 12_000_00},{day: 18, amount: 13_000_00}],
  });
  s.goals = [
    {id:'a',name:'Тестовая цель A',target:15_000_00,created:'2026-11-01',deadline:'2027-04-30'},
    {id:'b',name:'Тестовая цель B',target:6_000_00,created:'2026-11-01',deadline:''},
  ];
  s.transactions = [
    {id:'x1',type:'income',amount:10_000_00,date:'2026-12-01',note:'Тест',goalId:null},
    {id:'x2',type:'expense',amount:4_000_00,date:'2026-12-02',note:'Тест',goalId:null},
    {id:'x3',type:'saving',amount:2_000_00,date:'2026-12-03',note:'Тест',goalId:'a'},
    {id:'x4',type:'income',amount:5_000_00,date:'2027-01-01',note:'Тест',goalId:null},
    {id:'x5',type:'expense',amount:2_000_00,date:'2027-01-02',note:'Тест',goalId:null},
    {id:'x6',type:'saving',amount:1_000_00,date:'2027-01-03',note:'Тест',goalId:'b'},
    {id:'x7',type:'saving',amount:500_00,date:'2027-01-04',note:'Тест',goalId:null},
  ];
  return validateState(s);
}

test('Money parsing EUR-style comma, decimal points and grouping are exact', () => {
  for (const [input, expected] of [['0',0],['0.01',1],['0,09',9],['001,50',150],['1234.56',123456],['1 234,56',123456],['1\u00a0234',123400],['1\u202f234,5',123450],['10000000000',1e12]]) {
    assert.equal(parseMoney(input), expected);
  }
  assert.match(money(0), /0/);
  assert.match(money(-1), /[-−].*01/);
  assert.match(money(Number.MAX_SAFE_INTEGER), /,91\s₴$/u);
});

test('Reject negative, dangerous, ambiguous, excessive and nonnumeric amounts', () => {
  for (const val of ['','-0','-10','NaN','Infinity','12.345','1e3','0x12','4,2,3','1234,','1234.','1 23','12 34,56','10000000000.01','x'.repeat(1000),null,undefined,{},Infinity,NaN]) {
    assert.throws(() => parseMoney(val), Error);
  }
});

test('Target capital and reserves (positive, zero and invalid boundaries)', () => {
  assert.equal(targetCapital(900_00, 10), 108000_00);
  assert.equal(targetCapital(800_00, 8), 120000_00);
  assert.equal(targetCapital(1, 7.7), 156);
  assert.equal(targetCapital(0, 10), 0);
  assert.equal(targetCapital(1_00, 0), null);
  assert.equal(targetCapital(1e12, 1e-12), null);
  assert.equal(reserve(900_00, 4), 3600_00);
  assert.equal(reserve(0, 0), 0);
  assert.throws(() => targetCapital(-1, 10));
  assert.throws(() => targetCapital(500, -1));
  assert.throws(() => reserve(1, -1));
  assert.throws(() => reserve(1, 1.5));
});

test('Zero profile is unpersonalized and valid; no NaN ratios', () => {
  const state = defaultState();
  assert.deepEqual(validateState(state), state);
  const totals = summarize(state, '2027-01');
  assert.equal(totals.savingsPct, 0);
  assert.equal(totals.plannedIncome,0);
  assert.equal(totals.balance,0);
  assert.equal(totals.capital,0);
});

test('Budget conservation, desired 50/30/20 ratio and exact cent split', () => {
  const state = defaultState();
  state.settings.income = 10000;
  state.settings.savings = 2000;
  let result = summarize(state, '2027-01');
  assert.equal(result.plannedEssential, 5000);
  assert.equal(result.plannedPersonal, 3000);
  assert.equal(result.savingsPct,20);
  for (let saving = 0; saving <= 10001; saving++) {
    state.settings.income = 10001;
    state.settings.savings = saving;
    result = summarize(state, '2027-01');
    assert.equal(result.plannedEssential + result.plannedPersonal + result.plannedSavings, 10001);
    assert.equal(result.plannedAvailable, 10001-saving);
  }
  state.settings.reserveBasis = 'essential';
  state.settings.savings = 1;
  result = summarize(state, '2027-01');
  assert.equal(result.reserve, result.plannedEssential * state.settings.reserveMonths);
});

test('Transaction and goal allocation: savings do not inflate total funds', () => {
  const state = fixture();
  const dec = summarize(state, '2026-12');
  assert.equal(dec.balance, 6200_00);
  assert.equal(dec.available, 4200_00);
  const jan = summarize(state, '2027-01');
  assert.equal(jan.income, 15000_00);
  assert.equal(jan.expenses, 6000_00);
  assert.equal(jan.monthlyIncome, 5000_00);
  assert.equal(jan.monthlyExpenses, 2000_00);
  assert.equal(jan.monthlySavings, 1500_00);
  assert.equal(jan.balance, 9200_00);
  assert.equal(jan.savings, 3500_00);
  assert.equal(jan.goalAllocated,3000_00);
  assert.equal(jan.unallocatedSavings,500_00);
  assert.equal(jan.available,5700_00);
  assert.equal(jan.actualCapital,3700_00);
  assert.equal(jan.available + jan.allocated, jan.balance);
  assert.equal(jan.salaryTotal,25_000_00);
  assert.equal(jan.annualSavings,90_000_00);
});

test('Tx edits/deletion and goal deletion recompute all accounting', () => {
  const state = fixture();
  state.transactions.find(t => t.id === 'x5').amount = 100_00;
  assert.equal(summarize(state, '2027-01').balance,11100_00);
  state.transactions = state.transactions.filter(t => t.id !== 'x4');
  assert.equal(summarize(state, '2027-01').balance,6100_00);
  state.goals = state.goals.filter(g=>g.id!=='b');
  for (const t of state.transactions) if (t.goalId==='b') t.goalId=null;
  const validated = validateState(state);
  assert.equal(summarize(validated, '2027-01').goalAllocated,2000_00);
  assert.equal(summarize(validated, '2027-01').unallocatedSavings,1500_00);
  assert.equal(summarize(validated, '2027-01').balance,6100_00);
  // Removing income can expose a real shortfall, never an extra fabricated balance.
  validated.transactions = validated.transactions.filter(t => t.type!=='income');
  const shortfall = summarize(validateState(validated),'2027-01');
  assert.ok(shortfall.balance<0);
  assert.ok(shortfall.available<0);
  assert.equal(shortfall.available+shortfall.allocated,shortfall.balance);
});

test('Forecast crosses month/year without adding forecast to actual transactions', () => {
  const state = fixture();
  const before = JSON.stringify(state);
  const projection = forecast(state,12,'2026-12-31');
  assert.equal(projection.length,12);
  assert.equal(projection[0].month,'2027-01');
  assert.equal(projection[11].month,'2027-12');
  assert.equal(projection[0].capital,9700_00);
  assert.equal(projection[11].capital,92200_00);
  assert.equal(projection[11].cumulativePlan,90000_00);
  assert.equal(JSON.stringify(state),before);
  assert.equal(forecast(defaultState(),0,'2027-03-31').length,0);
});

test('Goal projection shares one monthly budget and handles deadlines/month end', () => {
  const state = fixture();
  const a = goalProgress(state.goals[0],state,'2027-01-31');
  const b = goalProgress(state.goals[1],state,'2027-01-31');
  assert.equal(a.saved,2000_00);
  assert.equal(b.saved,1000_00);
  assert.equal(a.remaining,13000_00);
  assert.equal(a.monthlyNeeded,Math.ceil(13000_00/3));
  assert.equal(b.monthlyNeeded,null);
  assert.equal(a.estimatedDate,'2027-04-30');
  assert.equal(b.estimatedDate,'2027-03-31');
  assert.ok(a.percent>13 && a.percent<14);
  state.settings.savings=0;
  assert.equal(goalProgress(state.goals[0],state,'2027-01-31').estimatedDate,null);
  state.transactions.push({id:'x8',type:'saving',amount:15000_00,date:'2027-01-06',note:'Тест',goalId:'a'});
  const done = goalProgress(state.goals[0],validateState(state),'2027-01-31');
  assert.equal(done.remaining,0);
  assert.equal(done.percent,100);
  assert.equal(done.monthlyNeeded,0);
});

test('Validation rejects malformed schema, bad dates, broken references and duplicate ids', () => {
  const mutants = [
    s=>s.schema=2, s=>s.settings.income=-1, s=>s.settings.income=0,
    s=>s.settings.savings=1e15, s=>s.settings.essentialPct=-1, s=>s.settings.reserveBasis='other',
    s=>s.settings.salary[0].day=32, s=>s.settings.reserveMonths=.5, s=>s.settings.yieldPct=Infinity,
    s=>s.transactions[0].date='2027-02-29', s=>s.transactions[0].date='2027-2-3',
    s=>s.transactions[0].amount=1.5, s=>s.transactions[0].amount=0,
    s=>s.transactions[0].goalId='a', s=>s.transactions[2].goalId='does-not-exist',
    s=>s.transactions[0].type='random', s=>s.transactions[0].id=s.transactions[1].id,
    s=>s.goals[0].id=s.goals[1].id, s=>s.goals[0].target=0, s=>s.goals[0].deadline='2026-01-01',
  ];
  for(const mutate of mutants) {
    const state=fixture(); mutate(state); assert.throws(()=>validateState(state));
  }
  assert.equal(dateKey('2028-02-29'),'2028-02-29');
  assert.equal(monthKey('2026-12-31'),'2026-12');
  assert.throws(()=>dateKey('2027-02-29'));
  assert.throws(()=>summarize(defaultState(),'2027-13'));
  assert.notEqual(id(),id());
  const s = fixture(); s.goals[0].deadline=null; assert.equal(validateState(s).goals[0].deadline,'');
});

test('Versioned storage persists across loads, import/export exact and isolated reset', () => {
  const records = new Map([['other-app', 'keep']]);
  const storage = {
    getItem: key=>records.get(key)??null,
    setItem: (key,value)=>records.set(key,value),
  };
  assert.deepEqual(loadState(storage),defaultState());
  const s = fixture();
  assert.deepEqual(saveState(s,storage),s);
  const json = exportJSON(s);
  assert.deepEqual(importJSON(json),s);
  assert.deepEqual(importJSON('\uFEFF'+json),s);
  assert.deepEqual(loadState(storage),s);
  assert.equal(records.get('other-app'),'keep');
  assert.throws(()=> importJSON('{'));
  assert.throws(()=> importJSON('null'));
  assert.throws(()=> importJSON('{"schema":999}'));
  const corrupt = '{"schema":7}'; records.set(STORAGE_KEY, corrupt);
  assert.throws(()=>loadState(storage));
  assert.equal(records.get(STORAGE_KEY),corrupt);
  const before = new Map(records);
  const invalid=fixture(); invalid.settings.savings=-4;
  assert.throws(()=>saveState(invalid,storage));
  assert.deepEqual(records,before);
  assert.throws(()=>saveState(s,{setItem(){throw new Error('Disk full');}}));
  assert.deepEqual(resetState(storage),defaultState());
  assert.deepEqual(loadState(storage),defaultState());
  assert.equal(records.get('other-app'),'keep');
});
