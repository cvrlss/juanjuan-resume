"""Exercise the packaged interpreter, library and Typst with a disposable profile."""
from base64 import b64decode
from pathlib import Path
import gzip
import json
import subprocess
import sys
import tempfile
import uuid


def check(worker):
    def request(action, **args):
        data = json.dumps({"action": action, **args}, ensure_ascii=False)
        worker.stdin.write(data + "\n")
        worker.stdin.flush()
        line = worker.stdout.readline()
        if not line:
            raise RuntimeError(f"渲染进程提前退出：{action}")
        reply = json.loads(line)
        if "error" in reply:
            raise RuntimeError(f"{action}：{reply['error']}")
        return reply

    assert not request("init")["records"]
    doc = request("new", title="排版测试")["doc"]
    assert not doc["profile"]["name"] and all(not s["items"] for s in doc["sections"])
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
    assert request("history", key=key)["history"]
    assert request("activate", key=key)["doc"]["profile"]["name"] == "示例用户"
    page = request("preview", state=doc)
    assert page["regions"][0] and b"<svg" in gzip.decompress(b64decode(page["pages"][0]))
    live = request("preview", state=doc, live=True)
    same = request("preview", state=doc, live=True, known=live["hashes"])
    assert same["pages"] == [None] * len(page["pages"])
    assert b64decode(request("thumbnail", key=key)["image"]).startswith(b"\x89PNG")
    pdf = b64decode(request("export", state=doc)["pdf"])
    assert pdf.startswith(b"%PDF-") and pdf.rstrip().endswith(b"%%EOF")
    assert request("delete", key=key)["records"][0]["deleted"]
    assert not request("restore", key=key)["records"][0]["deleted"]
    print(f"测试通过：独立简历库、保存与恢复、富文本、预览缓存、缩略图、PDF（{len(pdf)} 字节）")


def main():
    app = Path(sys.argv[1]).resolve()
    with tempfile.TemporaryDirectory(prefix="resume-test-") as profile:
        cmd = [app / "engine/python.exe", "-B", "-X", "utf8", "-u", "render.py", profile]
        with subprocess.Popen(cmd, cwd=app, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                              encoding="utf-8") as worker:
            try:
                check(worker)
            finally:
                worker.stdin.close()
                worker.wait(timeout=15)
            if worker.returncode:
                raise RuntimeError(f"渲染进程返回 {worker.returncode}")


if __name__ == "__main__":
    main()
