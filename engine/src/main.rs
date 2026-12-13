//! One UTF-8 JSON request and one response per line. Reserve stdout for the bridge.
mod content;
mod library;
mod model;
mod preview;
mod render;
use anyhow::{Context, Result};
use model::text;
use serde_json::{Value as V, json};
use std::{
    io::{self, BufRead, Write},
    path::PathBuf,
};

struct Worker {
    lib: library::Library,
    renderer: render::Renderer,
}
impl Worker {
    fn open() -> Result<Self> {
        let store = PathBuf::from(std::env::args_os().nth(1).context("缺少数据目录。")?);
        let system = !std::env::args_os()
            .skip(2)
            .any(|v| v == "--no-system-fonts");
        let renderer = render::Renderer::new(&store, system)?;
        let lib = library::Library::open(&store)?;
        Ok(Self { lib, renderer })
    }
    fn request(&mut self, mut req: V) -> Result<V> {
        match text(&req["action"]) {
            "fonts" => self
                .renderer
                .fonts(req["reload"] == true, text(&req["installed"])),
            "thumbnail" => self
                .renderer
                .render(self.lib.load(text(&req["key"]))?, &req),
            "preview" | "measure" | "export" => {
                let state = req["state"].take();
                self.renderer.render(state, &req)
            }
            _ => {
                let mut reply = self.lib.request(req)?;
                if let Some(doc) = reply.get_mut("doc") {
                    content::styled_doc(doc);
                }
                Ok(reply)
            }
        }
    }
}
fn run() -> Result<()> {
    let mut worker = Worker::open();
    let mut out = io::BufWriter::new(io::stdout().lock());
    for line in io::stdin().lock().lines() {
        let line = line?;
        let result = match &mut worker {
            Ok(engine) => serde_json::from_str(&line)
                .context("请求格式错误。")
                .and_then(|req| engine.request(req)),
            Err(err) => Err(anyhow::anyhow!("{err}")),
        };
        let reply = result.unwrap_or_else(
            |err| json!({"error":err.to_string().chars().take(360).collect::<String>()}),
        );
        serde_json::to_writer(&mut out, &reply)?;
        out.write_all(b"\n")?;
        out.flush()?;
    }
    Ok(())
}
fn main() -> Result<()> {
    std::thread::Builder::new()
        .name("typst".into())
        .stack_size(16 * 1024 * 1024)
        .spawn(run)?
        .join()
        .map_err(|_| anyhow::anyhow!("排版引擎异常退出。"))?
}
