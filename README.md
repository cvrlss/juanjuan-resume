# 卷卷简历 1.0

Windows 上的离线简历编辑器。左侧直接编辑文字，右侧用 Typst 预览 A4 页面。针对不同岗位，可以复制一份简历再改内容，原版会单独保留。

[下载 Windows x64 版](https://github.com/cvrlss/juanjuan-resume/releases/latest) · [从源码构建](#从源码构建) · [数据与备份](#数据与备份)

![卷卷简历的编辑区和 A4 实时预览，使用虚构示例资料](docs/images/editor.png)

## 开始使用

1. 双击运行 Windows x64 单文件程序。首次启动会解压内置引擎和字体。
2. 选择 **新建简历**，或通过 **导入工程** 打开之前保存的卷卷简历 JSON 文件。
3. 选中文字即可加粗、设置下划线或添加链接。点击右侧预览中的内容，可以定位到对应的编辑区域。预览默认以 100% 居中显示，窗口较窄时自动缩小。手动缩放后，点击百分比可恢复默认显示。
4. 在 **排版样式** 中统一调整标题、正文、英文与联系方式的字体和字号。公司卡片、学校和标签可单独配色，也可以上传公司 Logo。
5. 用 **保存工程** 导出可继续编辑的 JSON，用 **导出 PDF** 生成投递文件。

适用于 64 位 Windows 10 / 11，需要 .NET Framework 4.8 和 [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)。Rust 引擎直接调用 Typst，编辑、预览和导出均在本机完成。

## 字体选择

打开 **排版样式 → 字体**，可以分别设置中文标题与加粗、中文正文、英文与数字、联系方式。

- 中文默认使用随程序提供的思源宋体（常规和粗体）。英文、数字和联系方式默认使用 Windows 上的 Times New Roman。
- 思源黑体、Inter、TeX Gyre Termes 可按需下载。点击字体旁的 **下载**，校验通过后自动应用。下载失败时可重试，期间仍可编辑。旧版已有的同版本字体会标记为 **本地**，可直接使用。
- 其他系统字体通过 **系统安装** 打开 Windows 字体设置，安装后点击 **刷新本机字体**。若缺少字体，预览会提示临时替换。导出 PDF 前需安装缺少的字体或改选可用字体。
- 只有主动下载字体时才会请求固定版本的字体和许可文件，下载请求不含简历数据。下载结果缓存在 `%LOCALAPPDATA%\MingResume\User\Fonts`，无需全局安装。

| 多份简历与回收站 | 深色界面与排版设置 |
| --- | --- |
| [![简历库](docs/images/library.png)](docs/images/library.png) | [![深色排版面板](docs/images/dark.png)](docs/images/dark.png) |

截图使用虚构资料。首次使用时可以从空白简历开始。

## 数据与备份

- 程序自动保存到 `%LOCALAPPDATA%\MingResume\User\LibraryV2`。为兼容旧版，数据目录沿用原名。
- 每份简历最多保留 20 个历史快照，移入回收站的简历会在 30 天后清理。
- 换电脑前请分别保存各份 JSON 工程。工程可能包含联系方式、照片和 Logo，请妥善保管。仅复制 EXE 无法迁移简历库。
- 首次使用新版字体方案时，简历库中字体设置不同的旧稿会各生成一份带有「· 新字体」后缀的副本。当前简历会切换到对应副本。原稿和原有历史记录保留，回收站中的简历会跳过。以后启动不会重复创建。

## 从源码构建

在 Windows x64 上准备稳定版 Rust 和 Cargo、对应的原生编译工具（MSVC 工具链可安装 Visual Studio C++ 生成工具及 Windows SDK）、.NET Framework 4.x 的 64 位 C# 编译器和 Python 3.10 以上版本。Python 只用于打包和测试。在仓库根目录运行以下命令。

```powershell
python build.py
```

首次构建会按 [Cargo.lock](engine/Cargo.lock) 编译 Rust 引擎和 Typst 0.15.1，并获取 WebView2 SDK 1.0.2903.40 和字体资源。打包脚本只依赖 Python 标准库。Cargo 和 `.cache` 缓存齐全后可以使用 `python build.py --offline`。

构建过程会用临时简历库测试工程迁移、历史恢复、缺少字体、富文本、增量预览、缩略图和 PDF 导出。通过后生成 `dist\卷卷简历.exe`。可用下方命令查看此文件的 SHA-256。

```powershell
Get-FileHash .\dist\卷卷简历.exe -Algorithm SHA256
```

## 项目结构

| 路径 | 用途 |
| --- | --- |
| [desktop/](desktop/) | WinForms 桌面窗口、WebView2 通信和单文件启动器 |
| [app/ui/](app/ui/) | 简历库、富文本编辑器、排版设置和实时预览 |
| [engine/src/model.rs](engine/src/model.rs) · [library.rs](engine/src/library.rs) | 工程校验、自动保存、迁移、历史版本和回收站 |
| [engine/src/render.rs](engine/src/render.rs) · [preview.rs](engine/src/preview.rs) | Typst 渲染、字体加载、预览缓存、版面检查和 PDF 导出 |
| [desktop/FontDownloads.cs](desktop/FontDownloads.cs) | 可选字体的下载、校验和缓存 |
| [app/typst/template.typ](app/typst/template.typ) | 简历版式与各栏目排版规则 |
| [build.py](build.py) · [tests/smoke.py](tests/smoke.py) | 构建与独立临时环境测试 |

## 来源与致谢

简历排版参考 [aubergine-resume-typst](https://github.com/auberginewly/aubergine-resume-typst/tree/d66565403a8abb95d465d0d793987eebf4c77d87)，保留其 [MIT 许可](app/LICENSE)。联系方式图标来自 [Feather](https://github.com/feathericons/feather)，详见[图标许可](app/resume/assets/icons/LICENSE.txt)。

内置字体和按需下载的字体来自同一固定版本，字体及其许可文件逐项核对 [SHA-256 清单](fonts.sha256)。运行包包含 [Typst](https://github.com/typst/typst) 的 [Apache 2.0 许可](engine/LICENSE-typst) 和 WebView2 SDK 许可文件。
