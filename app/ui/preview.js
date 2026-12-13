const paper=$('paper');
const a4Width=794,a4Height=1123; // A4 at 96 CSS pixels per inch
let structuralChange=0,pageTarget=null;
let focused='',pageNo=0,scale=1,mode='auto',latest=null,renderTimer,rendering=false,renderAgain=false,urls=[],previewVersion=-1;
function release(arr){for(const url of arr)URL.revokeObjectURL(url)}
function inflate(b64){
 const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(b64):Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
 return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')));
}
async function unpackPage(packet,previous){
 const text=await inflate(packet.data).text();
 if(!packet.order)return {blob:new Blob([text],{type:'image/svg+xml'}),glyphs:[]};
 const segments=text.split('\0');
 let cursor=1;
 const glyphs=packet.order.map(n=>n===-1?segments[cursor++]:previous?.glyphs[n]);
 if(cursor!==segments.length-1||glyphs.some(s=>!s))throw new Error('预览字形需要刷新。');
 const svg=segments[0]+glyphs.join('</symbol>')+'</symbol>'+segments.at(-1);
 return {blob:new Blob([svg],{type:'image/svg+xml'}),glyphs};
}
async function svgURL(data){
 return URL.createObjectURL(data.blob||new Blob([await inflate(data).blob()],{type:'image/svg+xml'}));
}
function scheduleRender(delay=0,structural=false){
 if(structural)structuralChange++;
 if(rendering){renderAgain=true;return}
 if(renderTimer!=null&&delay>0)return;
 clearTimeout(renderTimer);renderTimer=setTimeout(()=>{renderTimer=null;render()},delay);
}
function clearPages(){
 structuralChange++;
 clearTimeout(renderTimer);renderTimer=null;release(urls);urls=[];latest=null;previewVersion=-1;focused='';pageNo=0;pageTarget=null;
 paper.replaceChildren();error('');paper.classList.remove('stale');
 mode='auto';scale=1;updateZoomControls();
 $('count').textContent='– / –';$('count').disabled=true;$('renderStatus').textContent='正在排版';
 $('audit').classList.remove('warn');$('audit').querySelector('svg').outerHTML=icon('check');
 $('prev').disabled=$('next').disabled=true;
}
async function render(){
 if(!doc||version===previewVersion)return;
 if(rendering){renderAgain=true;return}
 const v=version,key=doc.id,epoch=structuralChange,prev=latest,created=[];rendering=true;
 try{
  const result=await call('preview',{state:doc,live:true,known:prev?.hashes||[]});
  if(doc?.id!==key||epoch!==structuralChange)return;
  const nodes=[],next=[];
  await Promise.all(result.pages.map(async(bytes,index)=>{
   if(bytes===null){
    result.pages[index]=prev.pages[index];nodes[index]=paper.children[index];next[index]=urls[index];return;
   }
   const page=document.createElement('div');nodes[index]=page;page.className='page';
   const img=add(page,'img');img.alt='第 '+(index+1)+' 页';
   for(const [field,x,y,w,h] of result.regions[index]){
    const el=add(page,'div','hit');el.dataset.key=field;
    el.style.cssText='left:'+x/5.952756+'%;top:'+y/8.418898+'%;width:'+w/5.952756+'%;height:'+h/8.418898+'%';
    el.title='点击编辑此处内容';
   }
   result.pages[index]=await unpackPage(bytes,prev?.pages[index]);
   const url=await svgURL(result.pages[index]);created.push(url);next[index]=url;
   await new Promise((ok,fail)=>{img.onload=ok;img.onerror=()=>fail(new Error('页面图像加载失败。'));img.src=url});
  }));
  if(doc?.id!==key||epoch!==structuralChange)return;
  const top=paper.scrollTop,left=paper.scrollLeft;
  for(const [i,page] of nodes.entries()){
   const old=paper.children[i];if(!old)paper.append(page);else if(old!==page)old.replaceWith(page);
  }
  while(paper.children.length>nodes.length)paper.lastElementChild.remove();
  release(urls.filter((url,i)=>url!==next[i]));urls=next;created.length=0;
  latest=result;previewVersion=v;paper.classList.remove('stale');error('');showFontWarning();
  layoutPages(false);paper.scrollTop=top;paper.scrollLeft=left;
  const audit=$('audit'),n=result.issues.length;
  if(audit.classList.contains('warn')!==!!n)audit.querySelector('svg').outerHTML=icon(n?'warn':'check');
  audit.classList.toggle('warn',!!n);
  $('renderStatus').textContent=n?n+' 条排版提示':'实时预览';
  highlight(focused,form.contains(document.activeElement));countPages();
 }catch(e){
  if(v===version){
   paper.classList.add('stale');error('预览更新失败  ·  '+e.message);
   $('renderStatus').textContent='待修正';$('audit').classList.add('warn');
  }
 }finally{
  release(created);rendering=false;
  if(renderAgain){renderAgain=false;if(doc&&previewVersion!==version)render()}
 }
}
function layoutPages(keep=true){
 if(!paper.children.length||!paper.clientWidth)return;
 paper.classList.toggle('byPage',mode==='page');
 const old=paper.firstElementChild.offsetHeight+22;
 const cs=getComputedStyle(paper);
 const width=paper.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight);
 const h=paper.clientHeight-parseFloat(cs.paddingTop)-parseFloat(cs.paddingBottom);
 const fitWidth=width/a4Width;
 // Only an explicit fit-to-width or manual zoom should enlarge the page on a wide screen.
 if(mode==='auto')scale=Math.min(1,fitWidth);
 else if(mode==='width')scale=fitWidth;
 else if(mode==='page')scale=Math.min(fitWidth,h/a4Height);
 for(const page of paper.children)page.style.width=a4Width*scale+'px';
 updateZoomControls();
 if(keep&&old)paper.scrollTop=paper.scrollTop*(paper.firstElementChild.offsetHeight+22)/old;
 countPages();
}
function updateZoomControls(){
 $('zoom').textContent=Math.round(scale*100)+'%';
 $('fit').setAttribute('aria-pressed',String(mode==='page'));$('fit').title=mode==='page'?'适应宽度':'适应整页';
 $('fit').setAttribute('aria-label',$('fit').title);
}
new ResizeObserver(()=>requestAnimationFrame(()=>layoutPages())).observe(paper);
function countPages(){
 const total=paper.children.length;if(!total)return;
 const step=paper.children[0].offsetHeight+22;
 // A click changes the page immediately, including when several pages fit in the viewport.
 if(pageTarget&&(Math.abs(paper.scrollTop-pageTarget.top)>1||step!==pageTarget.step||pageTarget.index>=total))pageTarget=null;
 const anchor=paper.scrollTop+Math.min(paper.clientHeight,step)*.45;
 pageNo=pageTarget?.index??Math.min(total-1,Math.max(0,Math.floor(anchor/step)));
 const label=(pageNo+1)+' / '+total;
 if($('count').textContent!==label){
  $('count').textContent=label;
  $('count').setAttribute('aria-label','第 '+(pageNo+1)+' 页，共 '+total+' 页。查看所有页面');
 }
 $('count').disabled=false;$('prev').disabled=pageNo===0;$('next').disabled=pageNo>=total-1;
 updatePagePicker();
}
paper.onscroll=countPages;
function goPage(index){
 if(!paper.children[index])return;
 const step=paper.firstElementChild.offsetHeight+22;
 paper.scrollTop=index*step;
 pageTarget={index,step,top:paper.scrollTop};
 countPages();
}
$('prev').onclick=()=>goPage(pageNo-1);$('next').onclick=()=>goPage(pageNo+1);
function zoom(m,delta=0){mode=m;scale=Math.min(2.4,Math.max(.3,scale+delta));layoutPages()}
$('zoom').onclick=()=>zoom('auto');$('fit').onclick=()=>zoom(mode==='page'?'width':'page');
$('more').onclick=()=>zoom('manual',.1);$('less').onclick=()=>zoom('manual',-.1);
paper.addEventListener('wheel',e=>{if(e.ctrlKey){e.preventDefault();zoom('manual',e.deltaY<0?.1:-.1)}},{passive:false});
function full(toggle){
 if(document.body.classList.contains('expanded')===toggle)return;
 document.body.classList.toggle('expanded',toggle);
 if(!toggle&&localStorage.width)setWidth(+localStorage.width);
 const el=$('full');svgInto(el,toggle?'exitFull':'full');
 el.title=toggle?'退出全屏 Esc':'全屏预览，Esc 退出';el.setAttribute('aria-label',el.title);layoutPages();
}
$('full').onclick=()=>full(!document.body.classList.contains('expanded'));
function highlight(key,reveal=true){
 focused=key;
 for(const el of paper.querySelectorAll('.focus'))el.classList.remove('focus');
 if(!key)return;
 const hits=paper.querySelectorAll('[data-key="'+key+'"]');
 for(const el of hits)el.classList.add('focus');
 if(reveal)revealField(key);
}
function revealField(key){
 const hit=paper.querySelector('[data-key="'+key+'"]');if(!hit)return;
 const r=hit.getBoundingClientRect(),b=paper.getBoundingClientRect();
 if(r.top<b.top+16||r.bottom>b.bottom-16)paper.scrollTop+=r.top-b.top-b.height*.25;
 if(r.left<b.left||r.right>b.right)paper.scrollLeft+=r.left-b.left-30;
}
paper.onmousedown=e=>{const key=e.target.dataset.key;if(key){e.preventDefault();full(false);jumpField(key)}else highlight('')};
$('audit').onclick=()=>{
 const m=dialog('排版检查');
 if(!latest||previewVersion!==version){add(m,'p','hint','当前排版尚未更新，请稍后检查。')}
 else{
  add(m,'p','hint','A4  ·  当前 '+latest.pages.length+' 页  /  目标 '+doc.style.target+' 页');
  if(!latest.issues.length)add(m,'p','','未发现越界、孤立标题或分页问题。');
  for(const [key,text] of latest.issues){
   const row=add(m,'div','manageRow');add(row,'span','',text);
   if(key)button(row,'定位',()=>{m.close();full(false);jumpField(key)},'right');
  }
 }
 actions(m,'调整排版',()=>{full(false);switchTab('style')},'关闭');
};
