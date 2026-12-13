"""Build the offline x64 Windows app. Requires only the Python standard library."""
import argparse
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time
from urllib.request import urlopen
from zipfile import ZipFile, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parent
CACHE = ROOT / ".cache"
DIST = ROOT / "dist"
DESKTOP = ROOT / "desktop"
FONT_REV = "d66565403a8abb95d465d0d793987eebf4c77d87"

# Keep the inputs explicit. Never include exports, user libraries or local QA files.
APP_FILES = """
LICENSE library.py render.py resume.typ typst/template.typ
resume/assets/icons/LICENSE.txt resume/assets/icons/github.svg
resume/assets/icons/globe.svg resume/assets/icons/mail.svg resume/assets/icons/phone.svg
ui/app.js ui/core.js ui/edit.js ui/editor.css ui/flight.svg ui/index.html
ui/library.css ui/mark.svg ui/preview.js ui/rich.js ui/studio.css ui/style.js ui/surface.js
""".split()


def sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def fetch(url, checksum, offline, filename=None):
    path = CACHE / (filename or url.rsplit("/", 1)[-1])
    if not path.exists():
        if offline:
            raise SystemExit(f"离线缓存缺失：{path}")
        for attempt in range(3):
            try:
                print(f"下载 {path.name}", flush=True)
                with tempfile.TemporaryDirectory(dir=CACHE) as tmp:
                    part = Path(tmp) / "download"
                    with urlopen(url, timeout=120) as source, part.open("wb") as output:
                        shutil.copyfileobj(source, output)
                    if checksum and sha256(part) != checksum:
                        raise OSError(f"下载校验失败：{path.name}")
                    part.replace(path)
                break
            except OSError as error:
                if attempt == 2:
                    raise SystemExit(f"下载失败：{url}\n{error}") from error
                time.sleep(2 ** attempt)
    if checksum and sha256(path) != checksum:
        raise SystemExit(f"缓存文件校验失败，请移除后重新构建：{path}")
    return path


def dependencies(stage, offline):
    py = fetch(
        "https://www.python.org/ftp/python/3.13.5/python-3.13.5-embed-amd64.zip",
        "7d2650fd9d1b9d002d4a315d5f354247fd6a44f30517c7ef577b08f57a0fb6d9", offline)
    wheel = fetch(
        "https://files.pythonhosted.org/packages/58/69/"
        "c30e8d8fdad3532f730a71f6f251028050f4c09d042da2d52123b73e21f8/"
        "typst-0.15.2-cp39-abi3-win_amd64.whl",
        "98b69d80bf15ce36528b89e68a83a5af130071865f0bf96e24c118fa114592ec", offline)
    webview = fetch(
        "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/"
        "1.0.2903.40/microsoft.web.webview2.1.0.2903.40.nupkg",
        "ef128016dd1e51c59178c827ed5b8aa3322c57afa8675d930f8109505542ad74", offline)
    # GitHub may regenerate ZIP metadata. Check the files we use, including licenses.
    fonts = fetch(
        f"https://codeload.github.com/auberginewly/aubergine-resume-typst/zip/{FONT_REV}",
        None, offline, f"aubergine-{FONT_REV}.zip")

    engine = stage / "engine"
    with ZipFile(py) as z:
        z.extractall(engine)
    (engine / "python313._pth").write_bytes(b"python313.zip\r\n.\r\n..\r\n")
    with ZipFile(wheel) as z:
        for name in ("__init__.py", "__init__.pyi", "_typst.pyd", "py.typed"):
            z.extract("typst/" + name, engine)
        (engine / "typst/LICENSE").write_bytes(z.read("typst-0.15.2.dist-info/licenses/LICENSE"))
    with ZipFile(webview) as z:
        for name in ("Microsoft.Web.WebView2.Core.dll", "Microsoft.Web.WebView2.WinForms.dll"):
            (stage / name).write_bytes(z.read("lib/net462/" + name))
        (stage / "WebView2Loader.dll").write_bytes(z.read("runtimes/win-x64/native/WebView2Loader.dll"))
        (stage / "webview-license.txt").write_bytes(z.read("LICENSE.txt"))
    with ZipFile(fonts) as z:
        for line in (ROOT / "fonts.sha256").read_text(encoding="utf-8").splitlines():
            expected, name = line.split("  ", 1)
            content = z.read(f"aubergine-resume-typst-{FONT_REV}/{name}")
            if hashlib.sha256(content).hexdigest() != expected:
                raise SystemExit(f"字体资源校验失败：{name}，请检查 {fonts}")
            target = stage / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(content)


def main():
    parser = argparse.ArgumentParser(description="构建并测试卷卷简历 Windows x64 版")
    parser.add_argument("--offline", action="store_true", help="只使用 .cache 内已下载的依赖")
    args = parser.parse_args()
    if sys.platform != "win32":
        raise SystemExit("请在 64 位 Windows 上构建。")
    csc = Path(os.environ["WINDIR"]) / "Microsoft.NET/Framework64/v4.0.30319/csc.exe"
    if not csc.is_file():
        raise SystemExit(f"找不到 .NET Framework 4.x C# 编译器：{csc}")
    compile_cs = [csc, "/nologo", "/target:winexe", "/platform:x64",
                  "/codepage:65001", f"/win32icon:{DESKTOP / 'app.ico'}"]
    CACHE.mkdir(exist_ok=True)
    DIST.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=DIST) as folder:
        temp = Path(folder)
        stage = temp / "app"
        for name in APP_FILES:
            target = stage / name
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ROOT / "app" / name, target)
        dependencies(stage, args.offline)
        print("编译桌面程序", flush=True)
        subprocess.run([*compile_cs, f"/out:{stage / 'Studio.exe'}", "/r:System.Web.Extensions.dll",
                        f"/r:{stage / 'Microsoft.Web.WebView2.Core.dll'}",
                        f"/r:{stage / 'Microsoft.Web.WebView2.WinForms.dll'}",
                        DESKTOP / "Studio.cs"], check=True)
        subprocess.run([sys.executable, "-X", "utf8", ROOT / "tests/smoke.py", stage], check=True)

        archive = temp / "app.zip"
        with ZipFile(archive, "w", ZIP_DEFLATED, compresslevel=5) as z:
            for path in sorted(stage.rglob("*")):
                if path.is_file():
                    z.write(path, path.relative_to(stage).as_posix())
        source = (DESKTOP / "Launch.cs").read_text(encoding="utf-8-sig")
        launcher = temp / "Launcher.cs"
        launcher.write_text(source.replace("PACKAGE_HASH", sha256(archive)[:12]), encoding="utf-8-sig")
        output = temp / "卷卷简历.exe"
        subprocess.run([*compile_cs, f"/out:{output}", "/r:System.IO.Compression.dll",
                        "/r:System.IO.Compression.FileSystem.dll", f"/resource:{archive},studio.zip",
                        launcher], check=True)
        output = output.replace(DIST / output.name)
        print(f"构建成功：{output}\nSHA-256  {sha256(output)}")


if __name__ == "__main__":
    main()
