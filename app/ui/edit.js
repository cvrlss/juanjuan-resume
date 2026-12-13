const form=$('form'),nav=$('nav'),panel=$('panelActions');
const sectionKinds={education:'教育背景',experience:'实习经历',projects:'项目经历',skills:'专业技能',entries:'自定义经历',list:'自定义列表'};
const labels={education:'学校',experience:'公司',projects:'项目',skills:'技能',entries:'经历',list:'要点'};
const firstField=k=>k==='education'?'school':isList(k)?'text':'title';
const isList=k=>['list','skills'].includes(k);
const tones={education:'teal',experience:'violet',projects:'',entries:'amber',skills:'teal',list:'violet'};
const fields=new Map();
let dragging=null;
function storeView(){
 const states=Object.fromEntries(Array.from(form.querySelectorAll('details'),e=>[e.dataset.id,e.open]));
 const el=document.activeElement;
 const selected=el.classList.contains('prose')?richPosition():el.dataset.field?[el.dataset.field,el.selectionStart,el.selectionEnd]:null;
 viewMemory.set(tab,{top:form.scrollTop,states,selected,styleAnchor:activeStyleAnchor});
}
function rebuild(){storeView();drawEditor()}
function switchTab(id){
 if(tab!==id){storeView();tab=id;lastGroup='';drawEditor()}
}
function drawEditor(){
 if(flyButton&&flyout.classList.contains("fontMenu"))dismissFlyout();
 showFontWarning();
 fields.clear();highlight('');form.replaceChildren();panel.replaceChildren();
 const sec=doc.sections.find(s=>s.id===tab);
 if(!sec&&tab!=='style')tab='profile';
 drawNav();chapter(sec?.kind||tab);
 $('heading').replaceChildren();
 $('heading').textContent=sec?sec.title||'未命名栏目':tab==='style'?'排版样式':'基本信息';
 resetFormatBar(!!sec);form.classList.toggle('documentForm',!!sec);
 styleLinks.hidden=tab!=='style';
 if(tab==='profile')drawProfile();
 else if(tab==='style')drawStyle();
 else drawSection(sec);
 const view=viewMemory.get(tab);
 for(const d of form.querySelectorAll('details'))d.open=view?.states[d.dataset.id]??d.classList.contains('record');
 growAll();form.scrollTop=view?.top||0;
 if(tab==='style')refreshStyleLinks(view?.styleAnchor??0);
 if(view?.selected){
  const [key,a,b]=view.selected,el=fields.get(key);
  if(el&&el.offsetHeight){
   if(el.classList.contains('flowline'))focusLine(el,a,b);
   else{el.focus({preventScroll:true});if(el.setSelectionRange&&a!==null)el.setSelectionRange(a,b)}
  }
 }
}
function drawNav(){
 nav.replaceChildren();
 function entry(id,kind,label,cl=''){
  const el=button(nav,'',()=>{switchTab(id);revealField(id==='profile'?'profile.name':id+'.title')},kind,(id===tab?'active ':'')+cl,label);
  el.classList.add('navItem');el.dataset.kind=kind;el.setAttribute('aria-current',id===tab?'page':'false');
  add(el,'span','navName',label);return el;
 }
 entry('profile','profile','基本信息');
 for(const sec of doc.sections){
  const el=entry(sec.id,sec.kind,sec.title||'未命名栏目',sec.hidden?'muted':'');
  el.title+=' · 拖动排序，右键管理';
  if(sec.hidden)add(el,'span','navCount').innerHTML=icon('hidden');
  else add(el,'span','navCount').dataset.count=sec.id;
  el.oncontextmenu=e=>{e.preventDefault();controls(el,doc.sections,sec,'栏目',true)};
  drag(el,el,doc.sections,sec);
 }
 const plus=button(nav,'',newSection,'plus','addSection','添加栏目');add(plus,'span','','添加栏目');
 $('style').classList.toggle('active',tab==='style');$('style').setAttribute('aria-current',tab==='style'?'page':'false');refreshCounts();
}
function register(el,key){
 fields.set(key,el);el.dataset.field=key;
 el.addEventListener('focus',()=>highlight(key));return el;
}
function jumpField(key,reveal=true){
 if(!doc)return;
 const id=key.split('.')[0];
 function owns(x){return x.id===id||['items','projects','summary','bullets'].some(k=>x[k]?.some(owns))}
 const target=id==='profile'?'profile':doc.sections.find(owns)?.id;
 if(!target)return;
 switchTab(target);
 const el=fields.get(key);if(!el)return;
 for(let n=el.parentElement;n&&n!==form;n=n.parentElement)if(n.tagName==='DETAILS')n.open=true;
 growAll();
 if(el.classList.contains('flowline')){if(reveal||document.activeElement!==el.parentNode)focusLine(el)}
 else el.focus({preventScroll:true});
 highlight(key,reveal);
 if(reveal&&form.contains(el))el.scrollIntoView({block:'center',inline:'nearest'});
}
function grow(t){
 if(!t.clientWidth)return;
 const top=form.scrollTop;
 t.style.height='auto';t.style.height=Math.min(325,t.scrollHeight+3)+'px';form.scrollTop=top;
}
function growAll(){for(const t of form.querySelectorAll('textarea'))grow(t)}
new ResizeObserver(()=>requestAnimationFrame(growAll)).observe(form);
function field(parent,obj,key,label,placeholder='',multi=false,onchange=null){
 const box=add(parent,'div','field'),id=(obj.id||'profile')+'.'+key;
 box.dataset.name=key;
 if(label){
  const l=add(box,'label','',label);l.htmlFor=id;
  const type=({phone:'phone',email:'mail',github:'link',website:'globe',date:'calendar'})[key];
  if(type)l.insertAdjacentHTML('afterbegin',icon(type));
 }
 const el=register(add(box,multi?'textarea':'input'),id);el.id=id;
 el.value=key==='tags'?(obj.tags||[]).join('、'):obj[key]||'';
 el.placeholder=placeholder;el.autocomplete='off';el.spellcheck=false;
 if(multi)el.rows=2;
 el.oninput=()=>{
  remember(id);obj[key]=key==='tags'?el.value.split(/[，,、\n]/).map(x=>x.trim()).filter(Boolean):el.value;
  if(multi)grow(el);
  if(onchange)onchange(el.value);
  changed();
 };
 return el;
}
function check(parent,label,value,change){
 const l=add(parent,'label','mini'),el=add(l,'input');el.type='checkbox';el.checked=!!value;
 add(l,'span','',label);el.onchange=()=>change(el.checked);return el;
}
function drawProfile(){
 const p=doc.profile;
 imageBox(form,p,'photo');
 let card=add(form,'div','card');
 card.classList.add('profileFields');group(card,'个人资料','profile');
 field(card,p,'name','姓名','填写姓名');
 field(card,p,'subtitle','求职意向 / 简介','如 后端开发工程师');
 card=add(form,'div','card contacts');group(card,'联系方式','link','teal');
 const row=add(card,'div','row');
 field(row,p,'phone','手机','手机号码','',()=>{if(p['phone-display']){delete p['phone-display'];fields.get('profile.phone-display').value=''}});
 field(row,p,'email','邮箱','name@example.com');
 field(card,p,'github','GitHub','https://github.com/…');
 field(card,p,'website','个人网站','https://…');
 const more=add(card,'details');more.ontoggle=()=>{if(more.open&&fields.get('profile.phone-display'))fields.get('profile.phone-display').value=p['phone-display']||''};more.dataset.id='contactLabels';
 add(more,'summary').innerHTML=icon('right')+' 自定义显示文字';
 const inside=add(more,'div','inside');
 field(inside,p,'phone-display','手机号显示文字','默认使用上方的手机号码');
 field(inside,p,'github-name','GitHub 用户名','默认从地址中读取');
 field(inside,p,'website-label','网站标题','默认使用网站地址');
}
function move(arr,item,dest){
 const from=arr.indexOf(item);
 if(from===dest||dest<0||dest>=arr.length)return;
 applyEdit(()=>{arr.splice(from,1);arr.splice(dest,0,item)});
}
function drag(grip,container,arr,item){
 grip.draggable=true;grip.ondragstart=e=>{
  e.stopPropagation();dragging={arr,item};e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain','');
 };
 grip.ondragend=()=>{dragging=null;for(const el of document.querySelectorAll('.dropping'))el.classList.remove('dropping','after')};
 container.ondragover=e=>{
  if(dragging?.arr!==arr)return;
  e.preventDefault();e.stopPropagation();const rect=container.getBoundingClientRect();
  container.classList.add('dropping');container.classList.toggle('after',e.clientY>rect.top+rect.height/2);
 };
 container.ondragleave=e=>{if(!container.contains(e.relatedTarget))container.classList.remove('dropping','after')};
 container.ondrop=e=>{
  if(dragging?.arr!==arr)return;
  e.preventDefault();e.stopPropagation();
  const target=arr.indexOf(item)+Number(container.classList.contains('after')),source=dragging.item;
  container.classList.remove('dropping','after');dragging=null;
  move(arr,source,target-Number(arr.indexOf(source)<target));
 };
}
function duplicateNode(o){
 const copy=clone(o);
 function assign(x){
  if(x.id)x.id=uid();
  for(const k of ['items','summary','bullets','projects'])for(const child of x[k]||[])assign(child);
 }
 assign(copy);return copy;
}
function controls(el,arr,item,name,isSection=false,fieldName=''){
 const i=arr.indexOf(item);
 pop(el,[
  isSection&&['重命名栏目','edit',()=>ask('重命名栏目',item.title,t=>applyEdit(()=>item.title=t))],
  i>0&&['上移','up',()=>move(arr,item,i-1)],
  i<arr.length-1&&['下移','down',()=>move(arr,item,i+1)],
  [(item.hidden?'显示':'隐藏')+name,item.hidden?'eye':'hidden',()=>applyEdit(()=>item.hidden=!item.hidden)],
  [item.pageBreak?'取消另起一页':'另起一页','split',()=>applyEdit(()=>item.pageBreak=!item.pageBreak)],
  ['复制'+name,'copy',()=>{
   const x=duplicateNode(item);
   if(isSection)x.title+=' 副本';
   applyEdit(()=>arr.splice(i+1,0,x));jumpField(x.id+'.'+(fieldName||'title'));
  }],
  ['删除'+name,'trash',()=>{
   const remove=()=>applyEdit(()=>{arr.splice(i,1);if(tab===item.id)tab=doc.sections[i]?.id||doc.sections[i-1]?.id||'profile'});
   if('text' in item){remove();return}
   const m=dialog('删除'+name+'？');add(m,'p','hint','下属内容会一起删除，可用 Ctrl+Z 撤销。');actions(m,'删除',remove);
  }]
 ]);
}
function handle(parent,container,arr,item){
 const grip=add(parent,'span','grip');grip.innerHTML=icon('grip');grip.title='拖动排序';
 drag(grip,container,arr,item);return grip;
}
function flags(parent,item){
 if(item.hidden)add(parent,'span','flag','已隐藏');
 if(item.pageBreak)add(parent,'span','flag','新页');
}
function menuButton(parent,arr,item,name,fieldName=''){
 const el=button(parent,'',e=>{e.stopPropagation();e.preventDefault();controls(el,arr,item,name,!!item.kind,fieldName)},'more','bare',name+'操作');
 return el;
}
function newSection(){
 const m=dialog('添加栏目');
 const seg=add(m,'div','kindgrid');
 let kind='entries';
 const name=add(m,'input');name.placeholder='输入栏目名称';name.maxLength=60;
 function choose(key){
  kind=key;for(const b of seg.children)b.classList.toggle('on',b.dataset.kind===key);
  name.value=key==='entries'||key==='list'?'':sectionKinds[key];
  name.placeholder=key==='list'?'如 荣誉奖项、语言能力':'如 科研经历、校园经历';
 }
 for(const k of ['entries','list','education','experience','projects','skills']){
  const b=button(seg,sectionKinds[k],()=>choose(k),k,'');b.dataset.kind=k;
 }
 const hint=add(m,'p','hint','自定义经历包含标题、日期、段落和要点。列表适合逐条填写。');
 const submit=actions(m,'添加栏目',()=>{
  if(!name.value.trim()){name.focus();return false}
  const sec={id:uid(),kind,title:name.value.trim(),items:[]};
  applyEdit(()=>doc.sections.push(sec));switchTab(sec.id);
 });
 name.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)submit.click()};
 choose(kind);name.focus();
}
function newItem(arr,kind){
 const x=isList(kind)?line(''):{id:uid(),title:'',date:'',summary:[],bullets:[],projects:[]};
 applyEdit(()=>arr.push(x));jumpField(x.id+'.'+firstField(kind));
}
function drawSection(s){
 const k=s.kind,items=s.items;
 button(panel,'添加'+labels[k],()=>newItem(items,k),'plus');
 menuButton(panel,doc.sections,s,'栏目');
 const name=$('heading');name.replaceChildren()
 const t=field(name,s,'title','','栏目名称',false,value=>{
  drawNav();
 });
 t.setAttribute('aria-label','栏目名称');t.title='点击修改栏目名称';
 const editButton=button(name,'',()=>{t.focus();t.select()},'edit','bare','重命名栏目');
 if(s.pageBreak){const flag=add(form,'div','sectionFlag');flag.innerHTML=icon('split');add(flag,'span','','此栏目另起一页')}
 if(s.hidden)add(form,'p','notice','此栏目已隐藏，预览和 PDF 中都会略过。');
 if(!items.length){
  const box=add(form,'div','card blank');
  add(box,'div','emblem '+tones[k]).innerHTML=icon(k);add(box,'h2','','还没有'+labels[k]);
  button(box,'添加'+labels[k],()=>newItem(items,k),'plus','');
  return;
 }
 if(isList(k)){
  const card=add(form,'div','listSheet');
  prose(card,s,'items');
 }else for(const item of items)drawItem(form,items,item,k);
 button(form,'添加'+labels[k],()=>newItem(items,k),'plus','wideAdd');
}
function drawItem(parent,arr,item,k,nested=false){
 const card=add(parent,'details','record'+(item.hidden?' muted':''));
 card.dataset.id=item.id;card.open=true;card.ontoggle=()=>{if(card.open)growAll()};
 const head=add(card,'summary');
 head.insertAdjacentHTML('afterbegin',icon('right'));
 const caption=k==='entries'?'标题':labels[k]+'名称';
 const title=add(head,'span','cut',item[firstField(k)]||'新'+labels[k]);
 const name=field(head,item,firstField(k),'','填写'+caption,true,v=>title.textContent=v||'新'+labels[k]);
 name.parentElement.classList.add('headName');name.rows=1;
 name.title='点击编辑'+caption;name.setAttribute('aria-label',caption);
 name.onclick=e=>e.stopPropagation();
 name.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();fields.get(item.id+'.date')?.focus()}};
 flags(head,item);handle(head,card,arr,item);menuButton(head,arr,item,labels[k],firstField(k));
 card.classList.toggle('nested',nested);
 const box=add(card,'div','inside');
 if(k==='education'||k==='experience')paletteControl(head,box,item,k==='education');
 const row=add(box,'div','dateRow');
 field(row,item,'date','时间','添加时间（选填）');
 if(k==='experience')imageBox(box,item,'logo');
 if(k==='education'){
  const tags=field(box,item,'tags','学校标签','多个标签用顿号隔开',false,()=>{box.querySelector('.paletteTray').hidden=true});
  const display=add(tags.parentElement,'div','schoolChips');display.setAttribute('aria-hidden','true');
  display.onclick=()=>tags.focus();display.title='点击修改标签';
  tags.onblur=()=>paintTags(box,item);paintTags(box,item);
  prose(box,item,'detail','专业 / 学历');
  prose(box,item,'honors','荣誉奖项');return;
 }
 if(k==='experience'){
  const meta=add(box,'div','row');field(meta,item,'detail','岗位');field(meta,item,'department','部门 / 团队');
 }
 prose(box,item,'body',k==='experience'?'公司说明':'项目内容');
 if(k==='experience'){
  const b=group(box,'实习项目','projects','violet');b.classList.add('projectBar');
  button(b,'添加项目',()=>newItem(item.projects,'projects'),'plus','link small');
  for(const project of item.projects)drawItem(box,item.projects,project,'projects',true);
 }
}
function imageBox(parent,obj,key){
 const photo=key==='photo',hidden=key+'Hidden',value=obj[key],name=photo?'证件照':'公司 Logo';
 const box=add(parent,'div',photo?'photoBox':'photoBox logo');
 const badge=add(box,'div','portrait'+(obj[hidden]?' muted':''));
 badge.tabIndex=0;register(badge,(obj.id||'profile')+'.'+key);
 if(value)add(badge,'img').src=value;else badge.innerHTML=icon(photo?'profile':'photo');
 const info=add(box,'div','picInfo');
 add(info,'h2','',name+(obj[hidden]&&value?' · 已隐藏':''));
 if(photo)add(info,'div','small',value?(obj.photoSide==='left'?'左侧':'右侧')+'  ·  '+(obj.photoHeight||55)+' pt':'选择 JPG 或 PNG 图片');
 const bar=add(info,'div','flex');
 function replace(src){applyEdit(()=>{obj[key]=src;obj[hidden]=false})}
 const upload=add(info,'input');upload.type='file';upload.accept='image/jpeg,image/png';upload.hidden=true;
 upload.onchange=async()=>{
  const f=upload.files[0];if(!f)return;
  upload.value='';
  if(f.size>20*1024*1024)return toast('请选择小于 20 MB 的 JPG 或 PNG 图片。');
  const bitmap=await createImageBitmap(f);const scale=Math.min(1,(photo?1500:900)/Math.max(bitmap.width,bitmap.height));
  const c=document.createElement('canvas');c.width=Math.max(1,Math.round(bitmap.width*scale));c.height=Math.max(1,Math.round(bitmap.height*scale));
  const ctx=c.getContext('2d');if(photo){ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height)}
  ctx.imageSmoothingQuality='high';ctx.drawImage(bitmap,0,0,c.width,c.height);bitmap.close();
  if(photo)cropPhoto(obj,c.toDataURL('image/jpeg',.94));else replace(c.toDataURL('image/png'));
 };
 const choose=button(bar,value?'更换':'上传',()=>upload.click(),'photo','');
 badge.setAttribute('aria-label',choose.textContent+name);badge.title=choose.textContent+name;
 badge.setAttribute('role','button');badge.onclick=()=>upload.click();
 badge.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();upload.click()}};
 if(photo&&value)button(bar,'裁剪',()=>cropPhoto(obj,obj.sourcePhoto||value),'crop','');
 if(!photo)button(bar,'复用',async()=>{
  await flush();const {logos}=await call('logos');
  if(!logos.length)return toast('当前简历库里还没有可复用的 Logo。');
  const m=dialog('从简历库选择 Logo'),grid=add(m,'div','logogrid');
  for(const logo of logos){
   const b=button(grid,'',()=>{m.close();replace(logo.src)},'','',logo.name||'选择 Logo');
   add(b,'img').src=logo.src;
  }
  actions(m,'关闭',()=>{},'');
 },'library','');
 if(!value)return;
 const hide=button(bar,'',()=>applyEdit(()=>obj[hidden]=!obj[hidden]),obj[hidden]?'eye':'hidden','bare',obj[hidden]?'显示':'隐藏');
 const remove=button(bar,'',()=>applyEdit(()=>{delete obj[key];if(photo){delete obj.sourcePhoto;delete obj.crop}}),'trash','bare','移除'+name);
 const opts=add(parent,'details','imageOptions'+(photo?' photoSettings':' logoSettings'));opts.dataset.id=(obj.id||'profile')+'.options';
 const summary=add(opts,'summary');
 summary.innerHTML=icon('sliders');add(summary,'span','',photo?'尺寸与位置':'调整宽度');summary.insertAdjacentHTML('beforeend',icon('down'));
 if(photo){
  const tools=add(parent,'div','photoTools');parent.insertBefore(tools,opts);
  const tune=button(tools,'尺寸与位置',()=>{opts.open=!opts.open},'sliders','bare','尺寸与位置');
  tune.insertAdjacentHTML('beforeend',icon('down'));tune.setAttribute('aria-expanded','false');
  opts.ontoggle=()=>tune.setAttribute('aria-expanded',String(opts.open));
  tools.append(hide,remove);
 }
 const inner=add(opts,'div','inside');
 if(photo){
  const row=add(inner,'div','flex');
  const seg=add(row,'div','segment');
  for(const side of ['left','right'])button(seg,side==='left'?'左侧':'右侧',()=>applyEdit(()=>obj.photoSide=side),'',(obj.photoSide||'right')===side?'on':'');
  check(row,'圆角',obj.rounded,v=>applyEdit(()=>obj.rounded=v,false));
 }
 if(photo){
  setting(inner,obj,'photoHeight','照片高度',36,96,1,'pt',55);
  inner.addEventListener('input',()=>{info.querySelector('.small').textContent=(obj.photoSide==='left'?'左侧':'右侧')+'  ·  '+(obj.photoHeight||55)+' pt'});
 }
 else setting(inner,obj,'logoWidth','标志宽度',12,80,1,'pt',45);
}
async function cropPhoto(obj,source){
 const img=new Image();img.src=source;await img.decode();
 const m=dialog('裁剪证件照');
 add(m,'p','hint','拖动图片调整位置，用滑块放大或缩小。');
 const canvas=add(m,'canvas');canvas.width=468;canvas.height=600;
 const ctx=canvas.getContext('2d'),ratio=Math.max(canvas.width/img.width,canvas.height/img.height);
 const zoom=add(m,'input');zoom.type='range';zoom.min=1;zoom.max=4;zoom.step=.01;zoom.setAttribute('aria-label','缩放证件照');
 const crop=source===obj.sourcePhoto?obj.crop:null;
 let x=Number(crop?.x)||0,y=Number(crop?.y)||0,pointer;
 zoom.value=crop?.z||1;
 function paint(){
  const w=img.width*ratio*zoom.value,h=img.height*ratio*zoom.value;
  const dx=(w-canvas.width)/2,dy=(h-canvas.height)/2;
  x=Math.min(dx,Math.max(-dx,x));y=Math.min(dy,Math.max(-dy,y));
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.imageSmoothingQuality='high';
  ctx.drawImage(img,x-dx,y-dy,w,h);
 }
 zoom.oninput=paint;paint();
 canvas.onpointerdown=e=>{pointer=[e.clientX,e.clientY,x,y];canvas.setPointerCapture(e.pointerId)};
 canvas.onpointermove=e=>{
  if(!pointer)return;const r=canvas.width/canvas.clientWidth;
  x=pointer[2]+(e.clientX-pointer[0])*r;y=pointer[3]+(e.clientY-pointer[1])*r;paint();
 };
 canvas.onlostpointercapture=()=>pointer=null;
 actions(m,'使用照片',()=>applyEdit(()=>{
  obj.photo=canvas.toDataURL('image/jpeg',.94);obj.sourcePhoto=source;obj.photoHidden=false;obj.crop={x,y,z:+zoom.value};
 }));
}
