//! The on-disk layout is shared with v2.4. Only the active document changes on upgrade.
use crate::model::*;
use anyhow::{Context, Result, bail, ensure};
use serde_json::{Value as V, json};
use std::{
    collections::{HashMap, HashSet},
    fs::{self, OpenOptions},
    io::Write,
    path::{Path, PathBuf},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use uuid::Uuid;

const LIMIT: u64 = 32 * 1024 * 1024;
const TOO_BIG: &str = "工程超过 32 MB，请先缩小图片。";
fn now() -> Duration {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
}
fn modified(path: &Path) -> f64 {
    path.metadata()
        .and_then(|x| x.modified())
        .ok()
        .and_then(|x| x.duration_since(UNIX_EPOCH).ok())
        .unwrap_or_default()
        .as_secs_f64()
}
fn read(path: &Path) -> Result<V> {
    ensure!(fs::metadata(path)?.len() <= LIMIT, TOO_BIG);
    let b = fs::read(path)?;
    Ok(serde_json::from_slice(
        b.strip_prefix(b"\xef\xbb\xbf").unwrap_or(&b),
    )?)
}
fn write(path: &Path, value: &V) -> Result<()> {
    let bytes = serde_json::to_vec(value)?;
    ensure!(bytes.len() <= LIMIT as usize, TOO_BIG);
    fs::create_dir_all(path.parent().context(INVALID)?)?;
    let tmp = path.with_extension(format!("{}.tmp", uid()));
    let mut f = OpenOptions::new().write(true).create_new(true).open(&tmp)?;
    let result = f.write_all(&bytes).and_then(|_| f.sync_all());
    drop(f);
    if let Err(e) = result.and_then(|_| fs::rename(&tmp, path)) {
        let _ = fs::remove_file(tmp);
        return Err(e.into());
    }
    Ok(())
}
pub fn old_builds(store: &Path) -> Vec<PathBuf> {
    let mut folders: Vec<_> = store
        .parent()
        .and_then(|p| p.read_dir().ok())
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| {
            e.file_type().is_ok_and(|t| t.is_dir())
                && e.file_name().to_string_lossy().starts_with("build-")
        })
        .map(|e| e.path())
        .collect();
    folders.sort_by(|a, b| modified(b).total_cmp(&modified(a)));
    folders
}

pub struct Library {
    root: PathBuf,
    session: PathBuf,
    warnings: Vec<String>,
    checkpoints: HashMap<String, Instant>,
}
impl Library {
    pub fn open(store: &Path) -> Result<Self> {
        let root = store.join("LibraryV2");
        fs::create_dir_all(&root)?;
        let mut lib = Self {
            session: root.join("session.json"),
            root,
            warnings: vec![],
            checkpoints: HashMap::new(),
        };
        lib.legacy(store)?;
        lib.expire()?;
        if lib.font_copies().is_err() {
            lib.warnings
                .push("部分字体副本创建失败，原件已保留。下次启动会重试。".into())
        }
        Ok(lib)
    }
    fn path(&self, id: &str) -> Result<PathBuf> {
        ensure!(valid_id(id), "无效的简历编号。");
        let dir = self.root.join(id);
        ensure!(!dir.is_symlink(), INVALID);
        Ok(dir.join("resume.json"))
    }
    fn ids(&self) -> Result<Vec<String>> {
        Ok(self
            .root
            .read_dir()?
            .flatten()
            .filter(|d| d.file_type().is_ok_and(|f| f.is_dir()))
            .filter_map(|d| d.file_name().into_string().ok())
            .filter(|id| valid_id(id))
            .collect())
    }
    fn legacy(&mut self, store: &Path) -> Result<()> {
        let marker = self.root.join("migration.json");
        if marker.exists() {
            return Ok(());
        }
        let mut sources = vec![(store.join("draft.json"), "当前草稿")];
        if let Some(p) = old_builds(store)
            .iter()
            .map(|d| d.join("original.json"))
            .filter(|f| f.is_file())
            .max_by(|a, b| modified(a).total_cmp(&modified(b)))
        {
            sources.push((p, "旧版初始简历"));
        }
        for (src, title) in sources {
            if !src.is_file() {
                continue;
            }
            let import = || -> Result<()> {
                let backup = self.root.join("legacy").join(format!("{title}.json"));
                if !backup.exists() {
                    write(&backup, &read(&src)?)?;
                }
                let mut doc = upgrade(read(&backup)?)?;
                let key = Uuid::new_v5(
                    &Uuid::NAMESPACE_OID,
                    format!("MingResume/{title}").as_bytes(),
                )
                .simple()
                .to_string();
                doc["id"] = json!(key);
                doc["title"] = json!(title);
                let target = self.path(&key)?;
                if !target.exists() {
                    write(&target, &doc)?;
                }
                if !self.session.exists() {
                    write(&self.session, &doc["id"])?;
                }
                Ok(())
            };
            if import().is_err() {
                self.warnings
                    .push(format!("{title}迁移失败，已保留旧文件。"))
            }
        }
        if self.warnings.is_empty() {
            write(&marker, &json!({"complete":true}))?;
        }
        Ok(())
    }
    // Save the source IDs before copying. An interrupted process can retry without
    // duplicating copies, picking up newly imported documents, or replacing edits.
    fn font_copies(&self) -> Result<()> {
        let marker = self.root.join("fonts-2.5.json");
        let migration = if marker.is_file() {
            read(&marker)?
        } else {
            let mut sources = vec![];
            for id in self.ids()? {
                let p = self.path(&id)?;
                if p.is_file() && !p.with_file_name("deleted.json").exists() {
                    sources.push(id);
                }
            }
            let plan = json!({"sources":sources,"complete":false});
            write(&marker, &plan)?;
            plan
        };
        if migration["complete"] == true {
            return Ok(());
        }
        let current = read(&self.session).unwrap_or(V::Null);
        let mut next = None;
        let mut failed = false;
        let standard = defaults();
        for id in list(&migration["sources"]).iter().map(text) {
            let orig = self.path(id)?;
            if !orig.exists() || orig.with_file_name("deleted.json").exists() {
                continue;
            }
            let mut doc = match read(&orig) {
                Ok(d) if d["id"] == id => d,
                _ => {
                    failed = true;
                    continue;
                }
            };
            if FONT_KEYS.iter().all(|k| doc["style"][*k] == standard[*k]) {
                continue;
            }
            let key = Uuid::new_v5(
                &Uuid::NAMESPACE_OID,
                format!("MingResume/2.5/{id}").as_bytes(),
            )
            .simple()
            .to_string();
            let target = self.path(&key)?;
            if !target.exists() {
                if !doc["style"].is_object() {
                    failed = true;
                    continue;
                }
                for k in FONT_KEYS {
                    doc["style"][k] = standard[k].clone();
                }
                doc["title"] = format!("{} · 新字体", text(&doc["title"])).into();
                doc["id"] = json!(key);
                if validate(&mut doc.clone()).is_err() || write(&target, &doc).is_err() {
                    failed = true;
                    continue;
                }
            }
            if current == id && !target.with_file_name("deleted.json").exists() {
                next = Some(json!(key));
            }
        }
        if let Some(id) = next {
            write(&self.session, &id)?;
        }
        ensure!(!failed, INVALID);
        write(
            &marker,
            &json!({"complete":true,"sources":migration["sources"]}),
        )
    }
    fn expire(&self) -> Result<()> {
        for id in self.ids()? {
            let p = self.path(&id)?.with_file_name("deleted.json");
            if let Ok(V::Number(t)) = read(&p) {
                if t.as_f64()
                    .is_some_and(|v| v > 0. && now().as_secs_f64() - v > 30. * 86400.)
                {
                    let _ = fs::remove_dir_all(p.parent().unwrap());
                }
            }
        }
        Ok(())
    }
    fn catalog(&mut self) -> Result<Vec<V>> {
        let mut rows = vec![];
        for id in self.ids()? {
            let p = self.path(&id)?;
            if !p.is_file() {
                continue;
            }
            let deleted = p.with_file_name("deleted.json");
            match read(&p){
    Ok(d) if d["title"].is_string() && d["id"]==id=>rows.push(json!({"id":id,"title":d["title"],"modified":modified(&p),"deleted":if deleted.exists(){read(&deleted).unwrap_or(json!(1))}else{json!(0)}})),
    _=>{let msg="一份简历无法读取，请从备份恢复。".to_string();if !self.warnings.contains(&msg){self.warnings.push(msg)}}
   }
        }
        rows.sort_by(|a, b| {
            b["modified"]
                .as_f64()
                .partial_cmp(&a["modified"].as_f64())
                .unwrap_or(std::cmp::Ordering::Equal)
        });
        Ok(rows)
    }
    pub fn load(&self, id: &str) -> Result<V> {
        let path = self.path(id)?;
        ensure!(
            !path.with_file_name("deleted.json").exists(),
            "简历在回收站中，请先恢复。"
        );
        let mut doc = read(&path)?;
        validate(&mut doc)?;
        ensure!(doc["id"] == id, INVALID);
        Ok(doc)
    }
    fn activate(&self, id: &str) -> Result<V> {
        let doc = self.load(id)?;
        write(&self.session, &doc["id"])?;
        Ok(doc)
    }
    fn history(&self, id: &str) -> Result<Vec<PathBuf>> {
        let dir = self.path(id)?.with_file_name("history");
        if !dir.is_dir() {
            return Ok(vec![]);
        }
        let mut rows: Vec<_> = dir
            .read_dir()?
            .flatten()
            .map(|d| d.path())
            .filter(|p| p.extension().is_some_and(|s| s == "json") && p.is_file())
            .collect();
        rows.sort_unstable_by(|a, b| b.cmp(a));
        Ok(rows)
    }
    fn save(&mut self, doc: &mut V, force: bool) -> Result<()> {
        validate(doc)?;
        let key = text(&doc["id"]);
        let p = self.path(key)?;
        ensure!(
            p.exists() && !p.with_file_name("deleted.json").exists(),
            "简历不可写，请先恢复。"
        );
        if force
            || self
                .checkpoints
                .get(key)
                .is_none_or(|t| t.elapsed().as_secs() >= 60)
        {
            let old = read(&p)?;
            if old != *doc {
                let snap = p
                    .with_file_name("history")
                    .join(format!("{}.json", now().as_nanos()));
                write(&snap, &old)?;
                self.checkpoints.insert(key.into(), Instant::now());
                for path in self.history(key)?.into_iter().skip(20) {
                    fs::remove_file(path)?;
                }
            }
        }
        write(&p, doc)
    }
    pub fn request(&mut self, mut req: V) -> Result<V> {
        let action = text(&req["action"]).to_owned();
        let key = text(&req["key"]).to_owned();
        let title = text(&req["title"]).trim().to_owned();
        match action.as_str() {
            "init" => {
                let records = self.catalog()?;
                let doc = if self.session.exists() {
                    match read(&self.session).and_then(|id| self.load(text(&id))) {
                        Ok(doc) => doc,
                        Err(_) => {
                            self.warnings
                                .push("上次打开的工程不可用，请从简历库选择。".into());
                            V::Null
                        }
                    }
                } else {
                    V::Null
                };
                Ok(
                    json!({"records":records,"doc":doc,"defaultStyle":defaults(),"warnings":self.warnings}),
                )
            }
            "catalog" => Ok(json!({"records":self.catalog()?})),
            "draft" => {
                let force = req["checkpoint"] == true;
                self.save(&mut req["state"], force)?;
                Ok(json!({"ok":true}))
            }
            "new" | "duplicate" | "import" => {
                let mut doc = match action.as_str() {
                    "new" => new_doc(),
                    "duplicate" => {
                        let mut d = self.load(&key)?;
                        d["title"] = format!("{} 副本", text(&d["title"])).into();
                        d
                    }
                    _ => upgrade(req["state"].take())?,
                };
                let id = uid();
                doc["id"] = json!(id);
                if !title.is_empty() {
                    doc["title"] = title.into();
                }
                write(&self.path(&id)?, &doc)?;
                Ok(json!({"doc":self.activate(&id)?}))
            }
            "logos" => {
                let mut logos = vec![];
                let mut seen = HashSet::new();
                for row in self.catalog()? {
                    if row["deleted"] != 0 {
                        continue;
                    }
                    let doc = self.load(text(&row["id"]))?;
                    for sec in list(&doc["sections"])
                        .iter()
                        .filter(|s| s["kind"] == "experience")
                    {
                        for it in list(&sec["items"]) {
                            let logo = text(&it["logo"]);
                            if !logo.is_empty() && seen.insert(logo.to_owned()) {
                                logos.push(json!({"src":logo,"name":text(&it["title"])}));
                                if logos.len() == 60 {
                                    return Ok(json!({"logos":logos}));
                                }
                            }
                        }
                    }
                }
                Ok(json!({"logos":logos}))
            }
            "activate" => Ok(json!({"doc":self.activate(&key)?})),
            "history" => {
                let history=self.history(&key)?.into_iter().map(|p|json!({"stamp":p.file_stem().unwrap().to_string_lossy(),"time":modified(&p)})).collect::<Vec<_>>();
                Ok(json!({"history":history}))
            }
            "recover" => {
                let p = self
                    .history(&key)?
                    .into_iter()
                    .find(|p| p.file_stem().is_some_and(|x| x == text(&req["stamp"])))
                    .context("未找到此历史版本。")?;
                let mut doc = read(&p)?;
                ensure!(doc["id"] == key, INVALID);
                self.save(&mut doc, true)?;
                Ok(json!({"doc":self.activate(&key)?}))
            }
            "delete" | "restore" | "rename" => {
                let p = self.path(&key)?;
                ensure!(p.is_file(), "找不到这份简历。");
                let trash = p.with_file_name("deleted.json");
                if action == "delete" {
                    write(&trash, &json!(now().as_secs_f64()))?;
                    if read(&self.session).is_ok_and(|s| s == key) {
                        fs::remove_file(&self.session)?;
                    }
                } else if action == "restore" {
                    if trash.exists() {
                        fs::remove_file(trash)?;
                    }
                } else {
                    ensure!(!title.is_empty(), "请输入简历名称。");
                    let mut d = self.load(&key)?;
                    d["title"] = title.into();
                    self.save(&mut d, true)?;
                }
                Ok(json!({"records":self.catalog()?}))
            }
            _ => bail!("未知操作。"),
        }
    }
}
