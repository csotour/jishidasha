/* Static verifier for Part 2 《济世大厦》 multi-file app (aligned with Part 1 & Part 3).
 * Layout: index.html + css/style.css + js/01-*.js … 10-boot.js + assets/{images,audio,video}/.
 * No single-file Base64 bundling; ordered classic scripts share top-level lexical scope.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

function jpegSize(file) {
  const buf = fs.readFileSync(file);
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xff) { i++; continue; }
    const marker = buf[i + 1];
    const len = buf.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    }
    i += 2 + len;
  }
  return null;
}

const errors = [];
const html = read('index.html');
const css = read('css/style.css');
const stripQuery = (p) => p.split('?')[0];

// 1. External module refs & syntax (per-module + merged lexical scope)
const cssRefs = [...html.matchAll(/<link[^>]+href="(css\/[^"?]+)(?:\?[^"]*)?"/g)].map((m) => m[1]);
const jsRefs = [...html.matchAll(/<script[^>]+src="(js\/[^"?]+)(?:\?[^"]*)?"><\/script>/g)].map((m) => m[1]);
const expectedModules = [
  'js/01-constants-data.js', 'js/pen-notes.js', 'js/02-state-save.js', 'js/03-audio.js', 'js/04-filesystem.js',
  'js/05-act1-renderers.js', 'js/06-act2-ledger.js', 'js/07-act3-b2.js', 'js/08-dispatch-endings.js',
  'js/09-shell-wiring.js', 'js/index-reader.js', 'js/10-boot.js'
];
if (!cssRefs.includes('css/style.css') || JSON.stringify(jsRefs) !== JSON.stringify(expectedModules)) {
  errors.push(`Module layout mismatch: css=${cssRefs} js=${jsRefs}`);
}
const missingModules = jsRefs.filter((p) => !fs.existsSync(path.join(root, p)));
if (missingModules.length) errors.push(`Missing JS modules: ${missingModules.join(', ')}`);
const jsSources = jsRefs.filter((p) => fs.existsSync(path.join(root, p))).map((p) => ({ p, code: read(p) }));
jsSources.forEach(({ p, code }) => {
  try { new vm.Script(code, { filename: p }); } catch (e) { errors.push(`${p} syntax: ${e.message}`); }
});
const js = jsSources.map(({ code }) => code).join('\n');
try { new vm.Script(js, { filename: 'jishi-merged-modules.js' }); } catch (e) { errors.push(`Merged lexical scope: ${e.message}`); }
const combined = html + '\n' + css + '\n' + js;
const staleVersionRefs = [...html.matchAll(/(?:href|src)="(?:css|js)\/[^"?]+\?v=([^"]+)"/g)]
  .map((m) => m[1]).filter((v) => v !== '3.9.8');
if (staleVersionRefs.length) errors.push(`Stale ?v= refs: ${staleVersionRefs.join(', ')}`);
if (/\.dispatch-receipt\s*\{[^}]*border-left\s*:/i.test(css)) {
  errors.push('AI-callout left border detected on .dispatch-receipt');
}

// 2. Asset references (HTML/JS use assets/..., CSS uses ../assets/...)
const appAssetRefs = [...new Set([...combined.matchAll(/(?<!\.\.\/)assets\/(?:images|audio|video|fonts)\/[A-Za-z0-9_.-]+/g)].map((m) => m[0]))];
const cssAssetRefs = [...new Set([...css.matchAll(/\.\.\/assets\/(?:images|audio|video|fonts)\/[A-Za-z0-9_.-]+/g)].map((m) => m[0]))];
const missingAssets = [
  ...appAssetRefs.filter((r) => !fs.existsSync(path.join(root, r))),
  ...cssAssetRefs.filter((r) => !fs.existsSync(path.resolve(root, 'css', r)))
];
const badParentRefs = (html + '\n' + js).match(/\.\.\/assets\//g) || [];
const base64Media = (html + '\n' + js + '\n' + css).match(/data:(?:image|audio|video|font)\/[a-z0-9.+-]+;base64,/gi) || [];
const watermarked = combined.match(/watermarked_img_[0-9]+_web\.jpg/g) || [];
if (missingAssets.length) errors.push(`Missing assets: ${missingAssets.join(', ')}`);
if (badParentRefs.length) errors.push(`../assets/ used in index.html or js/: ${badParentRefs.length}`);
if (base64Media.length) errors.push(`Base64 media/font URIs found (single-file style forbidden): ${base64Media.length}`);
if (watermarked.length) errors.push(`Legacy watermarked filenames referenced: ${watermarked.length}`);

// 3. Image width <= 880px
const imgDir = path.join(root, 'assets', 'images');
const jpgFiles = fs.readdirSync(imgDir).filter((f) => f.endsWith('.jpg')).sort();
const oversized = [];
for (const f of jpgFiles) {
  const dim = jpegSize(path.join(imgDir, f));
  if (!dim || dim.width > 880) oversized.push(`${f}:${dim ? dim.width : 'unreadable'}`);
}
if (oversized.length) errors.push(`Images wider than 880px or unreadable: ${oversized.join(', ')}`);

// 4. Hangul & external network
const hangul = combined.match(/[\uac00-\ud7a3\u1100-\u11ff\u3130-\u318f\ua960-\ua97f\ud7b0-\ud7ff]+/g) || [];
const urls = combined.match(/https?:\/\/[^\s"'<>\\)]+/gi) || [];
const extUrls = [...new Set(urls.filter((u) => !/^https?:\/\/(?:www\.)?w3\.org(?:\/|$)/i.test(u)))];
const netApis = combined.match(/\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\s*\(/g) || [];
if (hangul.length) errors.push(`Hangul detected: ${hangul.length}`);
if (extUrls.length) errors.push(`External URLs detected: ${extUrls.join(', ')}`);
if (netApis.length) errors.push(`Network APIs detected: ${netApis.join(', ')}`);

// 5. Canon anchors & superseded phrases
const requiredCanon = [
  '货梯在中间空停了一层，表停在 21:42',
  '取出老姜留的铅笔条和旧维保卡',
  '机械检修爬梯',
  '1997-11-22 02:36 KST',
  '1997-11-22 02:50 KST',
  '02:38:44 KST',
  '暂扣工卡，待晨会统一处理、不得提前声张',
  '1997-11-22 04:30 KST',
  '1997-11-22 02:26 KST',
  '各部作品存档独立，此处仅支持本部《济世大厦》存档码',
  '1982 年龙山沿海 00 号土地划拨令',
  '点灯人',
  'CE-8305',
  '2002 年 8 月 27 日 24:00',
  '据报社 1994 年旧档整理',
  '12M 碎表停摆时刻（KST）',
  '坠落所致损伤形成于死后',
  '1801 桌机摘机，未转接',
  '内保组长独自出轿厢',
  '两路至少办妥一路',
  '水平推拉幕墙窗',
  '港口工程局公开招投标中标及结汇底档',
  '中心机房会话与总务备用卡柜夜间流水',
  '12F 财务科私人工作簿残页',
  '结局 A《未归档》',
  '封条落地前别断线'
];
const forbiddenCanon = [
  '21:42 已遇害',
  '车成勋遇害时刻',
  '任何一项缺失都会被终审台驳回',
  '执行 06:00 同步发稿与破拆',
  '老姜 21:58',
  '21:58 藏卡',
  '04:12 KST',
  '04:15 KST  |  最新回传',
  '05:32 KST',
  '两笔定额匿名现金汇款',
  '据《五海旧案》结局 C《灯塔之下》存档挂载',
  '你去查 1986 年那批竣工验收时留下的静态维保卡',
  '外推开角 38 度',
  '平推窗',
  '真结局',
  '司法保护伞',
  '顶层庇护者',
  '上去跟下来差了一个人',
  '说我那块表慢着',
  '两笔正规公对公业务核验单',
  '郑秀妍（崔恩贞）潜伏手记摘录',
  '老姜 22:25 已被囚于 B2',
  '政治庇护干股',
  '专项封口款',
  '离岸质押暗股追加保证金',
  '设备本地表显 02:30:00',
  '不含关键剧透',
  '放心保存分享',
  '1987.08.28  龙山五海阁楼三十二人遇难；东海地检署次长',
  '阁楼的钥匙',
  '我已经不在东海港',
  '老姜 22:14 所留',
  '1982 年残页备份',
  '十分钟后等机房二号柜',
  '91 年你来找我、94 年见报前你又来过那会儿，电视里天天放赵奉吉',
  '请回 [F5',
  '请回 F5',
  '请先回 F5',
  '并回 [F5',
  'placeholder="HH:MM (如 21:42)"',
  'placeholder="HH:MM (如 21:56)"',
  'placeholder="HH:MM (如 02:41',
  'placeholder="如 B2-204',
  '02:30(慢表)',
  'class="win-btn"',
  '\\01_OFFICIAL\\KT_FAX_17F.fax',
  '跨周目',
  '不与其他作品互通',
  '本部独立',
  '拿朴班长的两次巡岗',
  '从下方选取一条停靠记录'
];
const missingCanon = requiredCanon.filter((s) => !combined.includes(s));
const foundForbidden = forbiddenCanon.filter((s) => combined.includes(s));
if (missingCanon.length) errors.push(`Missing canon anchors: ${missingCanon.join(', ')}`);
if (foundForbidden.length) errors.push(`Found superseded phrases: ${foundForbidden.join(', ')}`);

// 6. Font subset coverage guard (only active once assets/fonts/serif.woff2 is installed)
const fontErrors = [];
if (fs.existsSync(path.join(root, 'assets/fonts/serif.woff2'))) {
  const csPath = path.join(root, 'assets/fonts/charset.txt');
  if (!fs.existsSync(csPath)) {
    fontErrors.push('Missing assets/fonts/charset.txt; run: python tools/build_fonts.py --install');
  } else {
    const covered = new Set(fs.readFileSync(csPath, 'utf8'));
      const missingGlyphs = [...new Set([...combined].filter((ch) => {
      const o = ch.codePointAt(0);
      return ((o >= 0x3400 && o <= 0x9FFF) || (o >= 0x3000 && o <= 0x303F) || (o >= 0xFF00 && o <= 0xFFEF)) && !covered.has(ch);
    }))];
    if (missingGlyphs.length) fontErrors.push(`Font subset missing ${missingGlyphs.length} chars (${missingGlyphs.slice(0, 8).join('')}); run: python tools/build_fonts.py --install`);
  }
}
errors.push(...fontErrors);

// 7. Dangling static getElementById guard
const definedStaticIds = new Set();
for (const m of combined.matchAll(/\bid\s*=\s*["']([A-Za-z0-9_-]+)["']/g)) definedStaticIds.add(m[1]);
const danglingIds = [...new Set([...js.matchAll(/\bgetElementById\(\s*["']([A-Za-z0-9_-]+)["']\s*\)/g)].map((m) => m[1]))]
  .filter((id) => !definedStaticIds.has(id));
if (danglingIds.length) errors.push(`Dangling getElementById targets: ${danglingIds.join(', ')}`);
if (!js.includes('inputmode="numeric"') || !js.includes('autocapitalize="characters"')) {
  errors.push('Missing mobile inputmode/autocapitalize hints on code/PLC inputs');
}
// 8. Unused orphan assets check
const allAssetFiles = [];
const walkAssets = (dir) => {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walkAssets(full);
    else allAssetFiles.push(path.relative(root, full).split(path.sep).join('/'));
  }
};
walkAssets(path.join(root, 'assets'));
const unusedAssets = allAssetFiles.filter((rel) => !combined.includes(rel));
if (unusedAssets.length) errors.push(`Unused orphan assets: ${unusedAssets.join(', ')}`);

const report = {
  htmlLines: html.split(/\r?\n/).length,
  cssLines: css.split(/\r?\n/).length,
  jsModules: jsRefs.length,
  jsLines: js.split(/\r?\n/).length,
  cssRefs,
  jsRefs,
  staleVersionRefs,
  assetRefs: appAssetRefs.length + cssAssetRefs.length,
  imageCount: jpgFiles.length,
  maxImageWidth: Math.max(...jpgFiles.map((f) => jpegSize(path.join(imgDir, f)).width)),
  missingAssets,
  badParentRefs: badParentRefs.length,
  base64Media: base64Media.length,
  missingCanon,
  foundForbidden,
  hangulFound: hangul.length,
  externalUrls: extUrls,
  networkApis: netApis,
  fontErrors,
  danglingIds,
  errors
};
console.log(JSON.stringify(report, null, 2));
if (errors.length) process.exit(1);
