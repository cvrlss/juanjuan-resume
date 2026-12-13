"""Exercise the packaged Rust engine, library and Typst with a disposable profile."""
from base64 import b64decode
from contextlib import contextmanager
from pathlib import Path
from copy import deepcopy
import hashlib
import gzip
import json
import subprocess
import sys
import tempfile
import time
import uuid


DEFAULT_FONTS = dict(heading="Source Han Serif", body="Source Han Serif",
                     contact="Times New Roman", latin="Times New Roman")


@contextmanager
def engine(app, profile, *flags):
    def request(action, expect_error=False, **args):
        data = json.dumps({"action": action, **args}, ensure_ascii=False)
        worker.stdin.write(data + "\n")
        worker.stdin.flush()
        line = worker.stdout.readline()
        if not line:
            raise RuntimeError(f"渲染进程提前退出：{action}")
        reply = json.loads(line)
        if expect_error:
            assert "error" in reply, action
            return reply["error"]
        if "error" in reply:
            raise RuntimeError(f"{action}：{reply['error']}")
        return reply

    with subprocess.Popen([app / "resume-engine.exe", profile, *flags], cwd=app,
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE, encoding="utf-8") as worker:
        try:
            yield request
        finally:
            worker.stdin.close()
            worker.wait(timeout=15)
        if worker.returncode:
            raise RuntimeError(f"渲染进程返回 {worker.returncode}")


def unpack(result, previous=()):
    """Rebuild the first SVG the same way as the editor, including glyph deltas."""
    page = result["pages"][0]
    parts = gzip.decompress(b64decode(page["data"])).split(b"\0")
    new = iter(parts[1:-1])
    glyphs = [next(new) if i == -1 else previous[i] for i in page["order"]]
    assert next(new, None) is None
    svg = parts[0] + b"".join(g + b"</symbol>" for g in glyphs) + parts[-1]
    assert hashlib.sha256(svg).hexdigest() == result["hashes"][0]
    return glyphs


def check(request):
    initial = request("init")
    assert not initial["records"]
    assert DEFAULT_FONTS.items() <= initial["defaultStyle"].items()
    doc = request("new", title="排版测试")["doc"]
    assert not doc["profile"]["name"] and all(not s["items"] for s in doc["sections"])
    assert DEFAULT_FONTS.items() <= doc["style"].items()
    if "Times New Roman" not in request("fonts")["fonts"]:
        doc["style"].update(contact="Source Han Serif", latin="Source Han Serif")
    key = doc["id"]
    doc["profile"].update(name="示例用户", email="demo@example.com")
    sections = {s["kind"]: s["items"] for s in doc["sections"]}
    sections["education"].append(dict(id=uuid.uuid4().hex, school="示例大学", detail="计算机科学",
                                      tags=["本科"], palette={"tag": "#eaf1f8"}))
    sections["experience"].append(dict(id=uuid.uuid4().hex, title="示例科技", detail="开发实习生",
                                       palette={"bg": "#eff6ff"}))
    sections["skills"].append(dict(id=uuid.uuid4().hex, text="开发语言 Python",
                                   rich={"text": [{"t": "开发语言", "b": True}, {"t": " Python"}]}))
    assert request("draft", state=doc, checkpoint=True)["ok"]
    stamp = request("history", key=key)["history"][0]["stamp"]
    assert request("activate", key=key)["doc"]["profile"]["name"] == "示例用户"
    page = request("preview", state=doc)
    assert page["regions"][0] and b"<svg" in gzip.decompress(b64decode(page["pages"][0]))
    live = request("preview", state=doc, live=True)
    same = request("preview", state=doc, live=True, known=live["hashes"])
    assert same["pages"] == [None] * len(page["pages"])
    glyphs = unpack(live)
    doc["profile"]["name"] += "甲"
    changed = request("preview", state=doc, live=True, known=live["hashes"])
    assert any(n >= 0 for n in changed["pages"][0]["order"])
    unpack(changed, glyphs)
    assert request("preview", state=doc)["hashes"] == changed["hashes"]
    assert b64decode(request("thumbnail", key=key)["image"]).startswith(b"\x89PNG")
    pdf = b64decode(request("export", state=doc)["pdf"])
    assert pdf.startswith(b"%PDF-") and pdf.rstrip().endswith(b"%%EOF")
    assert request("delete", key=key)["records"][0]["deleted"]
    assert not request("restore", key=key)["records"][0]["deleted"]
    assert not request("recover", key=key, stamp=stamp)["doc"]["profile"]["name"]
    request("activate", key="../session", expect_error=True)
    v1 = dict(version=1, style=dict(split=True), data=dict(
        profile=dict(name="测试"), education=[], skills=["旧版工程"], experience=[],
        projects=[dict(title="旧项目", bullets=["旧内容"])]))
    converted = request("import", state=v1)["doc"]
    assert converted["version"] == 2 and converted["sections"][2]["pageBreak"]
    assert converted["sections"][2]["items"][0]["bullets"][0]["text"] == "旧内容"
    print(f"测试通过：独立简历库、保存与恢复、富文本、预览缓存、缩略图、PDF（{len(pdf)} 字节）")


def check_upgrade(app, profile):
    library = profile / "LibraryV2"
    originals, copies = {}, {}
    for i in range(3):
        key = uuid.uuid4().hex
        folder = library / key
        (folder / "history").mkdir(parents=True)
        doc = dict(id=key, title=f"原稿{i}", version=2, profile=dict(name="示例"),
                   sections=[], style=dict(body="Source Han Sans", bodySize=11, ink="#123456"))
        for p in (folder / "resume.json", folder / "history/1.json"):
            originals[p] = json.dumps(doc, ensure_ascii=False, indent=2).encode()
            p.write_bytes(originals[p])
        if i == 2:
            (folder / "deleted.json").write_text(str(time.time()))
            continue
        copy_id = uuid.uuid5(uuid.NAMESPACE_OID, "MingResume/2.5/" + key).hex
        expected = deepcopy(doc)
        expected.update(id=copy_id, title=doc["title"] + " · 新字体")
        expected["style"].update(DEFAULT_FONTS)
        copies[copy_id] = expected
        if i == 0:
            (library / "session.json").write_text(json.dumps(key))
            active = copy_id

    for _ in range(2):
        with engine(app, profile, "--no-system-fonts") as request:
            data = request("init")
            assert not data["warnings"] and data["doc"]["id"] == active
            assert len(data["records"]) == 5 and sum(not r["deleted"] for r in data["records"]) == 4
            for p, raw in originals.items():
                assert p.read_bytes() == raw
            for key, doc in copies.items():
                assert json.loads((library / key / "resume.json").read_bytes()) == doc
            fonts = request("fonts")
            assert fonts["sources"] == {"Source Han Serif": "bundled"}
            assert "Times New Roman" not in fonts["fonts"]
            assert request("preview", state=data["doc"])["missingFonts"] == ["Times New Roman"]
            assert "Times New Roman" in request("export", state=data["doc"], expect_error=True)
    print("测试通过：只迁移一次、原稿与历史保留、回收站跳过、缺字体预览与导出提示")


def main():
    app = Path(sys.argv[1]).resolve()
    with tempfile.TemporaryDirectory(prefix="resume-test-") as profile:
        with engine(app, Path(profile) / "clean/User") as request:
            check(request)
        check_upgrade(app, Path(profile) / "upgrade/User")


if __name__ == "__main__":
    main()
