const $=id=>document.getElementById(id);
const icons={
 file:'M6 3h8l5 5v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm7 0v6h6M8 13h7M8 17h4',
 folder:'M3 8V6a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v1M3 8h18l-1 10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z',
 save:'M6 3h10l5 5v10a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3ZM8 3v6h8V3M7 21v-6a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v6',
 download:'M12 3v11M7 9l5 5 5-5M4 14v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
 left:'M15 6l-6 6 6 6',
 right:'M9 6l6 6-6 6',
 plus:'M12 5v14M5 12h14',
 minus:'M5 12h14',
 fit:'M9 4H4v5 M15 4h5v5 M4 15v5h5 M20 15v5h-5',
 profile:'M12 3a4 4 0 1 1 0 8 4 4 0 1 1 0-8M4 21c0-4.5 3-7 8-7s8 2.5 8 7Z',
 education:'M2 9l10-5 10 5-10 5z M6 11v6q6 5 12 0v-6 M22 9v7',
 experience:'M5 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2ZM8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 11q9 5 18 0M12 13v3',
 projects:'m12 2 10 5-10 5L2 7l10-5Zm-10 10 10 5 10-5M2 17l10 5 10-5',
 skills:'m13 2-9 12h7l-1 8 10-12h-8Z',
 style:'M4 4h16v5 M4 9V4 M12 4v16 M8 20h8',
 trash:'M3 6h18 M9 6V3h6v3 M6 6l1 15h10l1-15 M10 10v7 M14 10v7',
 up:'M6 15l6-6 6 6',
 down:'M6 9l6 6 6-6',
 undo:'M9 5L3 11l6 6M3 11h11a6 6 0 0 1 6 6v2',
 redo:'M15 5l6 6-6 6m6-6H10a6 6 0 0 0-6 6v2',
 clock:'M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v6l4 2',
 full:'M3 9V3h6 M15 3h6v6 M21 15v6h-6 M9 21H3v-6',
 sidebar:'M3 4h18v16H3z M9 4v16',
 check:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M8 12l3 3 5-6',
 library:'M4 5v14m4-14v14M13 5l3-1 5 14-3 1Z',
 more:'M4 12h.4M12 12h.4M20 12h.4',
 edit:'M4 16l12-12 4 4-12 12H4z M13 7l4 4',
 copy:'M8 8h12v13H8zM4 16H3V3h12v1',
 grip:'M8 5h.2M16 5h.2M8 12h.2M16 12h.2M8 19h.2M16 19h.2',
 hidden:'M3 3l18 18M9 5Q17 3 22 12l-3 4M15 19Q7 21 2 12l3-4',
 eye:'M2 12q10-16 20 0-10 16-20 0M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 split:'M5 8V3h14v5M5 16v5h14v-5M2 12h4m4 0h4m4 0h4',
 list:'M4 5h.5M4 12h.5M4 19h.5M9 5h12M9 12h12M9 19h12',
 entries:'M3 4h18v16H3zM7 9h10M7 14h6',
 link:'M10 14l4-4M13 6l2-2a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-5 0M11 18l-2 2a4 4 0 1 1-6-6l4-4a4 4 0 0 1 5 0',
 bold:'M6 4h7a4 4 0 0 1 0 8H6z M6 12h8a4 4 0 1 1 0 8H6z',
 italic:'M10 4h9M5 20h9M14 4l-5 16',
 underline:'M6 3v8a6 6 0 0 0 12 0V3M5 21h14',
 color:'M12 2c-5 6-8 9-8 12a8 8 0 0 0 16 0c0-3-3-6-8-12M8 14q0 3 3 4',
 sliders:'M4 6h4m4 0h8M4 18h8m4 0h4M10 4a2 2 0 1 0 .1 0M14 16a2 2 0 1 0 .1 0',
 photo:'M3 4h18v16H3zM3 16l6-6 5 5 3-3 4 4M16 7h.5',
 close:'M6 6l12 12M18 6L6 18',
 warn:'M12 3L2 21h20zM12 9v5m0 3v.2',
 crop:'M6 2v16h16 M2 6h16v16',
 grid:'M4 3h16v18H4zM4 9h16M10 9v12',
 keyboard:'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Zm2 4h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15h8',
 palette:'M12 3a9 9 0 1 0 0 18h1.2c1.5 0 1.9-1.2 1.1-2.2-.7-1-1.1-3.5 1.8-3.5H18c2.4 0 3.5-2 3-4.7S17.3 3 12 3ZM7 10a.6.6 0 1 1 0 .1M11 7a.6.6 0 1 1 0 .1M16 8a.6.6 0 1 1 0 .1M6 15a.6.6 0 1 1 0 .1',
 calendar:'M5 5h14q2 0 2 2v11q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM8 3v4m8-4v4M3 10h18M8 14h3',
 phone:'M5 3h3l2 5-2 2a13 13 0 0 0 6 6l2-2 5 2v3c0 1.5-1 2-2.5 2C11 20 4 13 3 5.5 3 4 3.5 3 5 3Z',
 mail:'M5 5h14q2 0 2 2v10q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM3 7l9 7 9-7',
 globe:'M3 12a9 9 0 1 1 18 0 9 9 0 0 1-18 0ZM3 12h18M12 3c-5 6-5 12 0 18 5-6 5-12 0-18Z',
 search:'M18 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0ZM16 16l5 5',
 arrow:'M4 12h15m-6-6 6 6-6 6',
 tick:'M5 13l4 4L19 7',
 exitFull:'M3 9h6V3M15 3v6h6M21 15h-6v6M9 21v-6H3',
 lock:'M8 10V7a4 4 0 0 1 8 0v3m-9 0h10q2 0 2 2v7q0 2-2 2H7q-2 0-2-2v-7q0-2 2-2ZM12 14v3',
 tiles:'M5 4h4q1 0 1 1v4q0 1-1 1H5q-1 0-1-1V5q0-1 1-1Zm10 0h4q1 0 1 1v4q0 1-1 1h-4q-1 0-1-1V5q0-1 1-1ZM5 14h4q1 0 1 1v4q0 1-1 1H5q-1 0-1-1v-4q0-1 1-1Zm10 0h4q1 0 1 1v4q0 1-1 1h-4q-1 0-1-1v-4q0-1 1-1Z'
};
function icon(key){
 const weight=['more','grip'].includes(key)?3.6:1.75;
 return '<svg viewBox="0 0 24 24" aria-hidden="true"><path stroke-width="'+weight+'" d="'+icons[key]+'"/></svg>';
}
for(const el of document.querySelectorAll('[data-icon]')){
 el.insertAdjacentHTML('afterbegin',icon(el.dataset.icon));
 if(el.title&&!el.textContent.trim())el.setAttribute('aria-label',el.title);
}
function add(parent,tag,cl='',text=''){
 const el=document.createElement(tag);el.className=cl;el.textContent=text;parent.append(el);return el;
}
const uid=()=>crypto.randomUUID().replaceAll('-','');
const clone=o=>structuredClone(o);
const line=text=>({id:uid(),text});
function button(parent,label,action,symbol='',cl='link',title=''){
 const el=add(parent,'button',cl,label);el.title=title||label;
 el.type='button';el.setAttribute('aria-label',el.title);
 if(symbol)el.insertAdjacentHTML('afterbegin',icon(symbol));
 el.onclick=action;return el;
}
function group(parent,label,symbol='',tone=''){
 const g=add(parent,'div','group');
 if(symbol)add(g,'span','emblem '+tone).innerHTML=icon(symbol);
 add(g,'h2','',label);return g;
}
const pending=new Map();
let seq=0,doc,defaults,fonts=[],tab='profile',version=0,toastTimer;
function call(action,extra={}){
 return new Promise((resolve,reject)=>{
  const id=++seq;pending.set(id,{resolve,reject});
  window.chrome.webview.postMessage({action,id,...extra});
 });
}
window.chrome.webview.addEventListener('message',e=>{
 const response=e.data;
 if(response.closing){window.beforeClose();return}
 const p=pending.get(response.id);if(!p)return;
 pending.delete(response.id);const result=response.result||response;
 if(result.error)p.reject(new Error(result.error));else p.resolve(result);
});
function toast(text){
 clearTimeout(toastTimer);
 const node=$('toast');node.textContent=text;node.hidden=false;
 toastTimer=setTimeout(()=>node.hidden=true,4600);
}
function error(text){$('error').textContent=text;$('error').hidden=!text}
window.addEventListener('unhandledrejection',event=>{
 const msg=event.reason?.message||'操作失败，请重试。';
 if($('modal').open){
  const dest=$('modal').querySelector('.notice')||add($('modal'),'div','notice');dest.textContent=msg;
 }else toast(msg);
});
function dialog(title,wide=false){
 const m=$('modal');if(m.open)m.close();
 m.replaceChildren();m.className=wide?'wide':'';
 const head=add(m,'div','modalTitle');add(head,'h1','',title);
 button(head,'',()=>m.close(),'close','bare','关闭');m.setAttribute('aria-label',title);m.showModal();return m;
}
function actions(m,ok,action,cancel='取消'){
 const row=add(m,'div','flex dialogActions');
 if(cancel)button(row,cancel,()=>m.close(),'','');
 const submit=button(row,ok,async()=>{
  submit.disabled=true;
  try{if(await action()!==false&&m.open&&m.contains(submit))m.close()}finally{submit.disabled=false}
 },'','primary');
 return submit;
}
function ask(title,value,callback,placeholder='',label='确定'){
 const m=dialog(title);const input=add(m,'input');input.value=value;input.placeholder=placeholder;input.maxLength=100;
 const submit=actions(m,label,async()=>{if(!input.value.trim()){input.focus();return false}return callback(input.value.trim())});
 input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)submit.click()};
 input.focus();input.select();
}
function pop(anchor,items){
 const menu=$('menu');menu.replaceChildren();menu.hidden=false;menu.setAttribute('role','menu');
 for(const item of items.filter(Boolean)){
  const [text,ic,handler]=item;
  button(menu,text,()=>{menu.hidden=true;handler()},ic,ic==='trash'?'bare danger':'bare').setAttribute('role','menuitem');
 }
 const b=anchor.getBoundingClientRect();
 menu.style.left=Math.min(innerWidth-menu.offsetWidth-10,Math.max(6,b.right-menu.offsetWidth))+'px';
 menu.style.top=Math.max(6,Math.min(b.bottom+5,innerHeight-menu.offsetHeight-8))+'px';
}
document.addEventListener('pointerdown',e=>{if(!$('menu').contains(e.target))$('menu').hidden=true},true);
window.addEventListener('resize',()=>$('menu').hidden=true);
function status(text,pending=false){
 const bar=$('status');bar.classList.toggle('busy',pending);bar.innerHTML=icon(pending?'clock':'check');
 add(bar,'span','',text);
}
function formatTime(t){return new Date(t*1000).toLocaleString('zh-CN',{hour12:false})}
function toastErr(e){toast(e.message||'处理失败，请稍后再试')}
const viewMemory=new Map();
let historyBack=[],historyForward=[],lastGroup='',lastAt=0;
let saveTimer,dirty=false,saving=null,checkpoint=false;
function updateUndo(){$('undo').disabled=!historyBack.length;$('redo').disabled=!historyForward.length}
function remember(groupId=''){
 const now=Date.now();
 if(!groupId||groupId!==lastGroup||now-lastAt>800){
  historyBack.push({doc:clone(doc),tab});
  if(historyBack.length>50)historyBack.shift();
 }
 lastGroup=groupId;lastAt=now;historyForward=[];updateUndo();
}
function changed(major=false){
 version++;dirty=true;checkpoint||=major;
 $('title').textContent=doc.title;
 if(major||tab!=='profile'&&tab!=='style')refreshCounts();
 status('正在保存',true);
 clearTimeout(saveTimer);
 scheduleRender(major?0:10,major);
 saveTimer=setTimeout(()=>flush().catch(toastErr),major?80:350);
}
function applyEdit(action,refresh=true){
 remember();action();if(refresh)rebuild();changed(true);
}
async function flush(){
 clearTimeout(saveTimer);
 if(saving)await saving;
 if(!dirty||!doc)return;
 const key=doc.id;
 saving=(async()=>{
  while(dirty&&doc?.id===key){
   const v=version,important=checkpoint;checkpoint=false;
   try{await call('draft',{state:doc,checkpoint:important})}
   catch(e){status('保存失败',true);checkpoint||=important;throw e}
   if(v===version){dirty=false;status('已自动保存')}
  }
 })();
 try{await saving}finally{saving=null}
}
window.beforeClose=async()=>{
 let ok=false;
 try{await flush();ok=true}catch(e){ok=confirm('保存失败。退出会丢失未保存的修改，仍然退出？\n'+e.message)}
 window.chrome.webview.postMessage({id:0,action:'closeReady',ok});
};
function undo(back){
 const from=back?historyBack:historyForward,to=back?historyForward:historyBack;
 if(!from.length)return;
 const prev=from.pop();to.push({doc,tab});lastGroup='';
 const key=focused;storeView();doc=prev.doc;tab=prev.tab;
 drawEditor();updateUndo();changed(true);
 if(key)jumpField(key,false);
}
$('undo').onclick=()=>undo(true);$('redo').onclick=()=>undo(false);
