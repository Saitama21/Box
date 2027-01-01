import {el} from '../components/ui.js';
import {money} from '../finance/model.js';
const NS='http://www.w3.org/2000/svg';
function svg(tag,attrs={}){const n=document.createElementNS(NS,tag);Object.entries(attrs).forEach(([k,v])=>n.setAttribute(k,v));return n;}
export function allocationChart(values){
  const sum=values.reduce((s,x)=>s+Math.max(0,x.amount),0),bar=el('div',{class:'allocation-bar',role:'img','aria-label':values.map(x=>x.label+' '+money(x.amount)).join(', ')});
  if(!sum)bar.append(el('span',{class:'seg empty-seg',style:{width:'100%'}}));
  else values.forEach((x,i)=>{if(x.amount>0)bar.append(el('span',{class:'seg seg-'+i,style:{width:(Math.max(0,x.amount)/sum*100)+'%'}}));});
  return el('div',{class:'allocation-chart'},bar,values.map((x,i)=>el('div',{class:'legend-row'},el('span',{class:'swatch seg-'+i}),el('span',{},x.label),el('strong',{},money(x.amount)))));
}
export function trendChart(points){
  const max=Math.max(1,...points.map(p=>p.capital??p.savings??0)),w=330,h=116;
  const values=points.map(p=>Math.max(0,p.capital??p.savings??0));
  const root=svg('svg',{viewBox:'0 0 330 142',class:'trend-svg',role:'img','aria-label':'Прогноз капитала на 12 месяцев'});
  const defs=svg('defs');const gradient=svg('linearGradient',{id:'fill-trend',x1:'0',y1:'0',x2:'0',y2:'1'});gradient.append(svg('stop',{offset:'0','stop-color':'#a8c7ff','stop-opacity':'.3'}),svg('stop',{offset:'1','stop-color':'#a8c7ff','stop-opacity':'0'}));defs.append(gradient);root.append(defs);
  [0,1,2,3].forEach(i=>root.append(svg('line',{x1:0,x2:w,y1:i*h/3,y2:i*h/3,stroke:'#303641','stroke-dasharray':'3 4'})));
  const coords=values.map((v,i)=>[(i/(Math.max(1,values.length-1)))*(w-12)+6, h-v/max*(h-10)-2]);
  if(coords.length){const p=coords.map(([x,y])=>x+','+y).join(' ');root.append(svg('polygon',{points:'6,'+h+' '+p+' '+(w-6)+','+h,fill:'url(#fill-trend)'}),svg('polyline',{points:p,fill:'none',stroke:'#a8c7ff','stroke-width':2.7,'stroke-linejoin':'round','stroke-linecap':'round'}));}
  ['1','4','8','12'].forEach((s,i)=>{const txt=svg('text',{x:[2,w/3,2*w/3,w-2][i],y:137,fill:'#a1aaba','font-size':10,'text-anchor':i===0?'start':i===3?'end':'middle'});txt.textContent=s+' мес.';root.append(txt);});
  const output=el('p',{class:'hint chart-output','aria-live':'polite'},'Выберите месяц для просмотра суммы.');
  const range=el('input',{type:'range',min:1,max:Math.max(1,points.length),value:Math.max(1,points.length),'aria-label':'Месяц прогноза'});
  const update=()=>{const p=points[Number(range.value)-1];if(p)output.textContent=p.month+': '+money(p.capital??p.savings??0);};range.addEventListener('input',update);update();
  return el('div',{class:'trend-chart'},root,range,output);
}
