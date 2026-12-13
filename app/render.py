import gzip, xml.etree.ElementTree as ET
import base64, copy, hashlib, json, math, re, shutil, sys, tempfile, time
from pathlib import Path
from urllib.parse import urlsplit
import typst
from library import Library, validate, ensure, read

BASE=Path(__file__).resolve().parent
TOKENS=re.compile(r"\[([^\]\n]+)\]\((https?://[^\s)]+)\)|\*\*|__|\+\+|\*")
def runs(text,flags=None):
    result=[]
    active=dict(flags or {})
    cursor=0
    def emit(t):
        if t:result.append(dict(active,t=t))
    for m in TOKENS.finditer(text):
        emit(text[cursor:m.start()])
        token=m.group()
        cursor=m.end()
        if m.group(1):
            result.extend(runs(m.group(1),dict(active,url=m.group(2))))
        else:
            if token=="++" and not active.get("u") and re.search(r"\b[Cc]$",text[:m.start()]):
                emit(token)
                continue
            k={"**":"b","__":"u","++":"u","*":"i"}[token]
            if active.get(k):active.pop(k)
            elif text.find(token,cursor)!=-1:active[k]=True
            else:emit(token)
    emit(text[cursor:])
    return result

def inline(obj,key):
    pieces=obj.get("rich",{}).get(key)
    return pieces if pieces is not None else runs(obj.get(key,""))

def styled_doc(doc):
    # Translate the old inline syntax on open. Nothing is saved until the user makes an edit.
    def convert(obj,key):
        if key not in obj or key in obj.get("rich",{}):return
        parts=runs(obj[key])
        plain="".join(p["t"] for p in parts)
        if plain!=obj[key] or any(len(p)>1 for p in parts):
            obj.setdefault("rich",{})[key]=parts
            obj[key]=plain
    def walk(row,school=False):
        convert(row,"text")
        if school:
            convert(row,"detail")
            convert(row,"honors")
        for key in ("projects","summary","bullets"):
            for child in row.get(key,[]):walk(child)
    for sec in doc["sections"]:
        for row in sec["items"]:walk(row,sec["kind"]=="education")
    return doc

def slice_runs(pieces,a,b):
    pos=0
    result=[]
    for p in pieces:
        end=pos+len(p["t"])
        if pos<b and end>a:
            text=p["t"][max(0,a-pos):b-pos]
            if text:result.append(dict(p,t=text))
        pos=end
        if pos>=b:break
    return result

def web_link(s):
    address=s.strip()
    if not address.lower().startswith(("https://","http://")):address="https://"+address
    ensure(urlsplit(address).hostname and not re.search(r'\s',address),"请检查 GitHub 或个人网站地址。")
    return address

def prepare(doc,root,export):
    data=copy.deepcopy(doc)
    def media(obj,key):
        raw=obj.pop(key,None)
        if raw and not obj.get(key+"Hidden"):
            uri,b64=raw.split(",",1)
            payload=base64.b64decode(b64,validate=True)
            name=hashlib.sha256(payload).hexdigest()+(".jpg" if uri.startswith("data:image/jpeg") else ".png")
            target=root/name
            if not target.exists():target.write_bytes(payload)
            obj[key]="/"+name
        obj.pop("sourcePhoto",None)
    profile=data["profile"]
    media(profile,"photo")
    name=profile.get("name","").strip()
    if export:ensure(name,"请先填写姓名。")
    profile.update(name=name or "姓名",subtitle=profile.get("subtitle",""),contacts=[])
    profile.setdefault("photoHeight",55)
    profile.setdefault("photoSide","right")
    profile.setdefault("rounded",False)
    for field,icon in [("phone","phone"),("email","mail"),("github","github"),("website","globe")]:
        t=profile.get(field,"").strip()
        if not t:continue
        if field=="phone":label,url=profile.get("phone-display") or t,"tel:"+t
        elif field=="email":label,url=t,"mailto:"+t
        elif field=="github":label,url="GitHub @"+(profile.get("github-name") or t.strip("/").split("/")[-1]),web_link(t)
        else:label,url=profile.get("website-label") or re.sub("^https?://","",t).strip("/"),web_link(t)
        profile["contacts"].append(dict(key=field,icon=icon,label=label,url=url))
    def lines(items):
        out=[]
        for r in items:
            if r.get("hidden") or not r["text"].strip():continue
            pieces=inline(r,"text")
            value="".join(p["t"] for p in pieces)
            r["long"]=len(value)>300 or value.count("\n")>5
            parts=value.split(" + ")
            if value.startswith("技术架构") and len(parts)>3 and len("".join(parts[-3:]))<=38:
                cut=len(value)-len(" + ".join(parts[-3:]))
                r["tail"]=slice_runs(pieces,cut,len(value))
                pieces=slice_runs(pieces,0,cut)
            r["runs"]=pieces
            r.pop("rich",None)
            out.append(r)
        return out
    def entry(x,kind):
        field="school" if kind=="education" else "title"
        if not x.get(field,"").strip():
            ensure(not export,"请补全学校、公司或项目名称，或隐藏未完成的条目。")
            x[field]="待填写"
        x.setdefault("date","")
        x.setdefault("palette",{})
        if kind=="education":
            x["detail"]=inline(x,"detail")
            awards=inline(x,"honors")
            text="".join(p["t"] for p in awards)
            x["honors"]=[slice_runs(awards,m.start(),m.end()) for m in re.finditer("[^、]+",text) if m.group().strip()]
            custom={t["label"]:t.get("palette",{}) for t in x.get("tagColors",[])}
            x["tags"]=[dict(label=label,colors={**x["palette"],**custom.get(label,{})}) for label in x.get("tags",[])]
            x.pop("rich",None)
        if kind=="experience":
            media(x,"logo")
            x.setdefault("logoWidth",45)
            x["meta"]=[dict(k=k,t=x[k]) for k in ("detail","date","department") if x.get(k)]
            x["projects"]=[entry(j,"project") for j in x["projects"] if not j.get("hidden")]
        for k in ("summary","bullets"):x[k]=lines(x[k])
        return x
    sections=[]
    for sec in data["sections"]:
        if sec.get("hidden"):continue
        if sec["kind"] in ("skills","list"):sec["items"]=lines(sec["items"])
        else:sec["items"]=[entry(it,sec["kind"]) for it in sec["items"] if not it.get("hidden")]
        if not sec["items"]:continue
        if not sec["title"].strip():
            ensure(not export,"请填写栏目名称。")
            sec["title"]="未命名栏目"
        if sec["items"][0].get("pageBreak"):
            sec["pageBreak"]=True
            sec["items"][0]["pageBreak"]=False
        sections.append(sec)
    return dict(profile=profile,sections=sections)

# Typst SVG groups use nested page, block and line coordinates.
W,H=595.275590551,841.88976378
def regions(page):
    boxes=[]
    def visit(node,x,y):
        transform=node.get("transform","")
        if transform.startswith("translate("):
            shift=transform[10:-1].replace(","," ").split()
            x+=float(shift[0])
            if len(shift)>1:y+=float(shift[1])
        if node.tag.endswith("}a"):
            href=node.get("href","")
            if not href.startswith("https://field.invalid/"):return
            key=href.split("/")[-1]
            w,h=float(node[0].get("width")),float(node[0].get("height"))
            if boxes and boxes[-1][0]==key and abs(boxes[-1][2]-y)<1 and abs(boxes[-1][1]+boxes[-1][3]-x)<4:
                boxes[-1][3]=x+w-boxes[-1][1]
            else:boxes.append([key,x,y,w,h])
            return
        for child in node:
            if child.tag.endswith(("}g","}a")):visit(child,x,y)
    # Glyph outlines make up most of the SVG and never contain a field hit.
    body,defs,_=page.partition(b"<defs>")
    if defs:body+=b"</svg>"
    body=re.sub(rb'<(?:use|image|path)\b[^>]*?/>',b'',body)
    visit(ET.fromstring(body),0,0)
    return [[a,round(x,2),round(y,2),round(w,2),round(h,2)] for a,x,y,w,h in boxes]

def diagnose(pages,data,style):
    hints=[]
    if len(pages)>style["target"]:hints.append(["","当前共 %d 页，超过目标 %d 页。"%(len(pages),style['target'])])
    headings={s["id"]+".title" for s in data["sections"]}
    for s in data["sections"]:
        for item in s["items"]:
            if "title" in item and (item.get("summary") or item.get("bullets") or item.get("projects")):
                headings.add(item["id"]+".title")
            for sub in item.get("projects",[]):
                if sub["summary"] or sub["bullets"]:headings.add(sub["id"]+".title")
    for i,page in enumerate(pages):
        if not page:
            hints.append(["","第 %s 页没有可见内容。"%(i+1)])
            continue
        for key,x,y,w,h in page:
            if x<-.3 or y<-.3 or x+w>W+.3 or y+h>H+.3:
                hints.append([key,"第 %s 页有内容超出纸张边界。"%(i+1)])
                break
        last=max(page,key=lambda r:r[2]+r[4])
        if last[0] in headings:hints.append([last[0],"第 %s 页末尾可能有孤立标题。"%(i+1)])
        if i==len(pages)-1 and i and last[2]+last[4]<H*.38:
            hints.append([last[0],"末页留白较多，可尝试调整分页或缩减间距。"])
        if i and pages[i-1] and page[0][0]==pages[i-1][-1][0] and len([r for r in page if r[0]==page[0][0]])==1:
            hints.append([page[0][0],"第 %s 页开头有跨页段落的单行。"%(i+1)])
    return hints

def encode_svg(data):
    return base64.b64encode(gzip.compress(data,1)).decode("ascii")

def pack_svg(page,previous):
    # Most SVG bytes describe reusable glyphs. Compare the actual symbol bytes
    # against exactly the page the client has acknowledged, including its order.
    start=page.find(b"<symbol ")
    if start<0:return {"data":encode_svg(page)},{}
    fragments=page[start:].split(b"</symbol>")
    tail=fragments.pop()
    indexes={symbol:n for n,symbol in enumerate(fragments)}
    order=[previous.get(symbol,-1) for symbol in fragments]
    new=[symbol for symbol,index in zip(fragments,order) if index<0]
    return {"data":encode_svg(b"\x00".join([page[:start],*new,tail])),"order":order},indexes

class Renderer:
    def __init__(self,folder):
        self.root=Path(folder)
        self.page_cache={}
        for sub in ["typst","resume"]:shutil.copytree(BASE/sub,self.root/sub)
        shutil.copyfile(BASE/"resume.typ",self.root/"resume.typ")
        fonts=typst.Fonts(font_paths=[str(BASE/"fonts")])
        self.families=sorted(fonts.families(),key=str.casefold)
        self.compiler=typst.Compiler(str(self.root/"resume.typ"),root=str(self.root),font_paths=fonts)

    def render(self,req):
        doc=validate(req["state"])
        style=doc["style"]
        for key in ("body","heading","latin","contact"):
            ensure(style[key] in self.families,"本机缺少字体 "+style[key]+"，请在排版面板重新选择。")
        export=req["action"]=="export"
        data=prepare(doc,self.root,export)
        inputs={"data":json.dumps(data,ensure_ascii=False),"style":json.dumps(style,ensure_ascii=False),"preview":"0" if export else "1"}
        if req["action"]=="thumbnail":
            tiny=self.compiler.compile(format="png",ppi=30,sys_inputs=inputs)
            return {"image":base64.b64encode(tiny[0] if isinstance(tiny,list) else tiny).decode()}
        result=self.compiler.compile(format="pdf" if export else "svg",sys_inputs=inputs)
        if export:return {"pdf":base64.b64encode(result).decode()}
        if isinstance(result,bytes):result=[result]
        if req["action"]=="measure":return {"count":len(result)}
        keys=[hashlib.sha256(p).hexdigest() for p in result]
        known=req.get("known",[])
        boxes=[];pages=[];cache={}
        for i,(key,page) in enumerate(zip(keys,result)):
            prior=known[i] if i<len(known) else None
            cached=self.page_cache.get(key)
            hits=cached[0] if cached else regions(page)
            boxes.append(hits)
            if not req.get("live"):
                pages.append(encode_svg(page))
            elif prior==key and cached:
                pages.append(None)
                cache[key]=cached
            else:
                old=self.page_cache.get(prior)
                packed,glyphs=pack_svg(page,old[1] if old else {})
                cache[key]=(hits,glyphs)
                pages.append(packed)
        if req.get("live"):
            # Keep only the visible generation and the most recent result while edits race.
            self.page_cache={**{k:self.page_cache[k] for k in known if k in self.page_cache},**cache}
        ensure(any(boxes),"无法读取预览坐标。")
        return {"pages":pages,"hashes":keys,"regions":boxes,"issues":diagnose(boxes,data,style)}

def main():
    lib=Library(sys.argv[1])
    with tempfile.TemporaryDirectory(prefix="MingResume-") as temp:
        renderer=Renderer(temp)
        for line in sys.stdin.buffer:
            try:
                req=json.loads(line)
                cmd=req["action"]
                if cmd=="fonts":reply={"fonts":renderer.families}
                elif cmd=="thumbnail":
                    req["state"]=read(lib.path(req["key"]))
                    reply=renderer.render(req)
                elif cmd in ("preview","export","measure"):reply=renderer.render(req)
                else:
                    reply=lib.action(req)
                    if reply.get("doc"):styled_doc(reply["doc"])
            except Exception as exc:
                reply={"error":str(exc)[:360] or "处理失败，请检查输入。"}
            sys.stdout.buffer.write(json.dumps(reply,ensure_ascii=False,separators=(",",":")).encode()+b"\n")
            sys.stdout.buffer.flush()

if __name__=="__main__":main()
