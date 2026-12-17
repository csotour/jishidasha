# 《东海档案》Ⅱ《济世大厦》（JISE-NET v3.3 · 全量复核修复版）

## 目录结构

- `index.html`：单文件完全离线可玩版（约 3.81 MiB，内联 24 张图片 + 6 条实录音频 + 3 段实拍过场视频，全中文化显示，双击直接游玩）。
- `src/jise_net_act1_unpacked.html`：拆分源码版，按相对路径引用 `../assets/images/` 与 `../assets/media/`。
- `assets/images/`：24 张档案摄影与排版合成证物图（统一语义化 `ev_*_web.jpg` 命名，宽度 ≤ 880px）。
- `assets/media/`：6 条实录 MP3 音效/环境底噪 + 3 段实拍 MP4 过场视频。
- `tools/build_bundle.py`：证物图生成、资源规范化与单文件 Base64 内联重建脚本。
- `tools/static_check.js`：静态校验脚本（内联脚本语法、资源完整性、图片宽度 ≤ 880px、0 韩文、0 外网请求、核心正史锚点、`index.html` 与 `src` 内联结果同步校验）。
- `qa/run_e2e_cdp.py` + `qa/e2e_report.json`：跨平台无头浏览器 E2E 自动化测试与最新实测报告。
- `docs/第二部剧本_v1.md`：第二部剧本与分幕设计。
- `docs/wuhai_jiuan_part2_to_part3_handover.md`：第二部定稿事实、人物状态与独立作品存档边界。
- 第三部专属文档（设计书、UI 规范、数值定稿表、开工提示词）已统一收至 `https://github.com/csotour/guihailingdian/blob/main/docs/`；系列总纲见 `三部曲总纲.md`。

## 本次全量修复要点

1. **第一幕物理链闭合**：明确 `21:42 KST` 车成勋已在 12M 遇害，`21:56 KST` 系凶手盗刷死者卡布置 17F；`22:02 KST` 由 18F 配电继电器远程断电复位磁锁闭合（无细线/插片，凶手已提前离场）；`22:11–22:16` 吊篮动作与 `22:15` 坠亡对齐。
2. **跨部正史与物证图修正**：重制 `1990 更名核准抄件`、`18F 离岸暗股总表`、`崔恩熙蓝复写底联` 与 `17F 遗书证物照`；删除第三部数值表中会击穿 15 年假死的“东门出厂交接簿”，修正“集会前夜”与 `08.29/08.30` 认尸时间；统一朴成日工号/年龄、`06.16` 中止侦查日期、崔恩贞更名法律程序与动线。
3. **去剧透与证据门禁**：剥离 8 处卷宗正文“作者答案批注”至 F1 分级提示；封存第一幕后解锁第二幕主表与全部附件；第一幕必须摘录关键 `LOAD_DROP`/回升电流行；B2 控制台增加“02:41 KST + 徐明泽”假封锁校验；未封存第三幕无法进入第四幕。
4. **交互与工程修复**：
   - F4 线索板补齐 `js09/js10/js11` 钉入、修正标题映射、支持自建卡改标题、触屏拖拽实时连线与 `pointercancel` 清理、导出改为追加。
   - 摩斯 SVG 波形改为单一数据源生成（35 脉冲，与 `8282/204` 严格一致）。
   - 全局静音立即停止在播 MP3 与摩斯振荡器；Esc 关闭过场并清空视频；补齐 F1/F2/F4/F5/F8/F9/F10/F11/F12 快捷键与输入框防误触。
   - 合法满配存档导入上限提升至 128KB，修复剪贴板 Promise 回退与 PLC 正则边界；支持触屏划词摘录/检索；修复 390px 顶栏内部溢出；`KANG_1994_TAPE.txt` 作为本部旧档直接在 `\00_INBOX` 可读（各部作品独立，无跨部存档互传）。

## 重建与测试

```powershell
# 修改 src/ 或 assets/ 后重建单文件 index.html（只读 src，不重绘图片）
python tools/build_bundle.py

# 需要重新生成合成证物图时（含 1982 焦边残页），显式加 --images
python tools/build_bundle.py --images

# 静态校验（语法 / 资源 / 宽度 / 韩文 / 外网 / 正史锚点 / 单文件同步）
node tools/static_check.js

# 运行浏览器回归（自动探测 Edge / Chrome / Chromium，可用 BROWSER_PATH 指定）
python -m pip install -r qa/requirements.txt
python qa/run_e2e_cdp.py

# 仅在明确发布时运行：校验同步并在本目录生成 jishidasha-qiandao-v3.3.0.zip + 官方自检
python tools/build_release.py
```

修改前基线已备份至 `../archive/pre_part2_full_fix/`。
