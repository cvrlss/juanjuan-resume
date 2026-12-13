// Only typed text and these four inline styles cross the WebView boundary.
const fmt=$('formatBar');
let activeProse=null,activeLine=null;
const formatButtons={};
Object.assign(icons,{clear:'M4 5h14M11 5L7 19M13 13l7 7m0-7l-7 7',paragraph:'M12 20V4H9a5 5 0 0 0 0 10h3M17 20V4H6M17 4h3'});
function resetFormatBar(visible){
 activeLine=activeProse=null;fmt.replaceChildren();fmt.hidden=!visible;
 if(!visible)return;
 for(const [key,label,iconKey] of [
  ['bold','加粗  Ctrl+B'],['italic','斜体  Ctrl+I'],['underline','下划线  Ctrl+U'],['link','编辑链接  Ctrl+K'],['clear','清除文字格式'],
  ['list','切换为要点或普通段落'],['add','在下方插入一段','plus'],['more','当前段落操作']
 ]){
  if(key==='list')add(fmt,'i');
  if(key==='more')add(fmt,'span','end');
  const b=button(fmt,'',()=>richCommand(key),iconKey||key,'bare',label);
  b.dataset.tool=key;b.onmousedown=e=>e.preventDefault();b.disabled=true;formatButtons[key]=b;
 }
}
function toolState(){
 if(fmt.hidden)return;
 const inRoot=activeProse?.isConnected&&document.activeElement===activeProse;
 const line=inRoot&&activeLine?.isConnected?activeLine:null;
 for(const [key,b] of Object.entries(formatButtons)){
  const inline=['bold','italic','underline','link','clear'].includes(key);
  b.disabled=!line||(!inline&&activeProse.ctx.single);
  const on=!!line&&(key==='list'?line.classList.contains('point'):
    key==='link'?!!window.getSelection().anchorNode?.parentElement?.closest('a'):
    ['bold','italic','underline'].includes(key)&&document.queryCommandState(key));
  b.classList.toggle('on',on);
  if(!['clear','add','more'].includes(key))b.setAttribute('aria-pressed',String(on));
 }
}
function rowOf(node){
 if(!node)return null;
 return (node.nodeType===1?node:node.parentElement)?.closest('.flowline');
}
function setActiveLine(el,reveal=true){
 if(!el||!el.isConnected)return;
 if(el!==activeLine||activeProse!==el.parentElement){
  activeLine?.classList.remove('current');
  activeLine=el;activeProse=el.parentElement;
  el.classList.add('current');highlight(el.dataset.field,reveal);
 }
 const g=el.parentElement.ctx.grip;
 if(g)g.style.top=(el.offsetTop+4)+'px';
 toolState();
}
document.addEventListener('selectionchange',()=>{
 if(fmt.hidden||$('modal').open)return;
 const sel=window.getSelection(),root=document.activeElement;
 if(!root?.classList.contains('prose')){toolState();return}
 const el=rowOf(sel.focusNode);
 if(el&&root.contains(el))setActiveLine(el);
 else toolState();
});
function richPosition(){
 const s=window.getSelection(),row=rowOf(s.focusNode);
 if(!row||!s.rangeCount)return null;
 const range=s.getRangeAt(0);
 function pos(n,i){
  if(!row.contains(n))return 0;
  const left=document.createRange();left.selectNodeContents(row);left.setEnd(n,i);
  return left.toString().length;
 }
 return [row.dataset.field,pos(range.startContainer,range.startOffset),pos(range.endContainer,range.endOffset)];
}
function focusLine(row,a=0,b=a){
 const root=row.parentElement,sel=window.getSelection();
 root.ctx.focusTarget=row;root.focus({preventScroll:true});root.ctx.focusTarget=null;
 function position(index){
  const iter=document.createTreeWalker(row,NodeFilter.SHOW_TEXT);
  for(let t=iter.nextNode();t;t=iter.nextNode()){
   if(index<=t.length)return [t,Math.max(0,index)];
   index-=t.length;
  }
  return [row,row.textContent?row.childNodes.length:0];
 }
 sel.setBaseAndExtent(...position(a),...position(b));setActiveLine(row);
}
function paintRuns(el,pieces){
 el.replaceChildren();
 for(const p of pieces){
  let node=el;
  if(p.url){node=add(node,'a');node.setAttribute('href',p.url);node.title=p.url}
  if(p.b)node=add(node,'b');
  if(p.i)node=add(node,'i');
  if(p.u)node=add(node,'u');
  node.append(document.createTextNode(p.t));
 }
 if(!el.hasChildNodes())add(el,'br');
}
function readRuns(el){
 const out=[];
 function push(t,style){
  if(!t)return;
  const last=out.at(-1);
  if(last&&['b','i','u','url'].every(k=>last[k]===style[k]))last.t+=t;
  else out.push({t,...style});
 }
 function walk(node,prev){
  if(node.nodeType===Node.TEXT_NODE){push(node.data.replace(/\u00a0/g,' '),prev);return}
  if(node.nodeType!==1)return;
  const tag=node.tagName,style=node.style;
  if(tag==='BR'){if(node.nextSibling)push('\n',prev);return}
  const flags={...prev};
  if(tag==='B'||tag==='STRONG'||style.fontWeight==='bold'||+style.fontWeight>=600)flags.b=true;
  if(style.fontWeight==='normal'||style.fontWeight==='400')delete flags.b;
  if(tag==='I'||tag==='EM'||style.fontStyle==='italic')flags.i=true;
  if(style.fontStyle==='normal')delete flags.i;
  if(tag==='U'||style.textDecorationLine.includes('underline'))flags.u=true;
  if(tag==='A'&&/^https?:\/\/[^\s]+$/i.test(node.getAttribute('href')||''))flags.url=node.getAttribute('href');
  for(const child of node.childNodes)walk(child,flags);
 }
 for(const child of el.childNodes)walk(child,{});
 return out;
}
function composeLine(ctx,el,bucket,item,bullet){
 const key=ctx.single?ctx.type:'text';
 const ref={item,bucket,key};
 el.ref=ref;el.dataset.field=item.id+'.'+key;el.dataset.bucket=bucket;
 el.className='flowline';el.classList.toggle('point',!!bullet);el.classList.toggle('emptyLine',!item[key]);
 el.classList.toggle('dismissed',!!item.hidden);el.classList.toggle('breakHere',!!item.pageBreak);
 el.dataset.ghost=ctx.single?ctx.placeholder:bullet?'输入要点':'输入正文，回车继续';
 fields.set(el.dataset.field,el);
}
function emptyProse(root){
 const {ctx}=root;
 const el=add(root,'div'),tmp=line('');add(el,'br');
 composeLine(ctx,el,ctx.type==='items'?'items':'summary',tmp,ctx.type==='items');
 if(ctx.title==='公司说明')el.dataset.ghost='添加公司说明（选填）';
 return el;
}
function syncProse(root,major=false){
 const ctx=root.ctx;
 if(!root.isConnected||ctx.lock)return;
 ctx.lock=true;
 try{
  // Browsers can clone a paragraph on Enter, or remove the last block on Ctrl+A.
  if(!root.firstChild)emptyProse(root);
  for(const child of Array.from(root.childNodes)){
   if(child.nodeType===1&&child.tagName==='DIV')continue;
   const prev=child.previousSibling;
   let dest=prev?.classList?.contains('flowline')?prev:null;
   if(!dest){dest=document.createElement('div');root.insertBefore(dest,child)}
   dest.append(child);
  }
  if(ctx.single&&root.children.length>1){
   const first=root.firstElementChild;
   for(const extra of [...root.children].slice(1)){
    first.append(document.createElement('br'),...extra.childNodes);extra.remove();
   }
  }
  const rows=[...root.children],newBuckets={summary:[],bullets:[],items:[]},updates=[];
  const seen=new Set();
  let prevBucket=ctx.type==='items'?'items':'summary',prevBullet=ctx.type==='items',structural=false;
  for(const el of rows){
   if(!el.ref||seen.has(el.ref.item.id)){
    const item=ctx.single?ctx.owner:line('');
    composeLine(ctx,el,ctx.single?ctx.type:prevBucket,item,ctx.single?false:prevBullet);
    structural=true;
   }
   const {item,key,bucket}=el.ref;seen.add(item.id);prevBucket=bucket;
   prevBullet=el.classList.contains('point');
   const pieces=readRuns(el),plain=pieces.map(p=>p.t).join('');
   el.classList.toggle('emptyLine',!plain);
   if(!ctx.single)newBuckets[bucket].push(item);
   const old=item.rich?.[key]??(item[key]?[{t:item[key]}]:[]);
   const different=plain!==(item[key]||'')||pieces.length!==old.length||
     pieces.some((p,i)=>['t','b','i','u','url'].some(k=>p[k]!==old[i][k]));
   if(different||(!ctx.single&&prevBullet!==(item.bullet??(bucket!=='summary')))){
    updates.push(()=>{item[key]=plain;(item.rich??={})[key]=pieces;if(!ctx.single)item.bullet=el.classList.contains('point')});
   }
  }
  if(!ctx.single)for(const k of ctx.keys){
   const old=ctx.owner[k],next=newBuckets[k];
   if(old.length!==next.length||next.some((x,i)=>x!==old[i])){
    structural=true;
    updates.push(()=>{
     for(const x of old)if(!seen.has(x.id))fields.delete(x.id+'.text');
     old.splice(0,old.length,...next);
    });
   }
  }
  if(updates.length){
   remember(major||structural?'':(rowOf(window.getSelection().focusNode)?.dataset.field||ctx.owner.id));
   for(const update of updates)update();
   changed(major||structural);
  }
  const hit=rowOf(window.getSelection().focusNode);
  if(hit&&hit.parentElement===root)setActiveLine(hit);
  else if(document.activeElement===root&&!root.contains(activeLine))focusLine(root.lastElementChild,root.lastElementChild.textContent.length);
 }finally{ctx.lock=false}
}
function insertRows(root,lines,forceBullet=null){
 const s=window.getSelection();
 if(!s.rangeCount||!root.contains(s.anchorNode))return;
 const r=s.getRangeAt(0);
 const first=rowOf(r.startContainer)||root.firstElementChild,last=rowOf(r.endContainer)||root.lastElementChild;
 if(!first||!last)return;
 if(root.ctx.single||lines.length===1){
  for(const [idx,text] of lines.entries()){
   if(idx)document.execCommand('insertLineBreak');
   if(text)document.execCommand('insertText',false,text);
  }
  return;
 }
 const prefix=r.cloneRange(),suffix=r.cloneRange();
 prefix.setStart(first,0);suffix.setEnd(last,last.childNodes.length);
 const before=prefix.cloneContents(),after=suffix.cloneContents();
 const selectionStyle={};
 if(document.queryCommandState('bold'))selectionStyle.b=true;
 if(document.queryCommandState('italic'))selectionStyle.i=true;
 if(document.queryCommandState('underline'))selectionStyle.u=true;
 while(first!==last&&first.nextSibling){const n=first.nextSibling;n.remove();if(n===last)break}
 first.replaceChildren(before);
 let el=first,offset=0;
 for(const [i,t] of lines.entries()){
  if(i){
   const next=document.createElement('div');el.after(next);
   composeLine(root.ctx,next,el.ref.bucket,line(''),forceBullet??el.classList.contains('point'));
   el=next;
  }
  if(t){
   const piece=document.createElement('div');paintRuns(piece,[{t,...selectionStyle}]);el.append(...piece.childNodes);
  }
  offset=el.textContent.length;
  if(i===lines.length-1)el.append(after);
  if(!el.textContent)el.replaceChildren(document.createElement('br'));
 }
 focusLine(el,offset);syncProse(root,true);
 el.scrollIntoView({block:'nearest'});
}
function selectedRows(){
 const s=window.getSelection();
 if(!s.rangeCount||!activeProse)return [];
 const range=s.getRangeAt(0);
 return [...activeProse.children].filter(x=>range.intersectsNode(x));
}
function richCommand(cmd){
 const root=activeProse,el=activeLine;
 const s=window.getSelection();
 if(!root||!el||!root.isConnected||!s.rangeCount||!root.contains(s.anchorNode))return;
 const ctx=root.ctx,ref=el.ref;
 if(cmd==='more'){
  if(!ctx.single&&ctx.owner[ref.bucket].includes(ref.item))controls(formatButtons.more,ctx.owner[ref.bucket],ref.item,'本段',false,'text');
  return;
 }
 if(cmd==='list'){
  const rows=selectedRows(),on=!el.classList.contains('point');
  for(const row of rows)row.classList.toggle('point',on);
  syncProse(root,true);toolState();return;
 }
 if(cmd==='add'){
  const next=document.createElement('div');el.after(next);add(next,'br');
  composeLine(ctx,next,ref.bucket,line(''),el.classList.contains('point'));
  focusLine(next);syncProse(root,true);next.scrollIntoView({block:'nearest'});return;
 }
 if(cmd==='link'){
  const a=s.anchorNode?.parentElement?.closest('a'),range=s.getRangeAt(0).cloneRange();
  if(a&&range.collapsed){
   // WebView can split one hyperlink across bold and regular text.
   const left=range.cloneRange();left.selectNodeContents(el);left.setEndBefore(a);
   const target=left.toString().length;
   const runs=readRuns(el);let start=0,end=0,offset=0;
   for(let k=0;k<runs.length;k++){
    const p=runs[k];
    if(p.url===a.getAttribute('href')){
     start=offset;
     while(k<runs.length&&runs[k].url===p.url)offset+=runs[k++].t.length;
     end=offset;k--;
     if(start<=target&&target<end)break;
    }else offset+=p.t.length;
   }
   if(end>start){focusLine(el,start,end);range.setStart(s.anchorNode,s.anchorOffset);range.setEnd(s.focusNode,s.focusOffset)}
   else range.selectNodeContents(a);
  }
  const initial=a?.getAttribute('href')||'https://';
  const m=dialog(a?'编辑链接':'插入链接');
  const label=add(m,'input');label.placeholder='链接文字';label.value=range.toString();label.disabled=!range.collapsed;
  const address=add(m,'input');address.value=initial;address.placeholder='https://…';address.style.marginTop='10px';
  const note=add(m,'p','hint','支持 http 和 https 地址。');
  function restore(){
   m.close();root.focus({preventScroll:true});s.removeAllRanges();s.addRange(range);lastGroup='';
  }
  if(a)button(m,'取消链接',()=>{restore();document.execCommand('unlink');syncProse(root,true)},'link');
  const submit=actions(m,'应用',()=>{
   const url=address.value.trim();
   try{if(!/^https?:\/\/[^\s]+$/i.test(url)||!new URL(url).hostname)throw new Error()}
   catch{note.textContent='请填写完整的网址。';address.focus();return false}
   restore();
   if(range.collapsed){
    const node=document.createElement('a');node.href=url;node.textContent=label.value||url;range.insertNode(node);
    s.collapse(node.parentNode,[...node.parentNode.childNodes].indexOf(node)+1);
   }else document.execCommand('createLink',false,url);
   syncProse(root,true);
  });
  address.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)submit.click()};address.focus();address.select();return;
 }
 lastGroup='';
 if(cmd==='clear'){document.execCommand('unlink');document.execCommand('removeFormat')}
 else document.execCommand(cmd,false,null);
 syncProse(root,false);lastGroup='';toolState();
}
function prose(parent,owner,type,title=''){
 const single=['detail','honors'].includes(type);
 const frame=add(parent,'div','proseFrame'+(single?' single':'')+(type==='items'?' listBody':''));
 if(single)add(frame,'div','caption',title);
 const root=add(frame,'div','prose');root.contentEditable='true';root.spellcheck=false;root.setAttribute('role','textbox');
 root.setAttribute('aria-label',title||'编辑正文');root.setAttribute('aria-multiline','true');
 const ctx=root.ctx={owner,type,title,single,placeholder:type==='honors'?'多个奖项用顿号隔开':'输入专业或学历',keys:single?[]:type==='items'?['items']:['summary','bullets']};
 function draw(item,bucket){
  const el=add(root,'div'),key=single?type:'text';
  composeLine(ctx,el,bucket,item,!single&&(item.bullet??(bucket!=='summary')));
  paintRuns(el,item.rich?.[key]??(item[key]?[{t:item[key]}]:[]));
 }
 if(single)draw(owner,type);
 else{
  for(const k of ctx.keys)for(const item of owner[k])draw(item,k);
  if(!root.children.length)emptyProse(root);
  const grip=ctx.grip=add(frame,'span','grip lineGrip');grip.innerHTML=icon('grip');grip.title='拖动段落排序';grip.draggable=true;
  grip.setAttribute('aria-label','拖动段落排序');
  grip.ondragstart=e=>{
   const el=activeLine;
   if(el?.parentElement!==root){e.preventDefault();return}
   const {bucket,item}=el.ref;
   dragging={arr:owner[bucket],item,prose:root};
   e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain','');e.stopPropagation();
  };
  grip.ondragend=()=>{dragging=null;root.querySelectorAll('.dropping').forEach(n=>n.classList.remove('dropping','after'))};
 }
 root.onmousedown=e=>{const row=rowOf(e.target);if(row)setActiveLine(row)};
 root.onfocus=()=>{const el=rowOf(window.getSelection().focusNode);setActiveLine(root.ctx.focusTarget||(root.contains(el)?el:root.firstElementChild))};
 root.onblur=()=>{requestAnimationFrame(toolState)};
 root.onclick=e=>{if(e.target.closest('a'))e.preventDefault()};
 root.oninput=e=>{if(!e.isComposing)syncProse(root)};
 root.oncompositionend=()=>syncProse(root);
 root.onpaste=e=>{
  e.preventDefault();const text=e.clipboardData.getData('text/plain').replace(/\r\n?/g,'\n');
  if(text)insertRows(root,text.split('\n'));
 };
 root.onbeforeinput=e=>{
  if(e.isComposing)return;
  if(e.inputType==='insertParagraph'||(single&&e.inputType==='insertLineBreak')){
   e.preventDefault();if(single)document.execCommand('insertLineBreak');else insertRows(root,['','']);
  }else if(e.inputType==='historyUndo'||e.inputType==='historyRedo'){
   e.preventDefault();undo(e.inputType==='historyUndo');
  }
 };
 root.ondragstart=e=>e.preventDefault();
 root.ondragover=e=>{
  e.preventDefault();e.stopPropagation();
  const row=rowOf(e.target);if(!row||dragging?.prose!==root||owner[row.ref.bucket]!==dragging.arr)return;
  root.querySelectorAll('.dropping').forEach(n=>{if(n!==row)n.classList.remove('dropping','after')});
  row.classList.add('dropping');const rect=row.getBoundingClientRect();
  row.classList.toggle('after',e.clientY>rect.top+rect.height/2);
 };
 root.ondragleave=e=>{if(!root.contains(e.relatedTarget))root.querySelectorAll('.dropping').forEach(n=>n.classList.remove('dropping','after'))};
 root.ondrop=e=>{
  e.preventDefault();e.stopPropagation();
  const row=rowOf(e.target);if(!row||dragging?.prose!==root||owner[row.ref.bucket]!==dragging.arr)return;
  const {item,arr}=dragging;dragging=null;
  const dest=arr.indexOf(row.ref.item)+Number(row.classList.contains('after'));row.classList.remove('dropping','after');
  if(arr.includes(item))move(arr,item,dest-Number(arr.indexOf(item)<dest));
 };
 return root;
}

const palettes=[
 ['雾蓝','#edf4ff','#214d88'],['青绿','#e8f6f1','#185d55'],['浅紫','#f2efff','#6446a2'],
 ['杏色','#fff3e3','#8b4e20'],['玫瑰','#fff0f3','#99395d'],['浅灰','#f0f2f6','#41526d']
];
function paletteControl(head,box,item,school){
 const colors=button(head,'配色',e=>{
  e.preventDefault();e.stopPropagation();
  const show=tray.hidden;form.querySelectorAll('.paletteTray').forEach(t=>t.hidden=true);
  if(show){head.parentNode.open=true;tray.hidden=false;chosen='';draw();highlight('');revealField(item.id+(school?'.school':'.title'))}
 },'','bare paletteBtn',school?'学校与标签配色':'公司底色和文字颜色');
 head.insertBefore(colors,head.querySelector('.grip'));
 const dot=add(colors,'span','colorDot');colors.prepend(dot);
 const tray=add(box,'div','paletteTray');tray.hidden=true;
 let chosen='';
 const base=()=>({bg:school?'#ffffff':doc.style.card,title:doc.style.headingColor,meta:doc.style.ink,tag:doc.style.tag,tagText:doc.style.tagText});
 const custom=()=>chosen?item.tagColors?.find(x=>x.label===chosen)?.palette:item.palette;
 const resolved=()=>({...base(),...item.palette,...custom()});
 function refresh(){
  const c=resolved();if(school)paintTags(box,item);
  dot.style.background=school?(item.palette?.tag||doc.style.tag):c.bg;
  dot.style.borderColor=school?(item.palette?.tagText||doc.style.tagText):(c.title+'77');
  for(const input of tray.querySelectorAll('input[data-color]')){
   const color=c[input.dataset.color];if(input.value.toLowerCase()!==color.toLowerCase())input.value=color;
  }
  const sample=tray.querySelector('.tintSample');
  if(sample){
   sample.style.background=c.bg;sample.style.color=c.title;
   const tag=sample.querySelector('span');if(tag){tag.style.background=c.tag;tag.style.color=c.tagText}
  }
 }
 function change(values,group=''){
  remember(group);
  let dest=item;
  if(chosen){
   item.tagColors??=[];dest=item.tagColors.find(x=>x.label===chosen);
   if(!dest){dest={label:chosen};item.tagColors.push(dest)}
  }
  dest.palette={...dest.palette,...values};refresh();revealField(item.id+(school?'.school':'.title'));changed();
 }
 function draw(){
  tray.replaceChildren();
  const heading=add(tray,'div','topline');
  if(school&&item.tags?.length){
   const select=add(heading,'select');select.setAttribute('aria-label','配色范围');
   select.add(new Option('本校和全部标签',''));
   for(const t of new Set(item.tags))select.add(new Option('单独设置 · '+t,t));
   select.value=chosen;select.onchange=()=>{chosen=select.value;draw()};
  }else add(heading,'h3','',school?'本校配色':'本公司配色');
  button(heading,chosen?'跟随学校':'跟随全局',()=>{
   remember();
   if(chosen)item.tagColors=(item.tagColors||[]).filter(x=>x.label!==chosen);
   else{delete item.palette;delete item.tagColors}
   refresh();changed();
  },'undo','link small');
  button(heading,'',()=>tray.hidden=true,'close','bare','收起配色');
  const row=add(tray,'div','paletteDots flex');
  for(const [label,bg,ink] of palettes){
   const b=button(row,'',()=>change(school?{tag:bg,tagText:ink}:{bg,title:ink,meta:ink}),'','tintChoice',label+(school?'标签':'公司底色'));
   b.style.setProperty('--bg1',bg);b.style.setProperty('--ink1',ink);
  }
  const sample=add(row,'div','tintSample end',school?'校名':'公司');
  if(school)add(sample,'span','cut',chosen||item.tags?.[0]||'标签');
  const grid=add(tray,'div','tintGrid');
  const options=school?(chosen?{tag:'标签底色',tagText:'标签文字'}:{tag:'标签底色',tagText:'标签文字',title:'校名颜色',meta:'正文颜色',bg:'整行底色'}):{bg:'公司底色',title:'公司名称',meta:'岗位与时间'};
  for(const [key,name] of Object.entries(options)){
   const l=add(grid,'label','mini');
   const input=add(l,'input');input.type='color';input.dataset.color=key;input.setAttribute('aria-label',name);add(l,'span','',name);
   input.oninput=()=>change({[key]:input.value},'tint'+item.id+chosen+key);
   input.onchange=()=>{if(input.value.toLowerCase()!==resolved()[key].toLowerCase())input.oninput()};
  }
  refresh();
 }
 refresh();
}
