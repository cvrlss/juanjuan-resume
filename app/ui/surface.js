// Window-only preferences. These keys never become part of a resume.
const themes={sky:'晴空蓝',iris:'鸢尾紫',jade:'松石青',night:'深海夜'};
const canvases={dots:'点阵',grid:'网格',plain:'纯色'};
const html=document.documentElement;
function preference(key,values,fallback){
 const name=localStorage.getItem('ui.'+key);
 html.dataset[key]=Object.hasOwn(values,name)?name:fallback;
}
preference('theme',themes,'sky');preference('canvas',canvases,'dots');
const flyout=add(document.body,'div','flyout');
flyout.setAttribute('role','dialog');flyout.hidden=true;
let flyButton=null;
function dismissFlyout(focus=false){
 if(!flyButton)return;
 const previous=flyButton;previous.setAttribute('aria-expanded','false');
 flyout.hidden=true;flyout.replaceChildren();flyButton=null;
 if(focus&&previous.isConnected)previous.focus({preventScroll:true});
}
function positionFlyout(){
 if(!flyButton)return;
 const r=flyButton.getBoundingClientRect(),width=flyout.offsetWidth;
 const x=flyButton===$('count')?r.x+(r.width-width)/2:r.right-width;
 flyout.style.left=Math.max(10,Math.min(x,innerWidth-width-10))+'px';
 flyout.style.top=r.bottom+10+'px';
 flyout.style.maxHeight=(innerHeight-r.bottom-26)+'px';
}
function openFlyout(anchor,label,cls){
 if(flyButton===anchor){dismissFlyout(true);return false}
 dismissFlyout();$('menu').hidden=true;flyButton=anchor;anchor.setAttribute('aria-expanded','true');
 flyout.className='flyout '+cls;flyout.setAttribute('aria-label',label);
 const row=add(flyout,'div','topline');add(row,'h2','',label);
 button(row,'',()=>dismissFlyout(true),'close','bare','关闭');
 flyout.hidden=false;return true;
}
document.addEventListener('pointerdown',e=>{
 if(!flyout.contains(e.target)&&!flyButton?.contains(e.target))dismissFlyout();
},true);
document.addEventListener('focusin',e=>{
 if(!flyout.contains(e.target)&&!flyButton?.contains(e.target))dismissFlyout();
});
window.addEventListener('resize',()=>dismissFlyout());
$('appearance').onclick=()=>{
 if(!openFlyout($('appearance'),'外观设置','appearanceMenu'))return;
 add(flyout,'p','hint','只改变软件窗口，简历和 PDF 保持原样。');
 const swatches=add(flyout,'div','themes');
 const canvasBox=add(flyout,'div','canvasSettings');
 function options(root,key,values){
  const choose=id=>{
   html.dataset[key]=id;localStorage.setItem('ui.'+key,id);
   for(const el of root.children)el.setAttribute('aria-pressed',String(el.dataset.choice===id));
  };
  for(const [id,text] of Object.entries(values)){
   const el=button(root,'',()=>choose(id),'','',text);el.dataset.choice=id;
   el.setAttribute('aria-pressed',String(html.dataset[key]===id));
   if(key==='theme'){
    const sample=add(el,'span','themeView');sample.dataset.theme=id;
    add(sample,'span','themeNav');add(sample,'span','themeEdit');add(sample,'span','themePaper');
   }else add(el,'span','pattern').dataset.canvas=id;
   add(el,'span','',text);add(el,'span','chosen').innerHTML=icon('tick');
  }
 }
 options(swatches,'theme',themes);
 add(canvasBox,'h3','','预览画布');
 options(add(canvasBox,'div','canvasList'),'canvas',canvases);
 positionFlyout();swatches.querySelector('[aria-pressed=true]').focus({preventScroll:true});
};
function updatePagePicker(){
 if(flyButton!==$('count'))return;
 const grid=flyout.querySelector('.pageGrid');
 if(!grid)return;
 if(grid.children.length!==urls.length){
  grid.replaceChildren();
  for(let i=0;i<urls.length;i++){
   const el=button(grid,'',()=>{goPage(i);dismissFlyout(true)},'','','跳到第 '+(i+1)+' 页');
   const img=add(el,'img');img.loading='lazy';img.alt='';
   add(el,'span','','第 '+(i+1)+' 页');
  }
 }
 for(const [i,el] of Array.from(grid.children).entries()){
  const img=el.querySelector('img');
  if(img.src!==urls[i])img.src=urls[i];
  el.setAttribute('aria-pressed',String(i===pageNo));
 }
}
$('count').onclick=()=>{
 if(!urls.length||!openFlyout($('count'),'页面导航','pagesMenu'))return;
 add(flyout,'div','pageGrid');updatePagePicker();positionFlyout();
 const active=flyout.querySelector('[aria-pressed=true]');
 active?.focus({preventScroll:true});active?.scrollIntoView({block:'nearest'});
};
function showShortcuts(){
 const m=dialog('快捷键与操作');m.classList.add('shortcuts');
 for(const [title,rows] of [
  ['编辑文字',[['加粗','Ctrl','B'],['斜体','Ctrl','I'],['下划线','Ctrl','U'],['插入或编辑链接','Ctrl','K'],['段内换行','Shift','Enter']]],
  ['卷卷简历',[['撤销 / 重做','Ctrl','Z / Y'],['保存工程','Ctrl','S'],['缩放预览','Ctrl','滚轮'],['关闭弹层或退出全屏','Esc']]]
 ]){
  const section=add(m,'div','shortcutList');add(section,'h3','',title);
  for(const [label,...keys] of rows){
   const row=add(section,'div','mini');add(row,'span','',label);
   for(const key of keys)add(row,'kbd','',key);
  }
 }
 add(m,'p','hint','点击右侧文字可定位到编辑区。拖动中间的分隔线可调整宽度，双击可还原。');
}
$('shortcuts').onclick=showShortcuts;
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&flyButton){
  e.preventDefault();e.stopImmediatePropagation();dismissFlyout(true);return;
 }
 if(e.key==='Escape'&&!$('menu').hidden){
  e.preventDefault();e.stopImmediatePropagation();$('menu').hidden=true;return;
 }
 if(e.key==='?'&&!e.isComposing&&!e.ctrlKey&&!e.altKey&&!$('modal').open&&doc&&
     !e.target.closest('input,textarea,select,[contenteditable=true]')){
  dismissFlyout();$('menu').hidden=true;showShortcuts();e.preventDefault();
 }
},true);
function setEditorVisibility(show){
 dismissFlyout();
 for(const id of ['docbar','editTools','docActions'])$(id).hidden=!show;
 $('work').hidden=!show;$('library').hidden=show;$('homebar').hidden=show;
 document.body.classList.toggle('browsing',!show);
}
function svgInto(node,key){
 node.innerHTML=icon(key);
}
function chapter(kind){
 $('editor').dataset.section=kind;
 svgInto($('chapterIcon'),kind);
}
function refreshCounts(){
 if(!doc)return;
 for(const s of doc.sections){
  const badge=nav.querySelector('[data-count="'+s.id+'"]');
  if(!badge)continue;
  const count=s.items.filter(x=>!x.hidden&&(typeof x.text!=='string'||x.text.trim())).length;
  if(badge.textContent!==String(count))badge.textContent=count;
  badge.classList.toggle('unused',!count);
 }
}


function paintTags(box,item){
 const display=box.querySelector('.schoolChips');if(!display)return;
 display.replaceChildren();
 for(const label of item.tags||[]){
  const c={...item.palette,...item.tagColors?.find(t=>t.label===label)?.palette};
  const token=add(display,'span','',label);
  token.style.background=c.tag||doc.style.tag;token.style.color=c.tagText||doc.style.tagText;
 }
 display.parentElement.classList.toggle('tagged',!!display.children.length);
 if(display.children.length)display.insertAdjacentHTML('beforeend',icon('edit'));
}
