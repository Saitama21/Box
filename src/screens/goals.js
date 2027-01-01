import {el, card, field, button, amountInput, icon} from '../components/ui.js';
import {money, parseMoney, id, dateKey, goalProgress, summarize} from '../finance/model.js';

const textInput=(value='',placeholder='')=>{const n=el('input',{class:'input',type:'text',value,placeholder});n.value=value;return n;};
const dateInput=value=>{const n=el('input',{class:'input',type:'date'}); n.value=value||'';return n;};
const submitButton=label=>el('button',{class:'btn primary',type:'submit'},label);
function submit(form,ctx,fn){form.addEventListener('submit',e=>{e.preventDefault();try{fn();}catch(error){ctx.notify(error.message||'Не удалось сохранить');}});return form;}
function disclosure(title,content){return el('details',{class:'stack'},el('summary',{class:'btn'},title),content);}
function goalEditor(goal,ctx){
  const name=textInput(goal?.name||'','Например, путешествие'); name.required=true; name.maxLength=100;
  const target=amountInput(goal?.target||0);target.required=true;
  const deadline=dateInput(goal?.deadline||'');
  const form=el('form',{class:'stack'},field('Название цели',name),field('Целевая сумма, ₴',target),field('Желаемая дата (необязательно)',deadline),submitButton(goal?'Сохранить изменения':'Создать цель'));
  return submit(form,ctx,()=>{const n=name.value.trim();const t=parseMoney(target.value);if(!n||t<=0)throw new Error('Введите название и сумму больше нуля.');const d=deadline.value||'';ctx.mutate(s=>{if(goal){const g=s.goals.find(g=>g.id===goal.id);if(!g)throw new Error('Цель уже удалена.');Object.assign(g,{name:n,target:t,deadline:d});}else{s.goals.push({id:id(),name:n,target:t,created:dateKey(new Date()),deadline:d});}});ctx.notify('Цель сохранена');});
}
function topUp(goal,ctx){
  const amount=amountInput(0);amount.required=true;
  const form=el('form',{class:'stack'},field('Сумма пополнения, ₴',amount,'Средства переводятся из доступного остатка; общий капитал не увеличивается.'),submitButton('Пополнить цель'));
  return submit(form,ctx,()=>{const a=parseMoney(amount.value);if(a<=0)throw new Error('Введите положительную сумму.');ctx.mutate(s=>{if(!s.goals.some(g=>g.id===goal.id))throw new Error('Цель уже удалена.');s.transactions.push({id:id(),type:'saving',amount:a,date:dateKey(new Date()),note:'Пополнение цели',goalId:goal.id});});ctx.notify('Цель пополнена');});
}
const fmtDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)?d.split('-').reverse().join('.'):d||'Нет прогноза';
function goalCard(goal,state,ctx){
  const p=goalProgress(goal,state);const pct=Math.max(0,Math.min(100,Number(p.percent)||0));
  const ring=el('div',{class:'goal-ring',role:'img','aria-label':`${Math.round(pct)}% выполнено`},el('strong',{},`${Math.round(pct)}%`));ring.style.setProperty('--progress',`${pct}%`);ring.style.cssText+=`;width:68px;height:68px;flex:none;display:grid;place-items:center;border-radius:50%;background:radial-gradient(var(--surface,#181B21) 59%, transparent 60%),conic-gradient(var(--accent,#A8C7FF) 0 ${pct}%,var(--border,#303641) ${pct}% 100%);`;
  const remove=button('Удалить',()=>{if(!confirm(`Удалить цель «${goal.name}»? Накопления останутся в истории, но перестанут быть привязаны к цели.`))return;try{ctx.mutate(s=>{s.goals=s.goals.filter(g=>g.id!==goal.id);for(const tx of s.transactions)if(tx.goalId===goal.id)tx.goalId=null;});ctx.notify('Цель удалена');}catch(error){ctx.notify(error.message);}},'danger');
  const h=el('h3',{class:'section-title'},goal.name);
  const dates=el('div',{class:'stack'},el('p',{class:'muted'},'Осталось: ',money(p.remaining)),el('p',{class:'muted'},`Желаемая дата: ${goal.deadline?fmtDate(goal.deadline):'не задана'}`),el('p',{class:'muted'},`Прогноз: ${p.remaining<=0?'Достигнута':fmtDate(p.estimatedDate)}`),...(goal.deadline&&p.monthlyNeeded!=null?[el('p',{class:'muted'},`Нужно откладывать: ${money(p.monthlyNeeded)}/мес.`)]:[]));
  const progress=el('progress',{class:'progress',max:'100',value:String(pct),'aria-label':'Прогресс цели'});progress.value=pct;
  const details=el('div',{class:'stack'},el('div',{class:'row'},ring,el('div',{class:'stack',style:{flex:'1',gap:'4px'}},h,el('strong',{class:'money'},money(p.saved)),el('small',{class:'muted'},`из ${money(goal.target)}`))),progress,dates,disclosure('Пополнить',topUp(goal,ctx)),disclosure('Редактировать',goalEditor(goal,ctx)),remove);
  return card(details);
}
export function renderGoals(state,ctx){
  const all=state.goals;const total=all.reduce((a,g)=>a+g.target,0);const saved=all.reduce((a,g)=>a+goalProgress(g,state).saved,0);const available=summarize(state).available;
  return el('section',{class:'screen stack'},el('h1',{class:'section-title'},'Цели'),el('p',{class:'muted'},'Создавайте цели и распределяйте реальные накопления.'),card(el('div',{class:'row'},el('div',{},el('small',{class:'muted'},'Накоплено в целях'),el('div',{class:'result-value money'},money(saved))),el('span',{class:'pill'},`${all.length} ${all.length%100>=11&&all.length%100<=14?'целей':all.length%10===1?'цель':all.length%10>=2&&all.length%10<=4?'цели':'целей'}`)),el('p',{class:'muted'},`Всего планируется: ${money(total)}`),el('p',{class:'muted'},`Остаток свободных средств: ${money(available)}`),...(available<0?[el('p',{class:'muted'},'Недостаточно учтённых средств. Проверьте журнал доходов и расходов.')]:[])),card(disclosure('＋ Новая цель',goalEditor(null,ctx))),...(all.length?all.map(g=>goalCard(g,state,ctx)):[card(el('p',{class:'muted empty'},'Пока нет целей. Создайте первую, чтобы отслеживать прогресс.'))]));
}
