//! Keep the v2.4 incremental SVG protocol. The client acknowledges page hashes,
//! so overwritten or out-of-order edits can never depend on an unseen glyph.
use crate::model::{list, text};
use anyhow::{Result, ensure};
use base64::{Engine, engine::general_purpose::STANDARD};
use flate2::{Compression, write::GzEncoder};
use serde_json::{Value as V, json};
use sha2::{Digest, Sha256};
use std::{
    collections::{HashMap, HashSet},
    io::Write,
    sync::Arc,
};
use typst_layout::PagedDocument;

type Region = (String, f64, f64, f64, f64);
type Glyphs = HashMap<String, usize>;
#[derive(Default)]
pub struct Preview {
    cache: HashMap<String, Arc<(Vec<Region>, Glyphs)>>,
}
fn regions(svg: &str) -> Result<Vec<Region>> {
    fn visit(n: roxmltree::Node, mut x: f64, mut y: f64, out: &mut Vec<Region>) {
        if let Some(transform) = n
            .attribute("transform")
            .and_then(|t| t.strip_prefix("translate("))
        {
            let mut v = transform
                .split(')')
                .next()
                .unwrap_or("")
                .split([',', ' '])
                .filter_map(|t| t.parse::<f64>().ok());
            x += v.next().unwrap_or_default();
            y += v.next().unwrap_or_default();
        }
        if n.has_tag_name("a") {
            let Some(key) = n
                .attributes()
                .find(|a| a.name() == "href")
                .and_then(|a| a.value().strip_prefix("https://field.invalid/"))
            else {
                return;
            };
            let Some(rect) = n.first_element_child() else {
                return;
            };
            let num = |name: &str| {
                rect.attribute(name)
                    .and_then(|a| a.parse::<f64>().ok())
                    .unwrap_or_default()
            };
            let (w, h) = (num("width"), num("height"));
            if let Some((id, left, top, width, _)) = out.last_mut() {
                if id == key && (*top - y).abs() < 1. && (*left + *width - x).abs() < 4. {
                    *width = x + w - *left;
                    return;
                }
            }
            out.push((key.to_string(), x, y, w, h));
        } else {
            for c in n
                .children()
                .filter(|c| c.has_tag_name("g") || c.has_tag_name("a"))
            {
                visit(c, x, y, out);
            }
        }
    }
    let body = svg.split_once("<defs>").map(|(s, _)| format!("{s}</svg>"));
    let dom = roxmltree::Document::parse(body.as_deref().unwrap_or(svg))?;
    let mut hits = vec![];
    visit(dom.root_element(), 0., 0., &mut hits);
    for (_, x, y, w, h) in &mut hits {
        for v in [x, y, w, h] {
            // Round the original value directly. Multiplying first changes
            // some halfway coordinates by 0.01 pt compared with v2.4.
            *v = format!("{:.2}", *v).parse()?;
        }
    }
    Ok(hits)
}
fn diagnose(pages: &[&[Region]], data: &V, target: u64) -> Vec<V> {
    let mut issues = vec![];
    let mut titles = HashSet::new();
    for section in list(&data["sections"]) {
        titles.insert(format!("{}.title", text(&section["id"])));
        for item in list(&section["items"]) {
            for row in std::iter::once(item).chain(list(&item["projects"])) {
                if row.get("title").is_some()
                    && ["summary", "bullets", "projects"]
                        .iter()
                        .any(|k| !list(&row[*k]).is_empty())
                {
                    titles.insert(format!("{}.title", text(&row["id"])));
                }
            }
        }
    }
    if pages.len() as u64 > target {
        issues.push(json!([
            "",
            format!("当前共 {} 页，超过目标 {target} 页。", pages.len())
        ]));
    }
    for (i, &page) in pages.iter().enumerate() {
        let index = i + 1;
        let Some(first) = page.first() else {
            issues.push(json!(["", format!("第 {index} 页没有可见内容。")]));
            continue;
        };
        if let Some(out) = page.iter().find(|(_, x, y, w, h)| {
            *x < -0.3 || *y < -0.3 || x + w > 595.27559 + 0.3 || y + h > 841.88976 + 0.3
        }) {
            issues.push(json!([out.0, format!("第 {index} 页有内容超出纸张边界。")]));
        }
        let last = page
            .iter()
            .max_by(|a, b| (a.2 + a.4).total_cmp(&(b.2 + b.4)))
            .unwrap();
        if titles.contains(&last.0) {
            issues.push(json!([
                last.0,
                format!("第 {index} 页末尾可能有孤立标题。")
            ]));
        }
        if index == pages.len() && i > 0 && last.2 + last.4 < 841.88976 * 0.38 {
            issues.push(json!([last.0, "末页留白较多，可尝试调整分页或缩减间距。"]));
        }
        if i > 0
            && pages[i - 1].last().is_some_and(|r| r.0 == first.0)
            && page.iter().filter(|r| r.0 == first.0).count() == 1
        {
            issues.push(json!([
                first.0,
                format!("第 {index} 页开头有跨页段落的单行。")
            ]));
        }
    }
    issues
}
fn encode(data: &str) -> Result<String> {
    let mut gz = GzEncoder::new(Vec::new(), Compression::fast());
    gz.write_all(data.as_bytes())?;
    Ok(STANDARD.encode(gz.finish()?))
}
fn pack(svg: &str, prev: Option<&Glyphs>) -> Result<(V, Glyphs)> {
    let mut glyphs = Glyphs::new();
    let Some(start) = svg.find("<symbol ") else {
        return Ok((json!({"data":encode(svg)?}), glyphs));
    };
    let mut pieces = svg[start..].split("</symbol>").collect::<Vec<_>>();
    let tail = pieces.pop().unwrap_or_default();
    let mut order = vec![];
    let mut packet = vec![&svg[..start]];
    for (index, part) in pieces.into_iter().enumerate() {
        if let Some(old) = prev.and_then(|p| p.get(part)) {
            order.push(*old as i64);
        } else {
            order.push(-1);
            packet.push(part);
        }
        glyphs.insert(part.to_string(), index);
    }
    packet.push(tail);
    Ok((
        json!({"data":encode(&packet.join("\0"))?,"order":order}),
        glyphs,
    ))
}
impl Preview {
    pub fn pages(&mut self, doc: &PagedDocument, data: &V, style: &V, req: &V) -> Result<V> {
        let live = req["live"] == true;
        let known = list(&req["known"]);
        let mut pages = vec![];
        let mut hashes = vec![];
        let mut states = vec![];
        let mut next = HashMap::new();
        for (i, page) in doc.pages().iter().enumerate() {
            let svg = typst_svg::svg(page, &Default::default());
            let key = format!("{:x}", Sha256::digest(svg.as_bytes()));
            let prior = known.get(i).map(text).unwrap_or("");
            if let Some(old) = self.cache.get(prior) {
                next.insert(prior.to_owned(), old.clone());
            }
            let state = if live && key == prior && self.cache.contains_key(&key) {
                pages.push(V::Null);
                self.cache[&key].clone()
            } else {
                let boxes = regions(&svg)?;
                let (packet, glyphs) = if live {
                    pack(&svg, self.cache.get(prior).map(|s| &s.1))?
                } else {
                    (V::String(encode(&svg)?), Glyphs::new())
                };
                pages.push(packet);
                Arc::new((boxes, glyphs))
            };
            if live {
                next.insert(key.clone(), state.clone());
            }
            states.push(state);
            hashes.push(key);
        }
        let boxes: Vec<_> = states.iter().map(|s| s.0.as_slice()).collect();
        ensure!(boxes.iter().any(|b| !b.is_empty()), "无法读取预览坐标。");
        let issues = diagnose(&boxes, data, style["target"].as_f64().unwrap_or(2.) as u64);
        if live {
            self.cache = next;
        }
        Ok(json!({"pages":pages,"hashes":hashes,"regions":boxes,"issues":issues}))
    }
}
