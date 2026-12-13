// Keep the four short lists stable. An imported family is only added to its own field.
const fontNames={
 'Source Han Sans':'思源黑体','Source Han Serif':'思源宋体','Microsoft YaHei':'微软雅黑',
 DengXian:'等线',SimSun:'宋体',SimHei:'黑体',KaiTi:'楷体',FangSong:'仿宋','Noto Sans SC':'Noto Sans 简体中文'
};
const resumeFonts=[
 ['heading','中文标题与加粗',['Source Han Serif','Source Han Sans','Microsoft YaHei','DengXian']],
 ['body','中文正文',['Source Han Serif','SimSun','Microsoft YaHei','Source Han Sans','DengXian']],
 ['latin','英文与数字',['Times New Roman','TeX Gyre Termes','Arial','Calibri','Inter']],
 ['contact','联系方式',['Times New Roman','Inter','Arial','Calibri']]
];
const downloadable=new Map([['Source Han Sans','16.2 MB'],['Inter','860 KB'],['TeX Gyre Termes','300 KB']]);
const fontJobs=new Map(), fontErrors=new Map(), fieldJobs=new Map();
let fontSources={},menuScrollTop=0;
function fontName(family){return Object.hasOwn(fontNames,family)?fontNames[family]:family}
function fontSource(family){
 return ({bundled:'内置',cache:'已下载',legacy:'本地'})[fontSources[family]]||'系统';
}
function setFontCatalog(result){fonts=result.fonts;fontSources=result.sources||{}}
function missingFonts(){
 if(!doc)return [];
 return [...new Set(resumeFonts.map(([key])=>doc.style[key]).filter(name=>!fonts.includes(name)))];
}
function showFontWarning(){
 const missing=missingFonts();
 $('fontNotice').hidden=!missing.length;
 $('fontNoticeText').textContent=missing.length?'缺少 '+missing.map(fontName).join('、')+'，当前为替代字体预览。':'';
}
function openFontSettings(){
 full(false);dismissFlyout();switchTab('style');
 styleLinks.children[2].click();
 const field=resumeFonts.find(([key])=>!fonts.includes(doc.style[key]));
 if(field)$('font-'+field[0])?.focus({preventScroll:true});
}
$('fixFonts').onclick=openFontSettings;
function fontsReady(){
 if(!missingFonts().length)return true;
 openFontSettings();
 toast('请安装缺少的字体或改选可用字体，再继续操作。');
 return false;
}
function updateFontFields(){
 for(const [key,label] of resumeFonts){
  const el=$('font-'+key);
  if(!doc||!el)continue;
  const family=doc.style[key],missing=!fonts.includes(family);
  const job=fieldJobs.get(key);
  const state=job?.target===doc&&job.previous===family&&fontJobs.has(job.name)
   ?'下载中 '+fontJobs.get(job.name)+'%'
   :missing?'缺少字体':family===defaults[key]?'默认':fontSource(family);
  el.querySelector('.fontValue').textContent=fontName(family);
  el.querySelector('.fontBadge').textContent=state;
  el.classList.toggle('unavailable',missing);
  el.setAttribute('aria-label',label+'，'+fontName(family)+'，'+state);
 }
}
function invalidateFontPreview(){
 if(!doc)return;
 // Loading a face does not itself edit, autosave or create an undo step.
 previewVersion=-1;
 showFontWarning();updateFontFields();scheduleRender(0,true);
}
async function rescanFonts(el){
 if(el.disabled)return;
 el.disabled=true;el.textContent='正在刷新…';
 try{
  setFontCatalog(await call('fonts',{reload:true}));
  invalidateFontPreview();toast('已刷新本机字体');
 }finally{el.disabled=false;el.textContent='刷新本机字体'}
}
function applyFamily(key,family){
 fieldJobs.delete(key);
 if(doc.style[key]!==family)applyEdit(()=>doc.style[key]=family,false);
 else invalidateFontPreview();
 updateFontFields();showFontWarning();
}
function setDownloadState(family,percent){
 fontJobs.set(family,percent);
 updateFontFields();
 if(!flyButton||!flyout.classList.contains('fontMenu'))return;
 const item=[...flyout.querySelectorAll('.fontOption')].find(b=>b.dataset.family===family);
 if(!item)return;
 item.disabled=true;item.classList.add('loading');
 item.style.setProperty('--progress',percent+'%');
 item.querySelector('.fontState').textContent=percent===100?'正在加载':percent+'%';
}
window.chrome.webview.addEventListener('message',event=>{
 const {fontProgress,percent}=event.data;
 if(fontJobs.has(fontProgress))setDownloadState(fontProgress,percent);
});
async function installFamily(key,name,anchor){
 if(fontJobs.has(name))return;
 const job={name,target:doc,previous:doc.style[key]};
 fieldJobs.set(key,job);
 fontErrors.delete(name);setDownloadState(name,0);
 try{
  await call('getFont',{family:name});
  const result=await call('fonts',{installed:name});
  if(!result.fonts.includes(name))throw new Error('字体未能载入，请重试。');
  setFontCatalog(result);
  // Never overwrite a later choice, a different document, or a restored snapshot.
  const current=fieldJobs.get(key)===job && doc===job.target && doc?.style[key]===job.previous;
  fontJobs.delete(name);
  if(flyButton===anchor)dismissFlyout(true);
  if(current)applyFamily(key,name);
  else invalidateFontPreview();
  toast(fontName(name)+(current?' 已下载并应用':' 已下载'));
 }catch(err){
  fontErrors.set(name,err.message);toast(err.message);
 }finally{
  fontJobs.delete(name);
  if(fieldJobs.get(key)===job)fieldJobs.delete(key);
  updateFontFields();
  if(flyButton&&flyout.classList.contains('fontMenu'))renderFontMenu(flyButton);
 }
}
function drawFontFields(card){
 const header=group(card,'字体选择','edit','teal');
 const refresh=button(header,'刷新本机字体',()=>rescanFonts(refresh),'','link fontRefresh');
 for(const [key,label] of resumeFonts){
  const box=add(card,'div','field fontField'),caption=add(box,'label','',label);
  const anchor=button(box,'',()=>openFonts(anchor),'','fontTrigger',label);
  anchor.id='font-'+key;anchor.dataset.key=key;caption.htmlFor=anchor.id;
  anchor.setAttribute('aria-haspopup','dialog');anchor.setAttribute('aria-expanded','false');
  add(anchor,'span','fontValue cut');add(anchor,'span','fontBadge');
  anchor.insertAdjacentHTML('beforeend',icon('down'));
  anchor.onkeydown=e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();openFonts(anchor)}};
 }
 updateFontFields();
}
function openFonts(anchor){
 const [,label]=resumeFonts.find(([key])=>key===anchor.dataset.key);
 if(!openFlyout(anchor,label,'fontMenu'))return;
 add(flyout,'div','fontOptions');
 renderFontMenu(anchor);
}
function renderFontMenu(anchor){
 menuScrollTop=form.scrollTop;
 const [key,label,families]=resumeFonts.find(([k])=>k===anchor.dataset.key);
 const choices=[...families],selected=doc.style[key];
 if(key==='contact'&&!fonts.includes('Times New Roman'))choices.push('TeX Gyre Termes');
 if(!choices.includes(selected))choices.unshift(selected);
 const options=flyout.querySelector('.fontOptions');
 options.replaceChildren();
 for(const family of choices){
  const available=fonts.includes(family),download=downloadable.has(family);
  const failed=fontErrors.has(family);
  const hint=available?(family===defaults[key]?'默认':fontSource(family))
    :download?(failed?'重试':'下载'):'系统安装';
  const action=async()=>{
   if(available){dismissFlyout(true);applyFamily(key,family);return}
   if(download){await installFamily(key,family,anchor);return}
   dismissFlyout(true);
   await call('systemFonts');toast('安装字体后，请点击「刷新本机字体」。');
  };
  const row=button(options,'',action,'','bare fontOption',fontName(family)+' · '+hint);
  row.dataset.family=family;row.setAttribute('aria-pressed',String(family===selected));
  const check=add(row,'span','fontTick');check.innerHTML=icon('tick');
  add(row,'span','fontLabel cut',fontName(family));
  if(!available&&download)add(row,'span','fontSize',downloadable.get(family));
  const status=add(row,'span','fontState',hint);
  if(!available){
   row.classList.add('get');
   status.insertAdjacentHTML('afterbegin',icon(download?'download':'arrow'));
   if(failed){row.classList.add('retry');row.title=fontErrors.get(family);}
  }
  if(fontJobs.has(family))setDownloadState(family,fontJobs.get(family));
 }
 const rect=anchor.getBoundingClientRect();
 const width=Math.min(rect.width,470,innerWidth-24);
 flyout.style.width=width+'px';
 flyout.style.left=Math.max(10,Math.min(rect.left,innerWidth-width-10))+'px';
 flyout.style.maxHeight='none';
 const bottom=innerHeight-rect.bottom-14,top=rect.top-14;
 const above=bottom<flyout.offsetHeight&&top>bottom;
 flyout.style.maxHeight=Math.max(120,above?top:bottom)+'px';
 flyout.style.top=(above?rect.top-6-flyout.offsetHeight:rect.bottom+6)+'px';
 const current=options.querySelector('[aria-pressed=true]:not(:disabled)')||options.querySelector('button:not(:disabled)');
 current?.focus({preventScroll:true});
}
flyout.addEventListener('keydown',e=>{
 if(!flyButton||!flyout.classList.contains('fontMenu'))return;
 const nodes=[...flyout.querySelectorAll('.fontOption:not(:disabled)')];
 const i=nodes.indexOf(document.activeElement);
 const target={ArrowDown:(i+1)%nodes.length,ArrowUp:(i+nodes.length-1)%nodes.length,Home:0,End:nodes.length-1}[e.key];
 if(nodes[target]){e.preventDefault();nodes[target].focus()}
});
form.addEventListener('scroll',()=>{
 if(flyButton&&flyout.classList.contains('fontMenu')&&Math.abs(menuScrollTop-form.scrollTop)>1)dismissFlyout();
},{passive:true});
