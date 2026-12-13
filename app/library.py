"""Local resume files. All mutable files live in the current user's store."""
from pathlib import Path
from datetime import datetime, timezone
import base64
import copy
import json
import math
import os
import re
import shutil
import time
import uuid

DEFAULT = dict(body="Source Han Serif", heading="Source Han Sans", latin="TeX Gyre Termes",
               contact="Inter", ink="#222222", headingColor="#222222", accent="#285477",
               tag="#eaf1f8", tagText="#285477", card="#f7faff", rule="#aab2b9",
               density=1, nameSize=16, sectionSize=12, entrySize=11, bodySize=10.5,
               marginX=14, marginY=11, leading=3.8, paragraph=4, sectionGap=10,
               itemGap=8, bulletGap=4.5, target=2)
BASIC = dict(education="教育背景", experience="实习经历", projects="项目经历", skills="专业技能")
NUMBER_LIMITS = dict(nameSize=(14,22),sectionSize=(11,16),entrySize=(10,14),bodySize=(9,12),
                     marginX=(6,30),marginY=(6,30),leading=(1,8),paragraph=(0,14),
                     sectionGap=(2,24),itemGap=(0,20),bulletGap=(0,14),target=(1,2),density=(.85,1.2))
COLORS = ("ink","headingColor","accent","tag","tagText","card","rule")
MAX_FILE = 32 * 1024 * 1024

def uid():
    return uuid.uuid4().hex

def ensure(condition, msg="工程内容不完整，无法打开。"):
    if not condition:
        raise ValueError(msg)

def valid_id(key):
    ensure(isinstance(key,str) and re.fullmatch("[a-f0-9]{32}",key), "无效的简历编号。")
    return key

def read(path):
    ensure(path.stat().st_size<=MAX_FILE,"工程超过 32 MB，请先缩小图片。")
    return json.loads(path.read_text(encoding="utf-8-sig"))

def write(path,value):
    buf=json.dumps(value, ensure_ascii=False, separators=(",",":"),allow_nan=False).encode()
    ensure(len(buf)<=MAX_FILE,"工程超过 32 MB，请先缩小图片。")
    path.parent.mkdir(exist_ok=True,parents=True)
    tmp=path.with_suffix("."+uid()+".tmp")
    try:
        with tmp.open("xb") as f:
            f.write(buf)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp,path)
    finally:
        tmp.unlink(missing_ok=True)

def clean_style(source):
    style={**DEFAULT,**{k:v for k,v in source.items() if k in DEFAULT}}
    for key,(low,high) in NUMBER_LIMITS.items():
        value=style[key]
        ensure(type(value) in (int,float) and math.isfinite(value) and low<=value<=high,"字号或间距超出范围，请检查排版设置。")
    ensure(style["target"] in (1,2))
    for key in COLORS:
        ensure(isinstance(style[key],str) and re.fullmatch("#[0-9a-fA-F]{6}",style[key]),"请检查颜色。")
    for key in ("body","heading","latin","contact"):
        ensure(isinstance(style[key],str) and 0<len(style[key])<=200)
    return style

def new_doc(title="未命名简历"):
    return dict(id=uid(),version=2,title=title,style=DEFAULT.copy(),
                profile=dict(name="",subtitle="",phone="",email=""),
                sections=[dict(id=uid(),kind=k,title=t,items=[]) for k,t in BASIC.items()])

def upgrade(old):
    ensure(isinstance(old,dict) and old.get("version") in (1,2),"请选择卷卷简历支持的 V1 或 V2 JSON 工程。")
    if old["version"]==2:
        return validate(copy.deepcopy(old))
    data=old["data"]
    profile=data["profile"].copy()
    doc=new_doc((profile.get("name") or "导入")+"的简历")
    doc["profile"]=profile
    style=old["style"]
    doc["style"]=clean_style(style)
    doc["style"]["headingColor"]=style.get("ink",DEFAULT["ink"])
    def lines(rows):
        return [dict(id=uid(),text=t) for t in rows]
    def migrate_item(row):
        item={**row,"id":uid()}
        for key in ("summary","bullets"):
            item[key]=lines(row.get(key,[]))
        item["projects"]=[migrate_item(x) for x in row.get("projects",[])]
        return item
    for sec in doc["sections"]:
        kind=sec["kind"]
        sec["title"]=data.get("section-titles",{}).get(kind,sec["title"])
        sec["pageBreak"]=kind=="projects" and style.get("split",False)
        sec["items"]=lines(data[kind]) if kind=="skills" else [migrate_item(row) for row in data[kind]]
    return validate(doc)

def validate(doc):
    ensure(doc["version"]==2)
    valid_id(doc["id"])
    doc["style"]=clean_style(doc["style"])
    ensure(isinstance(doc["title"],str) and bool(doc["title"].strip()))
    ids=set()
    def fields(obj,names):
        ensure(isinstance(obj,dict))
        for k in names.split():
            ensure(isinstance(obj.get(k,""),str))
    def check_id(obj):
        ensure(isinstance(obj,dict))
        key=valid_id(obj["id"])
        ensure(key not in ids,"工程包含重复的条目编号。")
        ids.add(key)
        for k in ("hidden","pageBreak"):
            ensure(type(obj.get(k,False))==bool)
    def pic(obj,key):
        uri=obj.get(key)
        if uri:
            ensure(isinstance(uri,str) and uri.startswith(("data:image/png;base64,","data:image/jpeg;base64,")),"请使用 JPG 或 PNG 图片。")
            raw=base64.b64decode(uri.split(",",1)[1],validate=True)
            ensure(raw.startswith((b"\x89PNG\r\n\x1a\n", b"\xff\xd8\xff")),"照片或 Logo 无法读取。")
    def rich_fields(row,keys):
        rich=row.get("rich",{})
        ensure(isinstance(rich,dict))
        for key,pieces in rich.items():
            ensure(key in keys and isinstance(pieces,list))
            for part in pieces:
                ensure(isinstance(part,dict) and isinstance(part.get("t"),str))
                ensure(all(k in ("t","b","u","i","url") for k in part))
                for k in ("b","u","i"):ensure(type(part.get(k,False)) is bool)
                if "url" in part:
                    ensure(isinstance(part["url"],str) and re.fullmatch(r"https?://[^\s]+",part["url"],re.I),"只支持 HTTP 和 HTTPS 链接。")
            ensure("".join(v["t"] for v in pieces)==row.get(key,""),"格式与正文不匹配，请检查导入的工程。")
    def check_palette(row):
        colors=row.get("palette",{})
        ensure(isinstance(colors,dict))
        for k,v in colors.items():
            ensure(k in ("bg","title","meta","tag","tagText") and isinstance(v,str) and re.fullmatch("#[0-9A-Fa-f]{6}",v),"请检查公司或学校配色。")
    def check_line(row):
        check_id(row)
        ensure(isinstance(row["text"],str))
        ensure(type(row.get("bullet",False)) is bool)
        rich_fields(row,("text",))
    def check_item(item,nested=False):
        check_id(item)
        fields(item,"title detail department date school honors")
        rich_fields(item,("detail","honors"))
        check_palette(item)
        tags=item.get("tagColors",[])
        ensure(isinstance(tags,list))
        for tag in tags:
            ensure(isinstance(tag,dict) and isinstance(tag.get("label"),str))
            check_palette(tag)
        pic(item,"logo")
        ensure(12<=item.get("logoWidth",45)<=80)
        ensure(isinstance(item.get("tags",[]),list) and all(isinstance(t,str) for t in item.get("tags",[])))
        for key in ("summary","bullets","projects"):
            entries=item.setdefault(key,[])
            ensure(isinstance(entries,list))
            if key=="projects":
                ensure(not nested or not entries)
                for p in entries:check_item(p,True)
            else:
                for line in entries:check_line(line)
    p=doc["profile"]
    fields(p,"name subtitle email phone github website github-name website-label phone-display")
    pic(p,"photo")
    pic(p,"sourcePhoto")
    ensure(36<=p.get("photoHeight",55)<=96)
    ensure(isinstance(doc["sections"],list))
    for sec in doc["sections"]:
        check_id(sec)
        ensure(sec["kind"] in (*BASIC,"list","entries") and isinstance(sec["title"],str))
        ensure(isinstance(sec["items"],list))
        for item in sec["items"]:
            if sec["kind"] in ("skills","list"):check_line(item)
            else:check_item(item)
    return doc

class Library:
    def __init__(self,store):
        self.store=Path(store)
        self.root=self.store/"LibraryV2"
        self.root.mkdir(parents=True,exist_ok=True)
        self.current=self.root/"session.json"
        self.warnings=[]
        self.last_checkpoint={}
        self.migrate()
        self.expire()

    def path(self,key):
        return self.root/valid_id(key)/"resume.json"

    def migrate(self):
        marker=self.root/"migration.json"
        if marker.exists():return
        sources=[]
        draft=self.store/"draft.json"
        if draft.is_file():sources.append((draft,"当前草稿"))
        legacy=sorted(self.store.parent.glob("build-*/original.json"),key=lambda p:p.stat().st_mtime,reverse=True)
        if legacy:sources.append((legacy[0],"旧版初始简历"))
        first=None
        for path,label in sources:
            folder=self.root/"legacy"
            folder.mkdir(exist_ok=True)
            backup=folder/(label+".json")
            try:
                if not backup.exists():
                    temp=backup.with_suffix(".tmp")
                    shutil.copyfile(path,temp)
                    os.replace(temp,backup)
                doc=upgrade(read(backup))
                doc["id"]=uuid.uuid5(uuid.NAMESPACE_OID,"MingResume/"+label).hex
                doc["title"]=label
                target=self.path(doc["id"])
                if not target.exists():write(target,doc)
                if not first:first=doc["id"]
            except (OSError,ValueError,KeyError,TypeError,AttributeError) as exc:
                self.warnings.append(label+"迁移失败，已保留旧文件。"+str(exc)[:90])
        if first and not self.current.exists():write(self.current,first)
        if not self.warnings:write(marker,{"complete":True})

    def expire(self):
        for file in self.root.glob("*/deleted.json"):
            try:
                valid_id(file.parent.name)
                if time.time()-float(read(file))>30*86400:
                    shutil.rmtree(file.parent)
            except (ValueError,TypeError,OSError):continue

    def catalog(self):
        items=[]
        for path in self.root.glob("*/resume.json"):
            try:
                valid_id(path.parent.name)
                doc=read(path)
                trash=path.with_name("deleted.json")
                items.append(dict(id=path.parent.name,title=doc["title"],modified=path.stat().st_mtime,
                                  deleted=read(trash) if trash.exists() else 0))
            except (KeyError,ValueError,OSError,TypeError):
                msg="一份简历无法读取，请从备份恢复。"
                if msg not in self.warnings:self.warnings.append(msg)
        return sorted(items,key=lambda it:it["modified"],reverse=True)

    def activate(self,key):
        path=self.path(key)
        ensure(not path.with_name("deleted.json").exists(),"简历在回收站中，请先恢复。")
        doc=validate(read(path))
        ensure(doc["id"]==key)
        write(self.current,key)
        return doc

    def start(self):
        records=self.catalog()
        doc=None
        if self.current.exists():
            try:
                active=read(self.current)
                if any(r["id"]==active and not r["deleted"] for r in records):
                    doc=self.activate(active)
            except (KeyError,OSError,ValueError,TypeError,AttributeError):
                self.warnings.append("上次打开的工程无法读取，请从简历管理恢复。")
        return dict(doc=doc,records=records,defaultStyle=DEFAULT,warnings=self.warnings)

    def history(self,key):
        return sorted(self.path(key).parent.glob("history/*.json"),reverse=True)

    def save(self,doc,force=False):
        validate(doc)
        key=doc["id"]
        path=self.path(key)
        ensure(path.exists() and not path.with_name("deleted.json").exists(),"简历不可写，请先恢复。")
        now=time.time()
        if force or now-self.last_checkpoint.get(key,0)>=60:
            old=read(path)
            if old!=doc:
                snap=path.parent/"history"/(str(time.time_ns())+".json")
                write(snap,old)
                self.last_checkpoint[key]=now
                for f in self.history(key)[20:]:f.unlink(missing_ok=True)
        write(path,doc)
        return {"ok":True}

    def action(self,req):
        action=req["action"]
        if action=="init":return self.start()
        if action=="catalog":return {"records":self.catalog()}
        if action=="draft":return self.save(req["state"],req.get("checkpoint",False))
        if action in ("new","import","duplicate"):
            if action=="new":doc=new_doc()
            elif action=="duplicate":
                doc=validate(read(self.path(req["key"])))
                doc["title"]+=" 副本"
            else:
                try:doc=upgrade(req["state"])
                except (TypeError,KeyError,AttributeError,IndexError):raise ValueError("工程结构不完整，无法导入。")
            doc["id"]=uid()
            if req.get("title","").strip():doc["title"]=req["title"].strip()
            write(self.path(doc["id"]),doc)
            return {"doc":self.activate(doc["id"])}
        if action=="logos":
            seen={}
            for r in self.catalog():
                if r["deleted"]:continue
                for s in read(self.path(r["id"]))["sections"]:
                    if s["kind"]=="experience":
                        for item in s["items"]:
                            if item.get("logo"):seen.setdefault(item["logo"],item.get("title",""))
            return {"logos":[dict(src=src,name=name) for src,name in seen.items()][:60]}
        key=req["key"]
        path=self.path(key)
        if action=="history":
            return {"history":[dict(stamp=f.stem,time=f.stat().st_mtime) for f in self.history(key)]}
        if action=="recover":
            found=next((f for f in self.history(key) if f.stem==req["stamp"]),None)
            ensure(found is not None,"未找到此历史版本。")
            doc=validate(read(found))
            ensure(doc["id"]==key)
            self.save(doc,True)
            return {"doc":self.activate(key)}
        if action=="activate":return {"doc":self.activate(key)}
        ensure(path.is_file(),"找不到这份简历。")
        trash=path.with_name("deleted.json")
        if action=="delete":
            write(trash,time.time())
        elif action=="restore":
            trash.unlink(missing_ok=True)
        elif action=="rename":
            name=req["title"].strip()
            ensure(bool(name),"请输入简历名称。")
            doc=read(path)
            doc["title"]=name
            self.save(doc,True)
        else:raise ValueError("未知操作。")
        return {"records":self.catalog()}
