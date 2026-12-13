# 卷卷简历

Windows 上的离线简历编辑器。左侧直接编辑文字，右侧用 Typst 预览 A4 页面。针对不同岗位，可以复制一份简历再改内容，原版会单独保留。

[下载 Windows x64 版](https://github.com/cvrlss/juanjuan-resume/releases/latest) · [从源码构建](#从源码构建) · [数据与备份](#数据与备份)

![卷卷简历的编辑区和 A4 实时预览，使用虚构示例资料](docs/images/editor.png)

## 开始使用

1. 在 Releases 的 **Assets** 中下载以 `win-x64.exe` 结尾的程序，双击运行。首次启动会解压内置引擎和字体。
2. 选择 **新建简历**，或通过 **导入工程** 打开之前保存的卷卷简历 JSON 文件。
3. 选中文字即可加粗、设置下划线或添加链接。点击右侧预览中的内容，可以定位到对应的编辑区域。
4. 在 **排版样式** 中统一调整标题、正文、英文与联系方式的字体和字号。公司卡片、学校和标签可单独配色，也可以上传公司 Logo。
5. 用 **保存工程** 导出可继续编辑的 JSON，用 **导出 PDF** 生成投递文件。

适用于 64 位 Windows 10 / 11，需要 .NET Framework 4.8 和 [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)。应用已内置 Python、Typst 和默认字体。编辑、预览和导出均在本机完成。

| 多份简历与回收站 | 深色界面与排版设置 |
| --- | --- |
| [![简历库](docs/images/library.png)](docs/images/library.png) | [![深色排版面板](docs/images/dark.png)](docs/images/dark.png) |

截图使用虚构资料。首次使用时可以从空白简历开始。

## 数据与备份

- 程序自动保存到 `%LOCALAPPDATA%\MingResume\User\LibraryV2`。为兼容旧版，数据目录沿用原名。
- 每份简历最多保留 20 个历史快照，移入回收站的简历会在 30 天后清理。
- 换电脑前请分别保存各份 JSON 工程。工程可能包含联系方式、照片和 Logo，请妥善保管。仅复制 EXE 无法迁移简历库。
- 默认字体随应用提供。若使用了系统字体，请在另一台电脑上安装相同字体，或在排版面板重新选择。

## 从源码构建

在 Windows x64 上准备 Python 3.10 或更高版本，以及 .NET Framework 4.x 的 64 位 C# 编译器。在仓库根目录运行以下命令。

```powershell
python build.py
```

首次构建会下载并校验 CPython 3.13.5、Typst Python 绑定 0.15.2、WebView2 SDK 1.0.2903.40 和字体资源。脚本只依赖 Python 标准库。缓存齐全后可以使用 `python build.py --offline`。

构建过程会用临时简历库测试保存、恢复、富文本预览、缩略图和 PDF 导出。通过后生成 `dist\卷卷简历.exe`。如需核对下载文件，可将下方命令的文件名换成实际文件名，与发布页给出的 SHA-256 比较。

```powershell
Get-FileHash .\JuanJuanResume-v2.4.2-win-x64.exe -Algorithm SHA256
```

## 项目结构

| 路径 | 用途 |
| --- | --- |
| [desktop/](desktop/) | WinForms 桌面窗口、WebView2 通信和单文件启动器 |
| [app/ui/](app/ui/) | 简历库、富文本编辑器、排版设置和实时预览 |
| [app/library.py](app/library.py) | 工程校验、自动保存、迁移、历史版本和回收站 |
| [app/render.py](app/render.py) | Typst 渲染、预览缓存、版面检查和 PDF 导出 |
| [app/typst/template.typ](app/typst/template.typ) | 简历版式与各栏目排版规则 |
| [build.py](build.py) · [tests/smoke.py](tests/smoke.py) | 构建与独立临时环境测试 |

## 来源与致谢

简历排版参考 [aubergine-resume-typst](https://github.com/auberginewly/aubergine-resume-typst/tree/d66565403a8abb95d465d0d793987eebf4c77d87)，保留其 [MIT 许可](app/LICENSE)。联系方式图标来自 [Feather](https://github.com/feathericons/feather)，详见[图标许可](app/resume/assets/icons/LICENSE.txt)。

构建脚本从固定版本提取思源宋体、思源黑体、Inter、TeX Gyre Termes 及对应许可，逐项核对 [SHA-256 清单](fonts.sha256)。运行包同时保留了 CPython、Typst Python 绑定和 WebView2 SDK 的许可文件。
