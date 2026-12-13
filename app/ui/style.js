const sizeSettings=[
 ['nameSize','姓名',14,22,.5],['sectionSize','栏目标题',11,16,.5],
 ['entrySize','条目标题',10,14,.5],['bodySize','正文',9,12,.5]
];
const spacing=[
 ['leading','行间距',1,8,.1],['paragraph','段间距',0,14,.5],['sectionGap','栏目间距',2,24,.5],
 ['itemGap','条目间距',0,20,.5],['bulletGap','要点间距',0,14,.5],
 ['marginX','左右页边距',6,30,.5,'mm'],['marginY','上下页边距',6,30,.5,'mm']
];
const presets={'紧凑':[2.6,2,7,5,3,11,9],'标准':[3.8,4,10,8,4.5,14,11],'舒展':[5,6,13,11,6,18,15]};
function setting(parent,obj,key,label,min,max,step,unit='pt',fallback=null){
 const row=add(parent,'div','setting');const caption=add(row,'label','',label);
 const bar=add(row,'input'),n=add(row,'input');const factor=key==='density'?100:1;
 function current(){return +(((obj[key]??fallback)*factor).toFixed(3))}
 Object.assign(bar,{type:'range',min,max,step,value:current()});
 Object.assign(n,{type:'number',min,max,step,value:current()});
 n.id=(obj.id||'settings')+'-'+key;caption.htmlFor=n.id;bar.setAttribute('aria-label',label);
 add(row,'span','unit',unit);
 const fill=()=>bar.style.setProperty('--fill',((current()-min)*100/(max-min))+'%');
 fill();
 function set(v){
  v=+Math.max(min,Math.min(max,min+Math.round((v-min)/step)*step)).toFixed(3);
  if(v===current())return;
  remember(n.id);obj[key]=v/factor;fill();changed();
  if(spacing.some(p=>p[0]===key))for(const b of form.querySelectorAll('.presets button'))b.classList.toggle('on',spacing.every(([k],i)=>obj[k]===presets[b.textContent][i]));
 }
 bar.oninput=()=>{set(+bar.value);n.value=current()};
 n.oninput=()=>{if(n.value!==''&&n.validity.valid){set(+n.value);bar.value=current()}};
 n.onblur=()=>{if(n.value!=='')set(+n.value);n.value=bar.value=current()};
 n.onkeydown=e=>{if(e.key==='Enter')n.blur()};
}
// These are local anchors in a single scrolling sheet. They do not edit style data.
const styleLinks=$('styleLinks');
let activeStyleAnchor=0,anchorTop=0;
function refreshStyleLinks(selected){
 if(styleLinks.hidden||!form.children.length)return;
 const top=form.getBoundingClientRect().top;
 const cards=Array.from(form.children);
 if(selected==null){
  if(Math.abs(anchorTop-form.scrollTop)<1)return;
  const end=form.scrollTop+form.clientHeight>=form.scrollHeight-2;
  selected=end?cards.length-1:Math.max(0,cards.findLastIndex(x=>x.getBoundingClientRect().top<=top+40));
 }
 activeStyleAnchor=selected;anchorTop=form.scrollTop;
 for(const [i,b] of Array.from(styleLinks.children).entries()){
  b.setAttribute('aria-current',i===selected?'location':'false');
 }
}
form.addEventListener('scroll',()=>refreshStyleLinks(),{passive:true});
for(const [i,label] of ['布局','字号','字体','配色','间距'].entries()){
 const b=button(styleLinks,label,()=>{
  const card=form.children[i];if(!card)return;
  form.scrollTop+=card.getBoundingClientRect().top-form.getBoundingClientRect().top-(i===0?20:0);
  refreshStyleLinks(i);
  card.querySelector('h2')?.focus({preventScroll:true});
 },'','bare');
 b.setAttribute('aria-controls','stylePart'+i);
}
const fontNames={
 'Source Han Sans':'思源黑体','Source Han Serif':'思源宋体','Microsoft YaHei':'微软雅黑',
 DengXian:'等线',SimSun:'宋体',SimHei:'黑体',KaiTi:'楷体',FangSong:'仿宋','Noto Sans SC':'Noto Sans 简体中文'
};
const resumeFonts=[
 ['heading','中文标题与加粗',['Source Han Sans','Microsoft YaHei','DengXian','Source Han Serif']],
 ['body','中文正文',['Source Han Serif','SimSun','Microsoft YaHei','Source Han Sans','DengXian']],
 ['latin','英文与数字',['TeX Gyre Termes','Times New Roman','Arial','Calibri','Inter']],
 ['contact','联系方式',['Inter','Arial','Calibri','Times New Roman']]
];
function drawStyle(){
 const s=doc.style;
 button(panel,'恢复默认',()=>{
  const m=dialog('恢复默认排版？');add(m,'p','hint','字体、字号、颜色和间距会恢复到初始值，简历内容保持不变。');
  actions(m,'恢复默认',()=>applyEdit(()=>doc.style=clone(defaults)));
 },'undo','bare small');
 let card=add(form,'div','card layoutCard');
 group(card,'页面布局','grid');
 const bar=add(card,'div','segment presets');
 for(const [name,vals] of Object.entries(presets)){
  const chosen=spacing.every(([k],i)=>s[k]===vals[i]);
  button(bar,name,()=>applyEdit(()=>spacing.forEach(([k],i)=>s[k]=vals[i])),'',chosen?'on':'');
 }
 add(card,'p','hint','预设只调整间距和页边距。');
 const row=add(card,'div','topline');
 const target=add(row,'div','segment');
 for(const count of [1,2])button(target,count+' 页',()=>applyEdit(()=>s.target=count),'',s.target===count?'on':'');
 button(row,'试排到 '+s.target+' 页',()=>fitPreview(),'fit','primary');
 card=add(form,'div','card');group(card,'分级字号','style','violet');
 for(const params of sizeSettings)setting(card,s,...params);
 add(card,'div','sep');
 setting(card,s,'density','整体比例',85,120,.5,'%');
 add(card,'div','small','同级文字共用字号。整体比例会同步缩放字号和间距。');
 card=add(form,'div','card');group(card,'字体选择','edit','teal');
 for(const [key,label,families] of resumeFonts){
  const box=add(card,'div','field'),caption=add(box,'label','',label);
  const select=add(box,'select');select.id='font-'+key;caption.htmlFor=select.id;
  select.setAttribute('aria-label',label);
  const current=s[key];
  // An imported choice belongs to this field only. Viewing the menu never rewrites the document.
  const options=families.filter(f=>fonts.includes(f));
  if(!options.includes(current))options.unshift(current);
  for(const family of options){
   const suffix=!fonts.includes(family)?'（本机缺少）':!families.includes(family)?'（原字体）':family===defaults[key]?'（默认）':'';
   select.add(new Option((fontNames[family]||family)+suffix,family));
  }
  select.value=current;
  select.onchange=()=>{if(select.value!==s[key])applyEdit(()=>s[key]=select.value,false)};
 }
 card=add(form,'div','card');group(card,'全局颜色','color','amber');
 add(card,'p','hint','在学校或公司名称旁点「配色」，可以单独设置该条目。');
 const grid=add(card,'div','colorGrid');
 for(const [key,label] of Object.entries({ink:'正文',headingColor:'标题文字',accent:'联系方式',tagText:'学校标签文字',tag:'学校标签底色',card:'公司底色',rule:'分隔线'})){
  const row=add(grid,'label','swatch'),color=add(row,'input');color.type='color';color.value=s[key];color.setAttribute('aria-label',label);
  const caption=add(row,'span','swatchLabel',label),hex=add(caption,'span','hex',s[key].toUpperCase());
  color.oninput=()=>{remember('color.'+key);s[key]=color.value;hex.textContent=color.value.toUpperCase();changed()};
 }
 card=add(form,'div','card');group(card,'间距和页边距','sliders');
 for(const params of spacing)setting(card,s,...params);
 for(const [i,section] of Array.from(form.children).entries()){
  section.id='stylePart'+i;
  section.querySelector('h2').tabIndex=-1;
 }
}
function collectBreaks(doc){
 const result=[];
 function walk(it){
  if(it.hidden)return;
  if(it.pageBreak)result.push(it);
  for(const k of ['sections','items','summary','bullets','projects'])for(const x of it[k]||[])walk(x);
 }
 walk(doc);return result;
}
function* trialStyles(initial){
 const s={...initial};
 for(const [begin,end] of [[0,5],[5,7]]){
  const base={...s};
  for(const part of [.33,.66,1]){
   for(let i=begin;i<end;i++){
    const [k,,min,,step]=spacing[i],floor=[1.6,1,4,2,1,8,7][i];
    const diff=Math.max(0,base[k]-Math.max(min,floor));
    s[k]=+(base[k]-Math.round(part*diff/step)*step).toFixed(2);
   }
   yield {...s};
  }
 }
 while(true){
  let diff=false;
  for(const [key,,min] of sizeSettings){
   const floor=Math.max(min,Math.ceil(18/s.density)/2);
   if(s[key]-.5>=floor){s[key]-=.5;diff=true}
  }
  if(!diff)return;
  yield {...s};
 }
}
async function fitPreview(noBreaks=false){
 const m=dialog('试排到 '+doc.style.target+' 页',true),v=version;
 const info=add(m,'p','hint','正在测量当前版面…');
 const before=clone(doc),trial=clone(doc),breaks=collectBreaks(trial);
 if(noBreaks)for(const x of breaks)x.pageBreak=false;
 const cancel=button(m,'取消试排',()=>m.close(),'','');
 const alive=()=>m.open&&info.isConnected&&version===v;
 const orig=previewVersion===v?latest:await call('preview',{state:before});
 if(!alive())return;
 if(orig.pages.length<=trial.style.target){info.textContent='当前共 '+orig.pages.length+' 页，已经符合目标，无需压缩。';cancel.textContent='关闭';return}
 let best=trial.style,bestCount=orig.pages.length;
 if(noBreaks)bestCount=(await call('measure',{state:trial})).count;
 let last=JSON.stringify(best);
 if(bestCount>trial.style.target)for(const candidate of trialStyles(trial.style)){
  if(!alive())return;
  const sig=JSON.stringify(candidate);if(sig===last)continue;last=sig;
  trial.style=candidate;
  info.textContent='当前 '+orig.pages.length+' 页，正在试排'+(candidate.bodySize!==before.style.bodySize?'字号':'间距和页边距')+'…';
  const {count}=await call('measure',{state:trial});
  if(count<bestCount){best=candidate;bestCount=count}
  if(count<=candidate.target)break;
 }
 if(!alive())return;
 trial.style=best;
 cancel.remove();
 if(bestCount>trial.style.target){
  info.textContent='当前 '+orig.pages.length+' 页。保留全部内容和最小字号后，暂时无法排到 '+trial.style.target+' 页。原排版已保留。';
  if(breaks.length&&!noBreaks)button(m,'试试取消 '+breaks.length+' 处手动分页',()=>fitPreview(true),'split','');
  actions(m,'关闭',()=>{},'');return;
 }
 const after=await call('preview',{state:trial});
 if(!alive())return;
 const changes=[];
 for(const [k,name,,,,unit] of [...spacing,...sizeSettings])if(before.style[k]!==best[k])changes.push(name+' '+before.style[k]+' → '+best[k]+' '+(unit||'pt'));
 if(noBreaks)changes.push('取消 '+breaks.length+' 处手动分页');
 info.textContent='';info.className='changes';for(const change of changes)add(info,'span','',change);
 const compare=add(m,'div','compare'),tmp=[];
 m.addEventListener('close',()=>release(tmp),{once:true});
 for(const [label,res] of [['当前',orig],['试排',after]]){
  const col=add(compare,'div');add(col,'h3','',label+' · '+res.pages.length+' 页');
  for(const p of res.pages){
   const src=await svgURL(p);if(!alive()){URL.revokeObjectURL(src);return}
   tmp.push(src);add(col,'img').src=src;
  }
 }
 for(const [,text] of after.issues)add(m,'p','notice',text);
 actions(m,'应用试排',()=>applyEdit(()=>doc=trial),'保留原排版');
}
