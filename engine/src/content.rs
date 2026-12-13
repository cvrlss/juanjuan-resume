//! Convert editor state to the data expected by the existing Typst template.
//! Images stay in memory and are only accessible via content-addressed paths.
use crate::model::*;
use anyhow::{Result, ensure};
use regex::Regex;
use serde_json::{Value as V, json};
use sha2::{Digest, Sha256};
use std::{collections::HashMap, sync::LazyLock};
use typst::foundations::Bytes;

static TOKENS: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\[([^\]\n]+)\]\((https?://[^\s)]+)\)|\*\*|__|\+\+|\*").unwrap());
fn runs(s: &str, mut style: V) -> Vec<V> {
    let mut result = Vec::new();
    let emit = |out: &mut Vec<V>, style: &V, t: &str| {
        if !t.is_empty() {
            let mut v = style.clone();
            v["t"] = json!(t);
            out.push(v);
        }
    };
    let mut cursor = 0;
    for cap in TOKENS.captures_iter(s) {
        let m = cap.get(0).unwrap();
        emit(&mut result, &style, &s[cursor..m.start()]);
        cursor = m.end();
        let token = m.as_str();
        if let Some(label) = cap.get(1) {
            let mut flags = style.clone();
            flags["url"] = json!(&cap[2]);
            result.extend(runs(label.as_str(), flags));
            continue;
        }
        let k = match token {
            "**" => "b",
            "*" => "i",
            _ => "u",
        };
        if token == "++" && style["u"] != true && s[..m.start()].ends_with(['C', 'c']) {
            emit(&mut result, &style, token);
        } else if style[k] == true {
            style.as_object_mut().unwrap().remove(k);
        } else if s[cursor..].contains(token) {
            style[k] = true.into();
        } else {
            emit(&mut result, &style, token);
        }
    }
    emit(&mut result, &style, &s[cursor..]);
    result
}
fn inline(row: &V, k: &str) -> Vec<V> {
    row["rich"][k]
        .as_array()
        .cloned()
        .unwrap_or_else(|| runs(text(&row[k]), json!({})))
}
fn plain(pieces: &[V]) -> String {
    pieces.iter().map(|v| text(&v["t"])).collect()
}
fn styled_row(row: &mut V, school: bool) {
    for k in if school {
        &["detail", "honors"][..]
    } else {
        &["text"][..]
    } {
        if row.get(*k).is_none() || row["rich"].get(*k).is_some() {
            continue;
        }
        let p = inline(row, k);
        let s = plain(&p);
        if s != text(&row[k]) || p.iter().any(|v| v.as_object().is_some_and(|m| m.len() > 1)) {
            row["rich"][k] = V::Array(p);
            row[*k] = s.into();
        }
    }
    for k in ["projects", "summary", "bullets"] {
        if let Some(rows) = row.get_mut(k).and_then(V::as_array_mut) {
            for r in rows {
                styled_row(r, false);
            }
        }
    }
}
pub fn styled_doc(doc: &mut V) {
    if let Some(sections) = doc.get_mut("sections").and_then(V::as_array_mut) {
        for sec in sections {
            let school = sec["kind"] == "education";
            for row in sec["items"].as_array_mut().unwrap() {
                styled_row(row, school);
            }
        }
    }
}
// Byte offsets here come from regex matches or slices on UTF-8 boundaries.
fn slice(pieces: &[V], a: usize, b: usize) -> V {
    let mut pos = 0;
    let mut out = vec![];
    for part in pieces {
        let t = text(&part["t"]);
        let end = pos + t.len();
        if pos < b && end > a {
            let sub = &t[a.saturating_sub(pos)..b.min(end) - pos];
            if !sub.is_empty() {
                let mut v = part.clone();
                v["t"] = json!(sub);
                out.push(v);
            }
        }
        pos = end;
        if pos >= b {
            break;
        }
    }
    V::Array(out)
}
fn lines(rows: &V) -> V {
    let mut out = vec![];
    for r in list(rows) {
        if r["hidden"] == true || text(&r["text"]).trim().is_empty() {
            continue;
        }
        let p = inline(r, "text");
        let value = plain(&p);
        let mut item = r.clone();
        item["long"] = json!(value.chars().count() > 300 || value.matches('\n').count() > 5);
        let parts: Vec<_> = value.split(" + ").collect();
        if value.starts_with("技术架构")
            && parts.len() > 3
            && parts[parts.len() - 3..].concat().chars().count() <= 38
        {
            let cut = value.len() - parts[parts.len() - 3..].join(" + ").len();
            item["tail"] = slice(&p, cut, value.len());
            item["runs"] = slice(&p, 0, cut);
        } else {
            item["runs"] = V::Array(p);
        }
        item.as_object_mut().unwrap().remove("rich");
        out.push(item);
    }
    V::Array(out)
}
pub type Images = HashMap<String, Bytes>;
fn media(item: &mut V, key: &str, images: &mut Images) -> Result<()> {
    let obj = item.as_object_mut().unwrap();
    obj.remove("sourcePhoto");
    if let Some(uri) = obj.remove(key) {
        if item[format!("{key}Hidden")] != true {
            if let Some(bytes) = decode_image(&uri)? {
                let ext = if bytes[0] == 0xff { "jpg" } else { "png" };
                let name = format!("{:x}.{ext}", Sha256::digest(&bytes));
                item[key] = format!("/{name}").into();
                images.insert(name, Bytes::new(bytes));
            }
        }
    }
    Ok(())
}
fn entry(mut x: V, kind: &str, export: bool, images: &mut Images) -> Result<V> {
    let title = if kind == "education" {
        "school"
    } else {
        "title"
    };
    if text(&x[title]).trim().is_empty() {
        ensure!(!export, "请补全学校、公司或项目名称，或隐藏未完成的条目。");
        x[title] = json!("待填写");
    }
    let obj = x.as_object_mut().unwrap();
    obj.entry("date").or_insert(json!(""));
    obj.entry("palette").or_insert(json!({}));
    if kind == "education" {
        x["detail"] = V::Array(inline(&x, "detail"));
        let awards = inline(&x, "honors");
        let s = plain(&awards);
        let mut groups = vec![];
        let mut pos = 0;
        for part in s.split('、') {
            if !part.trim().is_empty() {
                groups.push(slice(&awards, pos, pos + part.len()));
            }
            pos += part.len() + '、'.len_utf8();
        }
        x["honors"] = V::Array(groups);
        x["tags"] = V::Array(
            list(&x["tags"])
                .iter()
                .map(|label| {
                    let mut colors = x["palette"].clone();
                    if let Some(custom) = list(&x["tagColors"])
                        .iter()
                        .rev()
                        .find(|t| t["label"] == *label)
                        .and_then(|t| t["palette"].as_object())
                    {
                        colors.as_object_mut().unwrap().extend(custom.clone());
                    }
                    json!({"label":label,"colors":colors})
                })
                .collect(),
        );
        x.as_object_mut().unwrap().remove("rich");
    }
    if kind == "experience" {
        media(&mut x, "logo", images)?;
        x.as_object_mut()
            .unwrap()
            .entry("logoWidth")
            .or_insert(json!(45));
        x["meta"] = V::Array(
            ["detail", "date", "department"]
                .iter()
                .filter(|k| !text(&x[**k]).is_empty())
                .map(|k| json!({"k":k,"t":x[*k]}))
                .collect(),
        );
        x["projects"] = entries(x["projects"].take(), "project", export, images)?;
    }
    for k in ["summary", "bullets"] {
        x[k] = lines(&x[k]);
    }
    Ok(x)
}
fn entries(rows: V, kind: &str, export: bool, images: &mut Images) -> Result<V> {
    let V::Array(rows) = rows else {
        return Ok(json!([]));
    };
    let items = rows
        .into_iter()
        .filter(|row| row["hidden"] != true)
        .map(|row| entry(row, kind, export, images))
        .collect::<Result<Vec<_>>>()?;
    Ok(V::Array(items))
}
fn contacts(profile: &V) -> Result<V> {
    let mut values = vec![];
    for (k, icon) in [
        ("phone", "phone"),
        ("email", "mail"),
        ("github", "github"),
        ("website", "globe"),
    ] {
        let t = text(&profile[k]).trim();
        if t.is_empty() {
            continue;
        }
        let custom = |name: &str, fallback: &str| {
            let label = text(&profile[name]);
            if label.is_empty() {
                fallback.to_owned()
            } else {
                label.to_owned()
            }
        };
        let (label, url) = match k {
            "phone" => (custom("phone-display", t), format!("tel:{t}")),
            "email" => (t.to_owned(), format!("mailto:{t}")),
            _ => {
                let bare = t.split_once("://").map_or(t, |(_, v)| v);
                let web = if t.to_lowercase().starts_with("https://")
                    || t.to_lowercase().starts_with("http://")
                {
                    t.to_owned()
                } else {
                    format!("https://{t}")
                };
                ensure!(
                    !bare.split('/').next().unwrap_or("").is_empty()
                        && !web.contains(char::is_whitespace),
                    "请检查 GitHub 或个人网站地址。"
                );
                let label = if k == "github" {
                    format!(
                        "GitHub @{}",
                        custom(
                            "github-name",
                            t.trim_end_matches('/').rsplit('/').next().unwrap_or(t)
                        )
                    )
                } else {
                    custom("website-label", bare.trim_end_matches('/'))
                };
                (label, web)
            }
        };
        values.push(json!({"key":k,"icon":icon,"label":label,"url":url}));
    }
    Ok(V::Array(values))
}
pub fn prepare(mut doc: V, export: bool) -> Result<(V, Images)> {
    let mut images = Images::new();
    let mut p = doc["profile"].take();
    media(&mut p, "photo", &mut images)?;
    let name = text(&p["name"]).trim();
    ensure!(!export || !name.is_empty(), "请先填写姓名。");
    p["name"] = json!(if name.is_empty() { "姓名" } else { name });
    p["contacts"] = contacts(&p)?;
    let obj = p.as_object_mut().unwrap();
    for (k, v) in [
        ("subtitle", json!("")),
        ("photoHeight", json!(55)),
        ("photoSide", json!("right")),
        ("rounded", json!(false)),
    ] {
        obj.entry(k).or_insert(v);
    }
    let mut sections = vec![];
    for mut sec in doc["sections"].as_array_mut().unwrap().drain(..) {
        if sec["hidden"] == true {
            continue;
        }
        let items = sec["items"].take();
        sec["items"] = match text(&sec["kind"]) {
            "skills" | "list" => lines(&items),
            k => entries(items, k, export, &mut images)?,
        };
        if list(&sec["items"]).is_empty() {
            continue;
        }
        if text(&sec["title"]).trim().is_empty() {
            ensure!(!export, "请填写栏目名称。");
            sec["title"] = json!("未命名栏目");
        }
        if sec["items"][0]["pageBreak"] == true {
            sec["pageBreak"] = true.into();
            sec["items"][0]["pageBreak"] = false.into();
        }
        sections.push(sec);
    }
    Ok((json!({"profile":p,"sections":sections}), images))
}
