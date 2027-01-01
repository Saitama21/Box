export function el(tag,attrs={},...children){
  const n=document.createElement(tag);
  for(const [k,v] of Object.entries(attrs||{})){
    if(v===null||v===undefined||v===false)continue;
    if(k.startsWith('on')&&typeof v==='function')n.addEventListener(k.slice(2).toLowerCase(),v);
    else if(k==='className'||k==='class')n.className=v;
    else if(k==='dataset')Object.assign(n.dataset,v);
    else if(k==='style'&&typeof v==='object')Object.assign(n.style,v);
    else if(k==='text')n.textContent=v;
    else if(k in n&&!k.startsWith('aria-')&&!k.startsWith('data-')&&k!=='role')n[k]=v;
    else n.setAttribute(k,v===true?'':String(v));
  }
  for(const c of children.flat(Infinity)){if(c!==null&&c!==undefined&&c!==false)n.append(c instanceof Node?c:document.createTextNode(String(c)));}
  return n;
}
const paths={
  home:'M3 11 12 3l9 8v9a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z',
  goals:'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20m0 5a5 5 0 1 0 0 10 5 5 0 1 0 0-10m0 4v2',
  history:'M4 5h16M4 12h16M4 19h16M8 5v0M8 12v0M8 19v0',
  plans:'M4 5h16a1 1 0 0 1 1 1v14H3V6a1 1 0 0 1 1-1M7 3v4m10-4v4M3 10h18M7 14h3m4 0h3m-10 3h3',
  profile:'M12 3a4 4 0 1 0 0 8 4 4 0 1 0 0-8M4 21v-2a8 8 0 0 1 16 0v2',
  plus:'M12 5v14M5 12h14', edit:'m4 16 13-13 4 4L8 20H4zM14 6l4 4', trash:'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  arrow:'M9 5l7 7-7 7', wallet:'M3 6h17v14H3zM3 6l3-3h12v3m3 5h-6v4h6', up:'M12 20V4m-6 6 6-6 6 6',
  down:'M12 4v16m-6-6 6 6 6-6', shield:'M12 2 21 6v6c0 5-9 10-9 10S3 17 3 12V6zm-4 10 3 3 5-6',
  chart:'M3 4v17h18M6 16l5-6 4 3 5-7', calendar:'M3 5h18v16H3zM7 3v4m10-4v4M3 10h18',
  settings:'M12 8a4 4 0 1 0 0 8 4 4 0 1 0 0-8m0-6v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2',
  import:'M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4', export:'M12 17V5m-5 5 5-5 5 5M4 17v4h16v-4',
  target:'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20m0 5a5 5 0 1 0 0 10 5 5 0 1 0 0-10',
  check:'m5 12 5 5 9-10', close:'M6 6l12 12M6 18 18 6', info:'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20M12 10v6m0-9v.1',
  grid:'M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z',search:'M10 3a7 7 0 1 0 0 14 7 7 0 1 0 0-14m5 12 6 6'
};
export function icon(name){
  const wrap=el('span',{class:'icon','aria-hidden':'true'});
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');
  const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d',Object.hasOwn(paths,name)?paths[name]:paths.info);svg.append(path);wrap.append(svg);return wrap;
}
export function card(...children){return el('section',{class:'panel card'},children);}
export function field(label,input,hint){return el('label',{class:'field'},el('span',{class:'field-label'},label),input,hint?el('span',{class:'hint'},hint):null);}
export function button(label,onClick,variant=''){return el('button',{type:'button',class:'btn'+(variant?' '+variant:''),onClick},label);}
export function amountInput(minor=0){return el('input',{class:'input',type:'text',inputMode:'decimal',value:(minor/100).toFixed(2).replace(/\.00$/,'').replace(/(\.\d)0$/,'$1'),autocomplete:'off',pattern:'[0-9]+([.,][0-9]{1,2})?'});}
