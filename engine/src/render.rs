use crate::{
    content::{self, Images},
    library::old_builds,
    model::*,
    preview::Preview,
};
use anyhow::{Context, Result, anyhow, ensure};
use base64::{Engine, engine::general_purpose::STANDARD};
use serde_json::{Value as V, json};
use sha2::{Digest, Sha256};
use std::{
    collections::{BTreeMap, HashMap},
    fs,
    path::{Path, PathBuf},
};
use typst::{
    Library, LibraryExt, World,
    diag::{FileError, FileResult},
    foundations::{Bytes, Datetime, Dict, Duration, IntoValue},
    syntax::{FileId, RootedPath, Source, VirtualPath, VirtualRoot},
    text::{Font, FontBook, FontInfo},
    utils::{LazyHash, Scalar},
};
use typst_kit::fonts::{self, FontPath, FontStore};
use typst_layout::PagedDocument;

const OPTIONAL: [(&str, &str); 3] = [
    ("SourceHanSansCN", "Source Han Sans"),
    ("Inter", "Inter"),
    ("TeXGyreTermes", "TeX Gyre Termes"),
];

// Never index a partial download. Use the same pinned bytes for old builds
// and for the cache. The installation folder may change on each update.
fn pinned_faces(dir: &Path, folder: &str) -> Option<Vec<(FontPath, FontInfo)>> {
    let mut entries = vec![];
    let prefix = format!("fonts/{folder}/");
    for line in include_str!("../../fonts.sha256").lines() {
        let (digest, file) = line.split_once("  ")?;
        let Some(name) = file.strip_prefix(&prefix) else {
            continue;
        };
        let path = dir.join(name);
        if fs::metadata(&path).ok()?.len() > 24 * 1024 * 1024 {
            return None;
        }
        let bytes = fs::read(&path).ok()?;
        if format!("{:x}", Sha256::digest(&bytes)) != digest {
            return None;
        }
        if name.ends_with(".otf") || name.ends_with(".ttf") {
            entries.push((FontPath { path, index: 0 }, FontInfo::new(&bytes, 0)?));
        }
    }
    (!entries.is_empty()).then_some(entries)
}
struct Families {
    fonts: FontStore,
    names: Vec<String>,
    sources: BTreeMap<&'static str, &'static str>,
}
impl Families {
    fn load(store: &Path, system: bool) -> Result<Self> {
        let mut fonts = FontStore::new();
        let mut sources = BTreeMap::new();
        fonts.extend(
            pinned_faces(Path::new("fonts/SourceHanSerifCN"), "SourceHanSerifCN")
                .context("内置思源宋体校验失败，请重新解压程序。")?,
        );
        sources.insert(SERIF, "bundled");
        let builds = old_builds(store);
        for (folder, family) in OPTIONAL {
            if let Some(faces) = pinned_faces(&store.join("Fonts").join(folder), folder) {
                fonts.extend(faces);
                sources.insert(family, "cache");
            } else if let Some(faces) = builds
                .iter()
                .find_map(|p| pinned_faces(&p.join("fonts").join(folder), folder))
            {
                fonts.extend(faces);
                sources.insert(family, "legacy");
            }
        }
        if system {
            fonts.extend(fonts::system());
        }
        let names = fonts
            .book()
            .families()
            .map(|(name, _)| name.to_owned())
            .collect();
        Ok(Self {
            fonts,
            names,
            sources,
        })
    }
    fn resolve(&self, style: &mut V, strict: bool) -> Result<Vec<String>> {
        let mut missing = vec![];
        for k in FONT_KEYS {
            let family = text(&style[k]);
            if self.names.iter().any(|n| n == family) {
                continue;
            }
            if !missing.iter().any(|n| n == family) {
                missing.push(family.to_owned());
            }
            let fallback = if matches!(k, "latin" | "contact") {
                [TIMES, "TeX Gyre Termes", "Arial", "Inter"]
                    .into_iter()
                    .find(|x| self.names.iter().any(|n| n == x))
                    .unwrap_or(SERIF)
            } else {
                SERIF
            };
            style[k] = json!(fallback);
        }
        ensure!(
            !strict || missing.is_empty(),
            "缺少字体 {}。请在排版样式里安装或改选字体后导出。",
            missing.join("、")
        );
        Ok(missing)
    }
}

// Typst sees exactly two sources, four icons and the current request's images.
// It cannot open arbitrary local files or resolve network packages.
struct Project {
    main: FileId,
    sources: HashMap<FileId, Source>,
    icons: HashMap<FileId, Bytes>,
}
fn id(path: &str) -> FileId {
    RootedPath::new(VirtualRoot::Project, VirtualPath::new(path).unwrap()).intern()
}
impl Project {
    fn open() -> Result<Self> {
        let mut sources = HashMap::new();
        for name in ["resume.typ", "typst/template.typ"] {
            let file = id(name);
            sources.insert(file, Source::new(file, fs::read_to_string(name)?));
        }
        let mut icons = HashMap::new();
        for icon in ["phone", "mail", "github", "globe"] {
            let name = format!("resume/assets/icons/{icon}.svg");
            icons.insert(id(&name), Bytes::new(fs::read(&name)?));
        }
        Ok(Self {
            main: id("resume.typ"),
            sources,
            icons,
        })
    }
}
struct ResumeWorld<'a> {
    project: &'a Project,
    fonts: &'a FontStore,
    library: LazyHash<Library>,
    images: Images,
}
impl World for ResumeWorld<'_> {
    fn library(&self) -> &LazyHash<Library> {
        &self.library
    }
    fn book(&self) -> &LazyHash<FontBook> {
        self.fonts.book()
    }
    fn main(&self) -> FileId {
        self.project.main
    }
    fn source(&self, file: FileId) -> FileResult<Source> {
        self.project
            .sources
            .get(&file)
            .cloned()
            .ok_or(FileError::AccessDenied)
    }
    fn file(&self, file: FileId) -> FileResult<Bytes> {
        if let Some(icon) = self.project.icons.get(&file) {
            return Ok(icon.clone());
        }
        if !matches!(file.root(), VirtualRoot::Project) {
            return Err(FileError::AccessDenied);
        }
        self.images
            .get(file.vpath().get_without_slash())
            .cloned()
            .ok_or(FileError::AccessDenied)
    }
    fn font(&self, i: usize) -> Option<Font> {
        self.fonts.font(i)
    }
    fn today(&self, _: Option<Duration>) -> Option<Datetime> {
        None
    }
}
pub struct Renderer {
    store: PathBuf,
    system: bool,
    families: Families,
    project: Project,
    cache: Preview,
}
impl Renderer {
    pub fn new(store: &Path, system: bool) -> Result<Self> {
        Ok(Self {
            store: store.to_owned(),
            system,
            families: Families::load(store, system)?,
            project: Project::open()?,
            cache: Preview::default(),
        })
    }
    pub fn fonts(&mut self, reload: bool, installed: &str) -> Result<V> {
        if reload || !installed.is_empty() {
            if reload {
                self.families = Families::load(&self.store, self.system)?;
            } else if let Some((dir, family)) = OPTIONAL
                .iter()
                .copied()
                .find(|(_, name)| *name == installed)
            {
                // Only parse the newly downloaded faces. Never rescan all of
                // Windows or hold the renderer lock during a network transfer.
                if !self.families.names.iter().any(|s| s == family) {
                    let faces = pinned_faces(&self.store.join("Fonts").join(dir), dir)
                        .context("字体文件不完整，请重新下载。")?;
                    ensure!(
                        faces.iter().all(|(_, info)| info.family.as_str() == family),
                        "字体名称与清单不符。"
                    );
                    self.families.fonts.extend(faces);
                    self.families.names.push(family.to_owned());
                    self.families.sources.insert(family, "cache");
                }
            }
            self.cache = Preview::default();
            comemo::evict(0);
        }
        Ok(json!({"fonts":self.families.names,"sources":self.families.sources}))
    }
    pub fn render(&mut self, mut doc: V, req: &V) -> Result<V> {
        validate(&mut doc)?;
        let action = text(&req["action"]);
        let export = action == "export";
        let mut style = doc["style"].take();
        let missing = self.families.resolve(&mut style, export)?;
        let (data, images) = content::prepare(doc, export)?;
        let inputs: Dict = [
            ("data", data.to_string()),
            ("style", style.to_string()),
            ("preview", if export { "0" } else { "1" }.to_owned()),
        ]
        .into_iter()
        .map(|(k, s)| (k.into(), s.as_str().into_value()))
        .collect();
        let world = ResumeWorld {
            project: &self.project,
            fonts: &self.families.fonts,
            images,
            library: LazyHash::new(Library::builder().with_inputs(inputs).build()),
        };
        let doc = typst::compile::<PagedDocument>(&world)
            .output
            .map_err(|errors| anyhow!("排版失败：{}", errors[0].message))?;
        let result = match action {
            "export" => {
                let bytes = typst_pdf::pdf(&doc, &Default::default())
                    .map_err(|errors| anyhow!("导出失败：{}", errors[0].message))?;
                json!({"pdf":STANDARD.encode(bytes)})
            }
            "thumbnail" => {
                let opts = typst_render::RenderOptions {
                    pixel_per_pt: Scalar::new(30.0 / 72.0),
                    ..Default::default()
                };
                let pix = typst_render::render(
                    doc.pages().first().context("简历没有可预览的页面。")?,
                    &opts,
                );
                json!({"image":STANDARD.encode(pix.encode_png()?)})
            }
            "measure" => json!({"count":doc.pages().len()}),
            _ => {
                let mut result = self.cache.pages(&doc, &data, &style, req)?;
                result["missingFonts"] = json!(missing);
                result
            }
        };
        comemo::evict(5);
        Ok(result)
    }
}
