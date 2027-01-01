import {el,icon,button,card} from './components/ui.js';
import {defaultState,validateState,dateKey} from './finance/model.js';
import {loadState,saveState,exportJSON,importJSON,resetState,STORAGE_KEY} from './storage/store.js';
import {renderDashboard} from './screens/dashboard.js';
import {renderGoals} from './screens/goals.js';
import {renderHistory} from './screens/history.js';
import {renderPlans} from './screens/plans.js';
import {renderProfile} from './screens/profile.js';
import {initOffline} from './services/offline.js';
const routes=[['home','Главная',renderDashboard],['goals','Цели',renderGoals],['history','История',renderHistory],['plans','Планы',renderPlans],['profile','Профиль',renderProfile]];
const screen=document.getElementById('screen'),dock=document.getElementById('dock'),toast=document.getElementById('toast'),status=document.getElementById('offline-status'),label=document.getElementById('offline-label');
let state,storageError=null,toastTimer,offlineInfo={ready:false,message:'Проверяем установку и кэш приложения.'};
function notify(message){toast.textContent=message;toast.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>{toast.hidden=true;},4500);}
function download(content,name){const blob=new Blob([content],{type:'application/json;charset=utf-8'}),url=URL.createObjectURL(blob),a=el('a',{href:url,download:name});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
try{state=loadState();}catch(e){storageError=e;state=defaultState();}
function route(){return routes.find(r=>r[0]===location.hash.slice(1))||routes[0];}
function render(scroll=false){
 const [key,,fn]=route();
 for(const b of dock.children){b.setAttribute('aria-current',b.dataset.route===key?'page':'false');}
 if(storageError){
  const file=el('input',{type:'file',accept:'.json,application/json',class:'input',onChange:async ev=>{if(ev.target.files[0])await ctx.importFile(ev.target.files[0]);}});
  screen.replaceChildren(card(el('h1',{},'Не удалось открыть данные'),el('p',{class:'muted'},storageError.message),button('Сохранить исходную запись',()=>{try{download(localStorage.getItem(STORAGE_KEY)||'','capital-recovery.json');}catch(e){notify(e.message);}}),el('label',{class:'field'},'Восстановить резервную копию',file),button('Сбросить с подтверждением',ctx.reset,'danger')));return;
 }
 try{screen.replaceChildren(fn(state,ctx));if(scroll)window.scrollTo({top:0,behavior:'instant'});}
 catch(e){console.error(e);screen.replaceChildren(card(el('h1',{},'Ошибка экрана'),el('p',{class:'muted'},e.message),button('Повторить',()=>render())));}
}
const ctx={
 mutate(fn,rerender=true){
  if(storageError)throw storageError;
  const next=JSON.parse(JSON.stringify(state));fn(next);state=saveState(next);
  if(rerender!==false)render();
  return state;
 },
 notify,
 exportFile(){try{download(exportJSON(state),'CAPITAL-backup-'+dateKey()+'.json');notify('Резервная копия подготовлена');}catch(e){notify(e.message);}},
 async importFile(file){
   try{if(!file||file.size>20_000_000)throw new Error('Файл слишком большой или не выбран');const next=importJSON(await file.text());if(!confirm('Заменить текущие данные импортированной копией? Перед импортом рекомендуется экспортировать текущие данные.'))return;state=saveState(next);storageError=null;render();notify('Данные восстановлены');}
   catch(e){notify('Импорт отклонён: '+e.message);}
 },
 reset(){if(!confirm('Удалить все данные CAPITAL на этом устройстве? Это нельзя отменить без резервной копии.'))return;try{state=resetState();storageError=null;render();notify('Данные сброшены');}catch(e){notify(e.message);}},
 get offline(){return offlineInfo;}
};
routes.forEach(([key,name])=>{const b=el('button',{type:'button',class:'dock-item',dataset:{route:key},'aria-label':name,onClick:()=>{if(location.hash!=='#'+key)location.hash=key;else window.scrollTo({top:0,behavior:'instant'});}},icon(key),el('span',{},name));dock.append(b);});
window.addEventListener('hashchange',()=>render(true));
window.addEventListener('storage',e=>{if(e.key===STORAGE_KEY){try{state=loadState();storageError=null;}catch(err){storageError=err;}render();}});
status.addEventListener('click',()=>{notify(offlineInfo.message);recheck?.();});
let recheck;
render();
recheck=initOffline(info=>{offlineInfo=info;status.dataset.ready=String(info.ready);label.textContent=info.ready?'Офлайн готов':(navigator.onLine?'Проверяем':'Нет сети');status.title=info.message;const p=document.getElementById('profile-offline-status');if(p)p.textContent=info.ready?'Готово':'Проверка';});
