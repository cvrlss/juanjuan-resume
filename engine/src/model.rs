//! Portable V2 documents. The editor owns extra UI fields (crop, hidden tags, etc.);
//! validate the fields we consume without discarding the rest on a round trip.
use anyhow::{Context, Result, ensure};
use base64::{Engine, engine::general_purpose::STANDARD};
use serde_json::{Value as V, json};
use std::collections::HashSet;
use uuid::Uuid;

pub const SERIF: &str = "Source Han Serif";
pub const TIMES: &str = "Times New Roman";
pub const FONT_KEYS: [&str; 4] = ["body", "heading", "latin", "contact"];
pub const INVALID: &str = "工程内容不完整，无法打开。";
pub fn uid() -> String {
    Uuid::new_v4().simple().to_string()
}
pub fn valid_id(s: &str) -> bool {
    s.len() == 32
        && s.bytes()
            .all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase())
}
pub fn text(v: &V) -> &str {
    v.as_str().unwrap_or("")
}
pub fn list(v: &V) -> &[V] {
    v.as_array().map(Vec::as_slice).unwrap_or(&[])
}
pub fn defaults() -> V {
    json!({"body":SERIF,"heading":SERIF,"latin":TIMES,"contact":TIMES,
 "ink":"#222222","headingColor":"#222222","accent":"#285477","tag":"#eaf1f8",
 "tagText":"#285477","card":"#f7faff","rule":"#aab2b9","density":1,
 "nameSize":16,"sectionSize":12,"entrySize":11,"bodySize":10.5,
 "marginX":14,"marginY":11,"leading":3.8,"paragraph":4,"sectionGap":10,
 "itemGap":8,"bulletGap":4.5,"target":2})
}
pub fn new_doc() -> V {
    let sections = [
        ("education", "教育背景"),
        ("experience", "实习经历"),
        ("projects", "项目经历"),
        ("skills", "专业技能"),
    ]
    .map(|(kind, title)| json!({"id":uid(),"kind":kind,"title":title,"items":[]}));
    json!({"id":uid(),"title":"未命名简历","version":2,"style":defaults(),"profile":{"name":"","email":"","phone":"","subtitle":""},"sections":sections})
}

fn v1_lines(lines: &V) -> Result<V> {
    Ok(V::Array(
        lines
            .as_array()
            .context(INVALID)?
            .iter()
            .map(|line| json!({"id":uid(),"text":line}))
            .collect(),
    ))
}
fn v1_entries(rows: &V, nested: bool) -> Result<V> {
    let mut out = vec![];
    for row in rows.as_array().context(INVALID)? {
        let mut item = row.clone();
        ensure!(item.is_object(), INVALID);
        item["id"] = uid().into();
        for field in ["summary", "bullets"] {
            item[field] = match row.get(field) {
                Some(lines) => v1_lines(lines)?,
                None => json!([]),
            };
        }
        if let Some(children) = row.get("projects") {
            ensure!(!nested || children == &json!([]), INVALID);
            if !nested {
                item["projects"] = v1_entries(children, true)?;
            }
        }
        out.push(item);
    }
    Ok(V::Array(out))
}

pub fn upgrade(mut doc: V) -> Result<V> {
    if doc["version"] == 1 {
        let data = &doc["data"];
        let mut converted = new_doc();
        let profile = &data["profile"];
        let name = text(&profile["name"]);
        converted["title"] =
            format!("{}的简历", if name.is_empty() { "导入" } else { name }).into();
        converted["profile"] = profile.clone();
        let mut style = doc["style"].as_object().context(INVALID)?.clone();
        let ink = style.get("ink").cloned().unwrap_or(json!("#222222"));
        style.insert("headingColor".into(), ink);
        converted["style"] = V::Object(style);
        for sec in converted["sections"].as_array_mut().unwrap() {
            let k = text(&sec["kind"]).to_owned();
            if let Some(label) = data["section-titles"].get(&k) {
                sec["title"] = label.clone();
            }
            sec["pageBreak"] = json!(k == "projects" && doc["style"]["split"] == true);
            sec["items"] = if k == "skills" {
                v1_lines(&data[&k])?
            } else {
                v1_entries(&data[&k], false)?
            };
        }
        doc = converted;
    }
    ensure!(
        doc["version"] == 2,
        "请选择卷卷简历支持的 V1 或 V2 JSON 工程。"
    );
    validate(&mut doc)?;
    Ok(doc)
}

fn color(v: &V) -> bool {
    let s = text(v);
    s.len() == 7 && s.starts_with('#') && s.bytes().skip(1).all(|c| c.is_ascii_hexdigit())
}
fn bounded(v: &V, lo: f64, hi: f64) -> bool {
    v.as_f64().is_some_and(|n| (lo..=hi).contains(&n))
}
fn validate_style(style: &mut V) -> Result<()> {
    let provided = style.as_object().context(INVALID)?;
    let mut s = defaults();
    for (key, v) in s.as_object_mut().unwrap() {
        if let Some(x) = provided.get(key) {
            *v = x.clone();
        }
    }
    for (k, a, b) in [
        ("nameSize", 14, 22),
        ("sectionSize", 11, 16),
        ("entrySize", 10, 14),
        ("bodySize", 9, 12),
        ("marginX", 6, 30),
        ("marginY", 6, 30),
        ("leading", 1, 8),
        ("paragraph", 0, 14),
        ("sectionGap", 2, 24),
        ("itemGap", 0, 20),
        ("bulletGap", 0, 14),
    ] {
        ensure!(
            bounded(&s[k], a as f64, b as f64),
            "字号或间距超出范围，请检查排版设置。"
        );
    }
    ensure!(
        bounded(&s["density"], 0.85, 1.2) && matches!(s["target"].as_f64(), Some(1.0 | 2.0)),
        INVALID
    );
    for k in [
        "ink",
        "headingColor",
        "accent",
        "tag",
        "tagText",
        "card",
        "rule",
    ] {
        ensure!(color(&s[k]), "请检查颜色。");
    }
    for k in FONT_KEYS {
        ensure!(
            (1..=200).contains(&text(&s[k]).chars().count()),
            "请检查字体名称。"
        );
    }
    *style = s;
    Ok(())
}
fn fields(v: &V, keys: &str) -> Result<()> {
    ensure!(
        v.is_object()
            && keys
                .split_whitespace()
                .all(|k| v.get(k).is_none_or(V::is_string)),
        INVALID
    );
    Ok(())
}
fn check_id(row: &V, seen: &mut HashSet<String>) -> Result<()> {
    let id = text(&row["id"]);
    ensure!(
        valid_id(id) && seen.insert(id.into()),
        "无效或重复的条目编号。"
    );
    for k in ["hidden", "pageBreak"] {
        ensure!(row.get(k).is_none_or(V::is_boolean), INVALID);
    }
    Ok(())
}
pub fn decode_image(v: &V) -> Result<Option<Vec<u8>>> {
    if v.is_null() || v == "" {
        return Ok(None);
    }
    let s = text(v);
    let encoded = s
        .strip_prefix("data:image/png;base64,")
        .or_else(|| s.strip_prefix("data:image/jpeg;base64,"))
        .context("请使用 JPG 或 PNG 图片。")?;
    let bytes = STANDARD.decode(encoded).context("照片或 Logo 无法读取。")?;
    ensure!(
        bytes.starts_with(b"\x89PNG\r\n\x1a\n") || bytes.starts_with(b"\xff\xd8\xff"),
        "照片或 Logo 无法读取。"
    );
    Ok(Some(bytes))
}
fn rich(v: &V, allowed: &[&str]) -> Result<()> {
    let Some(r) = v.get("rich") else {
        return Ok(());
    };
    for (k, pieces) in r.as_object().context(INVALID)? {
        ensure!(allowed.contains(&k.as_str()), INVALID);
        let mut full = String::new();
        for part in pieces.as_array().context(INVALID)? {
            full.push_str(part["t"].as_str().context(INVALID)?);
            for (key, val) in part.as_object().context(INVALID)? {
                match key.as_str() {
                    "t" => (),
                    "b" | "u" | "i" => ensure!(val.is_boolean(), INVALID),
                    "url" => {
                        let u = text(val).to_ascii_lowercase();
                        ensure!(
                            u.strip_prefix("http://")
                                .or_else(|| u.strip_prefix("https://"))
                                .is_some_and(
                                    |rest| !rest.is_empty() && !rest.contains(char::is_whitespace)
                                ),
                            "只支持 HTTP 和 HTTPS 链接。"
                        );
                    }
                    _ => anyhow::bail!(INVALID),
                }
            }
        }
        ensure!(full == text(&v[k]), "格式与正文不匹配，请检查导入的工程。");
    }
    Ok(())
}
fn palette(v: &V) -> Result<()> {
    if let Some(map) = v.get("palette") {
        for (k, x) in map.as_object().context(INVALID)? {
            ensure!(
                matches!(k.as_str(), "bg" | "title" | "meta" | "tag" | "tagText") && color(x),
                "请检查公司或学校配色。"
            );
        }
    }
    Ok(())
}
fn line(v: &V, seen: &mut HashSet<String>) -> Result<()> {
    check_id(v, seen)?;
    ensure!(
        v["text"].is_string() && v.get("bullet").is_none_or(V::is_boolean),
        INVALID
    );
    rich(v, &["text"])
}
fn entry(v: &mut V, seen: &mut HashSet<String>, nested: bool) -> Result<()> {
    check_id(v, seen)?;
    fields(v, "title detail department date school honors")?;
    rich(v, &["detail", "honors"])?;
    palette(v)?;
    if let Some(tags) = v.get("tagColors") {
        for tag in tags.as_array().context(INVALID)? {
            ensure!(tag["label"].is_string(), INVALID);
            palette(tag)?;
        }
    }
    decode_image(&v["logo"])?;
    ensure!(
        v.get("logoWidth").is_none_or(|w| bounded(w, 12., 80.)),
        INVALID
    );
    if let Some(tags) = v.get("tags") {
        ensure!(
            tags.as_array().context(INVALID)?.iter().all(V::is_string),
            INVALID
        );
    }
    for k in ["summary", "bullets", "projects"] {
        let rows = v
            .as_object_mut()
            .context(INVALID)?
            .entry(k)
            .or_insert_with(|| json!([]))
            .as_array_mut()
            .context(INVALID)?;
        for row in rows {
            if k == "projects" {
                ensure!(!nested, INVALID);
                entry(row, seen, true)?
            } else {
                line(row, seen)?
            }
        }
    }
    Ok(())
}
pub fn validate(doc: &mut V) -> Result<()> {
    ensure!(
        doc["version"] == 2 && valid_id(text(&doc["id"])) && !text(&doc["title"]).trim().is_empty(),
        INVALID
    );
    validate_style(&mut doc["style"])?;
    let p = &doc["profile"];
    fields(
        p,
        "name subtitle email phone github website github-name website-label phone-display",
    )?;
    for k in ["photo", "sourcePhoto"] {
        decode_image(&p[k])?;
    }
    ensure!(
        p.get("photoHeight").is_none_or(|h| bounded(h, 36., 96.)),
        INVALID
    );
    let mut seen = HashSet::new();
    for sec in doc["sections"].as_array_mut().context(INVALID)? {
        check_id(sec, &mut seen)?;
        ensure!(sec["title"].is_string(), INVALID);
        let simple = match text(&sec["kind"]) {
            "skills" | "list" => true,
            "education" | "experience" | "projects" | "entries" => false,
            _ => anyhow::bail!(INVALID),
        };
        for row in sec["items"].as_array_mut().context(INVALID)? {
            if simple {
                line(row, &mut seen)?
            } else {
                entry(row, &mut seen, false)?
            }
        }
    }
    Ok(())
}
