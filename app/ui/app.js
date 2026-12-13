let shelfVersion=0,switching=false,lastOpen=null;
const lib=$('library');
function showEditor(value){
 shelfVersion++;version++;clearPages();doc=value;lastOpen=value.id;tab='profile';viewMemory.clear();
 historyBack=[];historyForward=[];lastGroup='';dirty=checkpoint=false;updateUndo();
 status('已自动保存');$('title').textContent=doc.title;
 lib.replaceChildren();setEditorVisibility(true);
 if(localStorage.width)setWidth(+localStorage.width);
 drawEditor();scheduleRender(0);
}
async function runSwitch(fn){
 if(switching)return;
 switching=true;$('work').inert=true;$('docbar').inert=true;$('docActions').inert=true;
 try{await flush();await fn()}finally{switching=false;$('work').inert=false;$('docbar').inert=false;$('docActions').inert=false}
}
function openDoc(action,extra={}){
 return runSwitch(async()=>showEditor((await call(action,extra)).doc));
}
function newResume(){
 ask('新建简历','未命名简历',title=>openDoc('new',{title}),'输入简历名称','创建');
}
async function importDoc(){
 const res=await call('open');
 if(res.canceled)return;
 let state;
 try{state=JSON.parse(res.content.replace(/^\uFEFF/,''))}catch{return toast('文件格式有误，请导入卷卷简历保存的 JSON 工程。')}
 await openDoc('import',{state});
}
async function saveAs(pdf=false){
 if(!doc||switching||pdf&&!fontsReady())return;
 const el=$(pdf?'export':'save');if(el.disabled)return;
 el.disabled=true;
 try{
  await flush();
  const name=pdf&&doc.profile.name?doc.profile.name.trim()+'-简历':doc.title;
  const res=await call(pdf?'export':'save',{name,state:doc});
  if(res.file)toast('已保存到 '+res.file);
 }finally{el.disabled=false}
}
function renameDoc(record){
 ask('重命名简历',record.title,async title=>{
  if(doc?.id===record.id){
   applyEdit(()=>doc.title=title,false);await flush();
  }else{const {records}=await call('rename',{key:record.id,title});showShelf(records)}
 });
}
function trashDoc(r){
 const m=dialog('移至回收站？');add(m,'p','hint','「'+r.title+'」及其历史版本将保留 30 天，期间可以随时恢复。');
 actions(m,'移至回收站',async()=>showShelf((await call('delete',{key:r.id})).records));
}
async function showHistory(key){
 await flush();const {history}=await call('history',{key});
 const m=dialog('历史版本');
 add(m,'p','hint','每份简历保留最近 20 个历史版本。恢复前会自动备份当前内容。');
 if(!history.length)add(m,'div','empty','还没有历史版本');
 for(const h of history){
  const row=add(m,'div','manageRow');add(row,'span','',formatTime(h.time));
  button(row,'恢复',()=>{
   const ask=dialog('恢复这个版本？');
   add(ask,'p','hint','将恢复至 '+formatTime(h.time)+' 保存的版本。');
   actions(ask,'确认恢复',()=>openDoc('recover',{key,stamp:h.stamp}));
  },'clock');
 }
 actions(m,'关闭',()=>{},'');
}
function shelfTime(t){
 const d=new Date(t*1000),now=new Date();
 if(now.toDateString()===d.toDateString())return '今天 '+[d.getHours(),d.getMinutes()].map(x=>String(x).padStart(2,'0')).join(':');
 return (now.getFullYear()===d.getFullYear()?'':d.getFullYear()+' 年 ')+(d.getMonth()+1)+' 月 '+d.getDate()+' 日';
}
function showShelf(records,trash=false){
 const id=++shelfVersion;version++;doc=null;clearPages();viewMemory.clear();
 historyBack=[];historyForward=[];fields.clear();form.replaceChildren();nav.replaceChildren();
 full(false);setEditorVisibility(false);lib.replaceChildren();
 const list=records.filter(r=>!!r.deleted===trash),shelf=add(lib,'div','shelf');
 if(!trash&&lastOpen)list.sort((a,b)=>Number(b.id===lastOpen)-Number(a.id===lastOpen));
 lib.scrollTop=0;
 const hero=add(shelf,'div','welcome');
 add(hero,'h1','',trash?'回收站':list.length?'我的简历':'写下你的第一份简历');
 const tip=add(hero,'p','privacy');
 tip.innerHTML=icon(trash?'clock':'lock');
 add(tip,'span','',trash?'删除后保留 30 天，可随时恢复。':'简历和照片仅保存在本机');
 if(trash)button(hero,'返回简历库',()=>showShelf(records),'left','resumeButton');
 else if(list.length){
  const recent=list[0],row=add(hero,'div','continueRow');
  button(row,'继续编辑',()=>openDoc('activate',{key:recent.id}),'edit','resumeButton');
  const name=add(row,'span','recent cut',recent.title);name.title=recent.title;
 }
 const heading=add(shelf,'div','topline shelfBar');
 add(heading,'h2','',trash?'已删除':list.length?'全部简历':'开始使用');
 const total=add(heading,'span','total',list.length);total.hidden=!list.length;
 const tools=add(heading,'div','shelfTools');
 const grid=add(shelf,'div','grid'),images=[];
 const tiles=[];
 if(list.length){
  const search=add(tools,'label','findTitle');search.innerHTML=icon('search');
  const input=add(search,'input');input.type='search';input.placeholder='搜索简历名称';input.setAttribute('aria-label','搜索简历名称');
  const view=add(tools,'div','segment viewSwitch');
  const empty=add(shelf,'div','empty noMatches');empty.hidden=true;
  add(empty,'span','emblem').innerHTML=icon('search');add(empty,'h2','','没有找到匹配的简历');
  button(empty,'清空搜索',()=>{input.value='';input.oninput();input.focus()});
  input.oninput=()=>{
   const term=input.value.trim().toLowerCase();
   let count=0;
   for(const [title,tile] of tiles){tile.hidden=!title.toLowerCase().includes(term);if(!tile.hidden)count++}
   total.textContent=String(count);empty.hidden=!!count;grid.hidden=!count;
   const create=grid.querySelector('.addDoc');if(create)create.hidden=!!term;
  };
  function switchView(mode){
   grid.classList.toggle('rows',mode==='list');
   for(const b of view.children)b.setAttribute('aria-pressed',String(b.dataset.mode===mode));
  }
  for(const [id,label] of [['tiles','卡片视图'],['list','列表视图']]){
   const b=button(view,'',()=>{localStorage.setItem('ui.library',id);switchView(id)},id,'',label);b.dataset.mode=id;
  }
  switchView(localStorage.getItem('ui.library')==='list'?'list':'tiles');
 }
 if(!trash){
  const bin=button(heading,'回收站',()=>showShelf(records,true),'trash','bare bin');
  const count=records.length-list.length;
  if(count)add(bin,'span','total',count);
 }
 for(const r of list){
  const tile=add(grid,'div','tile');tiles.push([r.title,tile]);
  function open(){if(!trash)openDoc('activate',{key:r.id})}
  const cover=button(tile,'',open,'','cover',r.title);cover.disabled=trash;
  const page=add(cover,'span','thumb');
  const img=add(page,'img');img.alt='';images.push([img,r.id]);
  img.onload=()=>page.classList.add('loaded');
  img.onerror=()=>page.classList.add('failed');
  if(!trash&&r.id===lastOpen)add(cover,'span','recentFlag','上次打开');
  const row=add(tile,'div','topline');
  add(row,'span','docIcon').innerHTML=icon('file');
  const info=add(row,'div','docInfo');
  const title=add(info,'h3','cut',r.title);title.title=r.title;
  const stamp=r.deleted||r.modified;
  const time=add(info,'span','small',(trash?'删除于 ':'编辑于 ')+shelfTime(stamp));time.title=formatTime(stamp);
  if(trash)button(row,'恢复',async()=>showShelf((await call('restore',{key:r.id})).records,true),'undo');
  else{
   title.onclick=open;title.style.cursor='pointer';
   const menu=button(row,'',()=>pop(menu,[
    ['重命名','edit',()=>renameDoc(r)],['制作副本','copy',()=>openDoc('duplicate',{key:r.id})],
    ['历史版本','clock',()=>showHistory(r.id)],['移至回收站','trash',()=>trashDoc(r)]
   ]),'more','bare','更多操作');
  }
 }
 if(list.length&&!trash){
  const create=button(grid,'',newResume,'','addDoc','新建简历');
  add(create,'span','createArt').innerHTML=icon('plus');
  add(create,'span','','新建简历');
 }
 if(!list.length&&trash){
  const box=add(shelf,'div','empty card');add(box,'div','emblem').innerHTML=icon('trash');
  add(box,'h2','','回收站为空');
 }else if(!list.length){
  const steps=add(shelf,'div','starts');
  for(const [name,detail,symbol,fn,tone] of [
   ['新建空白简历','填写基本信息，按需添加栏目','plus',newResume,''],
   ['导入已有工程','打开卷卷简历保存的 JSON 文件','folder',importDoc,'teal']
  ]){
   const b=button(steps,'',fn,'','startCard',name);
   add(b,'div','startArt '+tone).innerHTML=icon(symbol);
   const note=add(b,'div');add(note,'h3','',name);add(note,'div','small',detail);
   add(b,'span','end').innerHTML=icon('right');
  }
 }
 (async()=>{
  for(const [img,key] of images){
   if(shelfVersion!==id)return;
   try{img.src='data:image/png;base64,'+(await call('thumbnail',{key})).image}
   catch{img.parentElement.classList.add('failed')}
  }
 })();
}
function home(){
 return runSwitch(async()=>showShelf((await call('catalog')).records));
}
$('docMenu').onclick=()=>pop($('docMenu'),[
 ['重命名','edit',()=>renameDoc(doc)],['制作副本','copy',()=>openDoc('duplicate',{key:doc.id})],
 ['新建简历','plus',newResume],['导入工程','folder',importDoc],['我的简历','library',home]
]);
$('create').onclick=newResume;$('import').onclick=importDoc;
$('save').onclick=()=>saveAs();$('export').onclick=()=>saveAs(true);
$('history').onclick=()=>showHistory(doc.id);
$('home').onclick=$('manage').onclick=home;
$('style').onclick=()=>switchTab('style');
const handleBar=$('handle');
function setWidth(px){
 if($('work').hidden||!Number.isFinite(px))return;
 const available=innerWidth-document.querySelector('aside').offsetWidth-handleBar.offsetWidth;
 const lower=Math.max(280,Math.min(354,available*.445));
 const max=Math.max(lower,Math.min(820,available-Math.min(416,available*.52)));
 document.body.style.setProperty('--width',Math.round(Math.max(lower,Math.min(max,px)))+'px');
}
$('collapse').onclick=()=>{
 document.body.classList.toggle('fold');
 localStorage.setItem('fold',document.body.classList.contains('fold')?'1':'0');
 if(localStorage.width)setWidth(Number(localStorage.width));
};
handleBar.onpointerdown=e=>{handleBar.setPointerCapture(e.pointerId);document.body.classList.add('resizing')};
handleBar.onpointermove=e=>{
 if(!handleBar.hasPointerCapture(e.pointerId))return;
 setWidth(e.clientX-document.querySelector('aside').offsetWidth);
};
handleBar.onlostpointercapture=()=>{
 document.body.classList.remove('resizing');localStorage.width=$('editor').offsetWidth;
};
handleBar.ondblclick=()=>{document.body.style.removeProperty('--width');localStorage.removeItem('width')};
handleBar.onkeydown=e=>{
 if(e.key==='Home'){e.preventDefault();handleBar.ondblclick()}
 if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
  e.preventDefault();setWidth($('editor').offsetWidth+(e.key==='ArrowLeft'?-16:16));
  localStorage.width=$('editor').offsetWidth;
 }
};
window.addEventListener('resize',()=>{if(localStorage.width)setWidth(+localStorage.width)});
document.addEventListener('keydown',e=>{
 if(e.isComposing||$('modal').open)return;
 if(e.key==='Escape'){$('menu').hidden=true;full(false);highlight('');return}
 if(!doc||switching||!e.ctrlKey||e.altKey)return;
 const key=e.key.toLowerCase(),t=e.target;
 if(key==='s'){e.preventDefault();saveAs();return}
 if(key==='z'||key==='y'){e.preventDefault();undo(key==='z'&&!e.shiftKey);return}
 if(t.closest('.prose')&&['b','i','u','k'].includes(key)){
  e.preventDefault();richCommand({b:'bold',i:'italic',u:'underline',k:'link'}[key]);
 }
});
async function start(){
 document.body.classList.toggle('fold',localStorage.getItem('fold')==='1');
 const [state,f]=await Promise.all([call('init'),call('fonts')]);defaults=state.defaultStyle;setFontCatalog(f);
 if(state.doc)showEditor(state.doc);else showShelf(state.records);
 if(localStorage.width)setWidth(+localStorage.width);
 if(state.warnings.length){
  const m=dialog('请检查以下文件');for(const text of state.warnings)add(m,'p','notice',text);
  actions(m,'知道了',()=>{},'');
 }
}
start().catch(e=>{
 const m=dialog('简历库加载失败');add(m,'p','notice',e.message);actions(m,'重新加载',()=>location.reload(),'');
});
