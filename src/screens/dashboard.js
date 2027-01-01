import {el,card,field,amountInput,icon,button} from '../components/ui.js';
import {money,parseMoney,summarize,forecast,targetCapital,reserve,monthKey} from '../finance/model.js';
import {allocationChart,trendChart} from '../charts/charts.js';
const formatPct=v=>new Intl.NumberFormat('ru-RU',{maximumFractionDigits:3}).format(v)+'%';
const moneyText=v=>money(v);
function metric(label,value,description){return el('div',{class:'metric'},el('span',{class:'muted small'},label),el('strong',{class:'money'},value),description?el('span',{class:'hint'},description):null);}
export function renderDashboard(state,ctx){
 let current=state;
 const month=new Intl.DateTimeFormat('ru-RU',{month:'long',year:'numeric'}).format(new Date());
 const pct=el('input',{type:'range',min:0,max:100,step:.01,value:state.settings.income?state.settings.savings/state.settings.income*100:0,'aria-label':'Процент накоплений'});
 const income=amountInput(state.settings.income),saving=amountInput(state.settings.savings);
 income.setAttribute('aria-label','Ежемесячный доход');saving.setAttribute('aria-label','Сумма накоплений');
 const amount=el('div',{class:'hero-value money'}),badge=el('span',{class:'percent-badge'}),sub=el('p',{class:'muted small'}),balance=el('div',{class:'hero-metrics'}),allocation=el('div'),prediction=el('div'),actual=el('div',{class:'matrix'}),capitalValue=el('div',{class:'result-value money'}),reserveValue=el('div',{class:'result-value money'});
 const essential=el('input',{class:'input',type:'number',inputMode:'decimal',min:0,max:100,step:.01,value:state.settings.essentialPct,'aria-label':'Доля обязательных расходов'});
 const personal=el('input',{class:'input',type:'number',inputMode:'decimal',min:0,max:100,step:.01,value:state.settings.personalPct,'aria-label':'Доля личных расходов'});
 const passive=amountInput(state.settings.passive); passive.setAttribute('aria-label','Пассивный доход');
 const yieldInput=el('input',{class:'input',type:'number',min:.01,max:100,step:.01,inputMode:'decimal',value:state.settings.yieldPct,'aria-label':'Годовая доходность'});
 const reserveMonths=el('input',{class:'input',type:'number',min:0,max:120,step:1,value:state.settings.reserveMonths,'aria-label':'Месяцы резерва'});
 const basis=el('select',{class:'select','aria-label':'Основа резерва'},el('option',{value:'income'},'Полный доход'),el('option',{value:'essential'},'Обязательные расходы'));basis.value=state.settings.reserveBasis;
 function draw(){
    const s=current.settings,summary=summarize(current,monthKey(new Date()));
    amount.textContent=moneyText(s.savings);badge.textContent=formatPct(s.income?100*s.savings/s.income:0);
    pct.value=s.income?100*s.savings/s.income:0;pct.style.setProperty('--pct',pct.value+'%');
    sub.textContent='Годовой план: '+moneyText(s.savings*12);
    balance.replaceChildren(metric('Доход',moneyText(s.income)),metric('На расходы',moneyText(s.income-s.savings)));
    allocation.replaceChildren(allocationChart([{label:'Обязательные',amount:summary.plannedEssential},{label:'Личные',amount:summary.plannedPersonal},{label:'Накопления',amount:s.savings}]));
    actual.replaceChildren(metric('Доступный баланс',moneyText(summary.available),'Фактически, без выделенного резерва'),metric('Накоплено',moneyText(summary.savings),'Фактические отчисления'),metric('Доходы месяца',moneyText(summary.monthlyIncome)),metric('Расходы месяца',moneyText(summary.monthlyExpenses)));
    const points=forecast(current,12);prediction.replaceChildren(el('p',{class:'section-subtitle'},'Через 12 месяцев'),el('div',{class:'result-value money'},moneyText(points.at(-1)?.capital??0)),trendChart(points));
    const target=targetCapital(s.passive,s.yieldPct);capitalValue.textContent=target===null?'Нет конечного расчёта':moneyText(target);
    reserveValue.textContent=moneyText(reserve(s.reserveBasis==='income'?s.income:summary.plannedEssential,s.reserveMonths));
 }
 function update(fn){try{const result=ctx.mutate(fn,false);if(result)current=result;draw();return true;}catch(e){ctx.notify(e.message||String(e));return false;}}
 function bind(input,fn,reset){input.addEventListener('change',()=>{try{update(d=>fn(d.settings))||reset?.();}catch(e){ctx.notify(e.message);reset?.();}});}
 bind(income,s=>{const x=parseMoney(income.value);const ratio=s.income?s.savings/s.income:.2;s.income=x;s.savings=Math.min(x,Math.round(x*ratio));if(!s.salary.length)s.salary=[{day:5,amount:0},{day:20,amount:0}];const prev=s.salary.reduce((sum,p)=>sum+p.amount,0);let left=x;s.salary.forEach((p,i)=>{p.amount=i===s.salary.length-1?left:prev?Number(BigInt(x)*BigInt(p.amount)/BigInt(prev)):Math.floor(x/s.salary.length);left-=p.amount;});},()=>income.value=current.settings.income/100);
 income.addEventListener('change',()=>saving.value=current.settings.savings/100);
 bind(saving,s=>{const x=parseMoney(saving.value);if(x>s.income)throw new Error('Накопления не могут превышать доход');s.savings=x;},()=>saving.value=current.settings.savings/100);
 pct.addEventListener('input',()=>{const v=Number(pct.value);if(update(d=>{d.settings.savings=Math.round(d.settings.income*v/100);}))saving.value=current.settings.savings/100;});
 const ratioSet=(key,other,input,otherInput)=>bind(input,s=>{const v=input.valueAsNumber;if(!Number.isFinite(v)||v<0||v>100)throw new Error('Введите число от 0 до 100');/* Both editable weights are normalized over the budget remainder. */s[key]=v;},()=>input.value=current.settings[key]);
 ratioSet('essentialPct','personalPct',essential,personal);ratioSet('personalPct','essentialPct',personal,essential);
 essential.addEventListener('change',()=>personal.value=current.settings.personalPct);personal.addEventListener('change',()=>essential.value=current.settings.essentialPct);
 bind(passive,s=>s.passive=parseMoney(passive.value),()=>passive.value=current.settings.passive/100);
 bind(yieldInput,s=>{if(!Number.isFinite(yieldInput.valueAsNumber)||yieldInput.valueAsNumber<=0||yieldInput.valueAsNumber>100)throw new Error('Доходность должна быть больше 0 и не выше 100%');s.yieldPct=yieldInput.valueAsNumber;},()=>yieldInput.value=current.settings.yieldPct);
 bind(reserveMonths,s=>{if(!Number.isInteger(reserveMonths.valueAsNumber)||reserveMonths.valueAsNumber<0||reserveMonths.valueAsNumber>120)throw new Error('Допустимо 0–120 месяцев');s.reserveMonths=reserveMonths.valueAsNumber;},()=>reserveMonths.value=current.settings.reserveMonths);
 bind(basis,s=>s.reserveBasis=basis.value,()=>basis.value=current.settings.reserveBasis);
 draw();
 return el('div',{class:'screen dashboard'},el('div',{class:'page-heading'},el('p',{class:'eyebrow'},month.toUpperCase()),el('h1',{},'Обзор бюджета'),el('p',{class:'muted'},'Планируй сегодня. Накапливай каждый месяц.')),
  el('section',{class:'panel hero'},el('div',{class:'row'},el('span',{class:'eyebrow'},'ПЛАНОВЫЕ НАКОПЛЕНИЯ'),badge),amount,sub,pct,balance,
    el('div',{class:'field-grid'},field('Доход, ₴',income),field('Накопления, ₴',saving))),
  el('div',{class:'section-title'},el('h2',{},'Факт'),el('span',{class:'pill'},'Из истории')),card(actual),
  el('div',{class:'section-title'},el('h2',{},'Распределение'),el('span',{class:'pill'},'План')),card(allocation,el('div',{class:'field-grid'},field('Обязательные, вес %',essential),field('Личные, вес %',personal)),el('p',{class:'hint'},'Доля оставшихся после накоплений средств. Начальное соотношение 50:30; суммы всегда совпадают с доходом.')),
  el('div',{class:'section-title'},el('h2',{},'Прогноз накоплений'),el('span',{class:'pill'},'12 месяцев')),card(prediction),
  el('div',{class:'section-title'},el('h2',{},'Финансовая свобода')),card(el('div',{class:'row'},icon('target'),el('span',{class:'muted'},'Целевой капитал')),capitalValue,el('div',{class:'field-grid'},field('Пассивный доход / мес., ₴',passive),field('Доходность, % / год',yieldInput)),el('p',{class:'hint'},'Расчёт: доход × 12 / годовая доходность. Математический прогноз, не гарантия доходности.')),
  el('div',{class:'section-title'},el('h2',{},'Финансовая подушка')),card(el('div',{class:'row'},icon('shield'),el('span',{class:'muted'},'Размер резерва')),reserveValue,el('div',{class:'field-grid'},field('Месяцев',reserveMonths),field('Основа расчёта',basis))));
}
