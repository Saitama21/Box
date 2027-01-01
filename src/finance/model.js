/**
 * CAPITAL, finance model v1. Monetary amounts are integer kopecks.
 * Actual cash, earmarked savings and planning assumptions are deliberately distinct.
 */
const MAX_MINOR = 1_000_000_000_000; // 10 billion UAH per entry
const MAX_ROWS = 20_000;
const MAX_GOALS = 500;
const EMPTY_SCHEMA = 1;
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const fail = message => { throw new Error(message); };

export function dateKey(date = new Date()) {
  if (typeof date === 'string') return validDate(date) ? date : fail('Некорректная дата');
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) fail('Некорректная дата');
  const year = String(date.getFullYear()).padStart(4, '0');
  const md = [date.getMonth() + 1, date.getDate()].map(x => String(x).padStart(2, '0'));
  return [year, ...md].join('-');
}
export function monthKey(date = new Date()) { return dateKey(date).slice(0, 7); }
function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value + 'T00:00:00Z');
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value && value.slice(0, 4) !== '0000';
}
function validMonth(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}$/.test(value) && validDate(value + '-01');
}
function addMonths(date, n) {
  const source = new Date(date + 'T00:00:00Z');
  const day = source.getUTCDate();
  source.setUTCDate(1);
  source.setUTCMonth(source.getUTCMonth() + n);
  const end = new Date(source);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  source.setUTCDate(Math.min(day, end.getUTCDate()));
  return source.toISOString().slice(0, 10);
}
export function id() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  if (!globalThis.crypto?.getRandomValues) fail('Генератор идентификаторов недоступен');
  return Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), x => x.toString(16).padStart(2, '0')).join('');
}
function text(value, label, max, required = false) {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) fail('Некорректное поле: ' + label);
  return value;
}
function numeric(value, label, min, max, integer = false) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isSafeInteger(value))) fail('Некорректное поле: ' + label);
  return value;
}
function amount(value, label = 'сумма', positive = false) {
  return numeric(value, label, positive ? 1 : 0, MAX_MINOR, true);
}
function safeAdd(a, b) {
  const sum = a + b;
  if (!Number.isSafeInteger(sum)) fail('Слишком большая итоговая сумма');
  return sum;
}
function sumAmounts(rows) {
  return rows.reduce((total, row) => safeAdd(total, row.amount), 0);
}
export function parseMoney(input) {
  if (typeof input !== 'string' && typeof input !== 'number') fail('Введите сумму в гривнах');
  const val = String(input).trim();
  if (val.length > 40) fail('Сумма превышает допустимый предел');
  // Thousands spacing is permitted only between complete groups of three.
  const pattern = /^(?:\d+|\d{1,3}(?:[ \u00A0\u202F]\d{3})+)(?:[.,]\d{1,2})?$/u;
  if (!pattern.test(val)) fail('Введите неотрицательную сумму, не более двух знаков после запятой');
  const [whole, fractional = ''] = val.replace(/[ \u00A0\u202F]/g, '').replace(',', '.').split('.');
  const minor = BigInt(whole) * 100n + BigInt(fractional.padEnd(2, '0') || '0');
  if (minor > BigInt(MAX_MINOR)) fail('Сумма превышает допустимый предел');
  return Number(minor);
}
export function money(minor) {
  if (!Number.isSafeInteger(minor)) fail('Некорректная денежная сумма');
  const magnitude = BigInt(Math.abs(minor));
  const whole = String(magnitude / 100n).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
  const fractional = magnitude % 100n;
  // Dividing a very large minor-unit number by 100 in floating point can
  // round away kopecks. Format the integer and fractional parts separately.
  return (minor < 0 ? '−' : '') + whole + (fractional ? ',' + String(fractional).padStart(2, '0') : '') + '\u00a0₴';
}
export function defaultState() {
  return {
    schema: EMPTY_SCHEMA,
    settings: {
      income: 0, savings: 0, essentialPct: 50, personalPct: 30,
      passive: 0, yieldPct: 10, reserveMonths: 6,
      reserveBasis: 'income', salary: [{day: 5, amount: 0}, {day: 20, amount: 0}],
      opening: 0,
    },
    goals: [],
    transactions: [],
  };
}
export function validateState(raw) {
  if (!isObject(raw) || raw.schema !== EMPTY_SCHEMA) fail('Неподдерживаемая версия данных');
  const s = raw.settings;
  if (!isObject(s)) fail('Настройки отсутствуют');
  const income = amount(s.income, 'доход');
  const savings = amount(s.savings, 'план накоплений');
  if (savings > income) fail('План накоплений не может превышать доход');
  const essentialPct = numeric(s.essentialPct, 'обязательные расходы (%)', 0, 100);
  const personalPct = numeric(s.personalPct, 'личные расходы (%)', 0, 100);
  if (s.reserveBasis !== 'income' && s.reserveBasis !== 'essential') fail('Некорректная база финансовой подушки');
  if (!Array.isArray(s.salary) || s.salary.length > 31) fail('Некорректный график выплат');
  const salary = s.salary.map(row => {
    if (!isObject(row)) fail('Некорректная выплата');
    return {day: numeric(row.day, 'день выплаты', 1, 31, true), amount: amount(row.amount, 'сумма выплаты')};
  });
  const settings = {
    income, savings, essentialPct, personalPct,
    passive: amount(s.passive, 'пассивный доход'),
    yieldPct: numeric(s.yieldPct, 'годовая доходность (%)', 0, 1000),
    reserveMonths: numeric(s.reserveMonths, 'месяцы резерва', 0, 120, true),
    reserveBasis: s.reserveBasis, salary,
    opening: amount(s.opening, 'начальный остаток'),
  };
  if (!Array.isArray(raw.goals) || raw.goals.length > MAX_GOALS) fail('Некорректный список целей');
  const goalIds = new Set();
  const goals = raw.goals.map(g => {
    if (!isObject(g)) fail('Некорректная цель');
    const key = text(g.id, 'идентификатор цели', 100, true);
    if (goalIds.has(key)) fail('Повторяющийся идентификатор цели');
    goalIds.add(key);
    if (!validDate(g.created)) fail('Некорректная дата создания цели');
    const deadline = g.deadline === null || g.deadline === undefined || g.deadline === '' ? '' : g.deadline;
    if (deadline !== '' && (!validDate(deadline) || deadline < g.created)) fail('Некорректный срок цели');
    return {id: key, name: text(g.name, 'название цели', 200, true).trim(),
      target: amount(g.target, 'сумма цели', true), created: g.created, deadline};
  });
  if (!Array.isArray(raw.transactions) || raw.transactions.length > MAX_ROWS) fail('Некорректная история операций');
  const txIds = new Set();
  const transactions = raw.transactions.map(t => {
    if (!isObject(t)) fail('Некорректная операция');
    const key = text(t.id, 'идентификатор операции', 100, true);
    if (txIds.has(key)) fail('Повторяющийся идентификатор операции');
    txIds.add(key);
    if (!['income', 'expense', 'saving'].includes(t.type)) fail('Неизвестный вид операции');
    if (!validDate(t.date)) fail('Некорректная дата операции');
    const goalId = t.goalId === null || t.goalId === '' || t.goalId === undefined ? null : text(t.goalId, 'идентификатор цели', 100, true);
    if (goalId !== null && (t.type !== 'saving' || !goalIds.has(goalId))) fail('Операция ссылается на неизвестную цель');
    return {id: key, type: t.type, amount: amount(t.amount, 'сумма операции', true),
      date: t.date, note: text(t.note, 'комментарий', 500), goalId};
  });
  // Every cumulative total, including a negative balance, remains a safe integer.
  const allPositive = sumAmounts(transactions);
  safeAdd(safeAdd(allPositive, settings.opening), MAX_MINOR * 120);
  return {schema: EMPTY_SCHEMA, settings, goals, transactions};
}
// Decimal user percentages are represented as exact rational values for rounding.
function rational(value) {
  const [decimal, exp = '0'] = String(value).toLowerCase().split('e');
  const [whole, fraction = ''] = decimal.split('.');
  const power = Number(exp) - fraction.length;
  const digits = BigInt(whole + fraction);
  return power >= 0 ? [digits * 10n ** BigInt(power), 1n] : [digits, 10n ** BigInt(-power)];
}
function roundRatio(numerator, denominator) {
  return (2n * numerator + denominator) / (2n * denominator);
}
export function targetCapital(monthlyMinor, annualYieldPercent) {
  amount(monthlyMinor, 'желаемый пассивный доход');
  numeric(annualYieldPercent, 'годовая доходность', 0, 1000);
  // A zero return rate is not a finite capital requirement.
  if (annualYieldPercent === 0) return null;
  const [rate, divisor] = rational(annualYieldPercent);
  const value = roundRatio(BigInt(monthlyMinor) * 1200n * divisor, rate);
  return value <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(value) : null;
}
export function reserve(monthlyMinor, months) {
  amount(monthlyMinor, 'месячная база резерва');
  numeric(months, 'месяцы резерва', 0, 120, true);
  return monthlyMinor * months;
}
function budget(s) {
  const remaining = s.income - s.savings;
  const [eNum, eDen] = rational(s.essentialPct);
  const [pNum, pDen] = rational(s.personalPct);
  const a = eNum * pDen, b = pNum * eDen;
  const essential = Number(a + b > 0n
    ? roundRatio(BigInt(remaining) * a, a + b)
    : roundRatio(BigInt(remaining) * 5n, 8n));
  const personal = remaining - essential; // exact conservation down to one kopeck
  return {essential, personal, remaining, savingsPct: s.income ? s.savings / s.income * 100 : 0};
}
export function summarize(state, month = monthKey()) {
  if (!validMonth(month)) fail('Некорректный месяц');
  const {settings: s, transactions} = state;
  const through = transactions.filter(t => t.date.slice(0, 7) <= month);
  const current = through.filter(t => t.date.startsWith(month + '-'));
  const byType = (rows, type) => sumAmounts(rows.filter(t => t.type === type));
  const income = byType(through, 'income'), expenses = byType(through, 'expense'), savings = byType(through, 'saving');
  const monthlyIncome = byType(current, 'income'), monthlyExpenses = byType(current, 'expense'), monthlySavings = byType(current, 'saving');
  const balance = safeAdd(safeAdd(s.opening, income), -expenses);
  const allocated = savings;
  const goalAllocated = sumAmounts(through.filter(t => t.type === 'saving' && t.goalId !== null));
  const plan = budget(s);
  return {
    month, income, expenses, savings, opening: s.opening, balance,
    available: balance - allocated, allocated, goalAllocated,
    unallocatedSavings: savings - goalAllocated,
    monthlyIncome, monthlyExpenses, monthlySavings,
    monthlyBalance: monthlyIncome - monthlyExpenses,
    monthlyAvailable: monthlyIncome - monthlyExpenses - monthlySavings,
    plannedIncome: s.income, plannedSavings: s.savings, plannedEssential: plan.essential,
    plannedPersonal: plan.personal, plannedAvailable: plan.remaining, savingsPct: plan.savingsPct,
    capital: targetCapital(s.passive, s.yieldPct), reserve: reserve(s.reserveBasis === 'income' ? s.income : plan.essential, s.reserveMonths),
    actualCapital: safeAdd(s.opening, savings), annualSavings: s.savings * 12,
    salaryTotal: sumAmounts(s.salary),
    // Readable aliases for renderers.
    totalIncome: income, totalExpenses: expenses, totalSavings: savings,
    actualBalance: balance, actualAvailable: balance - allocated, targetCapital: targetCapital(s.passive, s.yieldPct),
    savingsPercent: plan.savingsPct, plannedExpenses: plan.remaining,
  };
}
function savingsThroughDate(state, asOf) {
  return sumAmounts(state.transactions.filter(t => t.type === 'saving' && t.date <= asOf));
}
export function forecast(state, months = 12, now = new Date()) {
  numeric(months, 'длина прогноза', 0, 120, true);
  const from = dateKey(now);
  const actual = safeAdd(state.settings.opening, savingsThroughDate(state, from));
  const s = state.settings;
  return Array.from({length: months}, (_, i) => {
    const n = i + 1, month = addMonths(from.slice(0, 7) + '-01', n).slice(0, 7);
    const capital = safeAdd(actual, s.savings * n);
    return {month, savings: s.savings, plannedSavings: s.savings, projectedSavings: capital,
      capital, balance: capital, cumulativePlan: s.savings * n,
      plannedIncome: s.income, plannedExpenses: s.income - s.savings};
  });
}
function goalAllocations(state, asOf) {
  const amounts = new Map();
  for (const t of state.transactions) {
    if (t.type === 'saving' && t.goalId !== null && t.date <= asOf) amounts.set(t.goalId, safeAdd(amounts.get(t.goalId) || 0, t.amount));
  }
  return amounts;
}
function goalEstimates(state, asOf, allocations) {
  // Split a single monthly contribution across unfinished goals, never reuse
  // the same projected kopeck for multiple goals. Completed goals free their share.
  const result = new Map();
  let pending = state.goals.map(g => ({id: g.id, left: Math.max(0, g.target - (allocations.get(g.id) || 0))}));
  for (const g of pending) if (!g.left) result.set(g.id, asOf);
  pending = pending.filter(g => g.left > 0);
  const saving = state.settings.savings;
  if (saving <= 0) return result;
  for (let month = 1; pending.length && month <= 1200; month++) {
    let funds = saving;
    // Allocate in passes so a goal taking less than its share immediately frees funds.
    while (funds > 0 && pending.length) {
      const each = Math.floor(funds / pending.length), extra = funds % pending.length;
      let spent = 0;
      for (let i = 0; i < pending.length; i++) {
        const g = pending[i], payment = Math.min(g.left, each + (i < extra ? 1 : 0));
        g.left -= payment;
        spent += payment;
        if (!g.left) result.set(g.id, addMonths(asOf, month));
      }
      if (!spent) break;
      funds -= spent;
      pending = pending.filter(g => g.left > 0);
    }
  }
  return result;
}
const estimatesCache = new WeakMap();
function estimatedDates(state, asOf, allocations) {
  // Cache only during a render of the same immutable state. Mutable clients
  // should pass a freshly validated state after changing the data.
  const signature = JSON.stringify([asOf, state.settings.savings, state.goals.map(g => [g.id, g.target]), [...allocations]]);
  const old = estimatesCache.get(state);
  if (old?.signature === signature) return old.result;
  const result = goalEstimates(state, asOf, allocations);
  estimatesCache.set(state, {signature, result});
  return result;
}
export function goalProgress(goal, state, now = new Date()) {
  const asOf = dateKey(now);
  const allocations = goalAllocations(state, asOf);
  const saved = allocations.get(goal.id) || 0;
  const remaining = Math.max(0, goal.target - saved);
  const estimatedDate = estimatedDates(state, asOf, allocations).get(goal.id) || null;
  const percent = goal.target > 0 ? Math.min(100, saved / goal.target * 100) : 0;
  let monthlyNeeded = null;
  if (!remaining) monthlyNeeded = 0;
  else if (goal.deadline) {
    const [startYear, startMonth] = asOf.split('-').map(Number);
    const [endYear, endMonth] = goal.deadline.split('-').map(Number);
    let months = Math.max(0, (endYear - startYear) * 12 + endMonth - startMonth);
    if (months && addMonths(asOf, months) > goal.deadline) months--;
    monthlyNeeded = Math.ceil(remaining / Math.max(1, months));
  }
  return {saved, remaining, percent, estimatedDate, monthlyNeeded,
    accumulated: saved, progress: percent, forecastDate: estimatedDate, neededMonthly: monthlyNeeded};
}
