/* Static verifier for Part 2 《济世大厦》 (aligned with Part 1 & Part 3 static_check.js).
 * Checks:
 *  - Inline script syntax in both index.html and src/jise_net_act1_unpacked.html
 *  - Asset reference integrity in src; zero unresolved ../assets refs in index.html
 *  - All evidence JPEGs <= 880px wide
 *  - Zero Hangul syllables/jamo; zero external HTTP(S) requests (except w3.org SVG namespace)
 *  - Core canon anchors present & superseded/contradictory phrases absent
 *  - index.html byte-for-byte in sync with src + base64-inlined assets (build_bundle.py)
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const RENAME_MAP = {
  'watermarked_img_10537639551648322741_web.jpg': 'ev_raid_modem_web.jpg',
  'watermarked_img_12234345562838626740_web.jpg': 'ev_1987_equity_fax_web.jpg',
  'watermarked_img_12818853400079770228_web.jpg': 'ev_1986_construction_web.jpg',
  'watermarked_img_13293966447300908340_web.jpg': 'ev_gu_taicheng_web.jpg',
  'watermarked_img_1340821040907607489_web.jpg': 'ev_b2_cold_door_web.jpg',
  'watermarked_img_15676778318842452909_web.jpg': 'ev_tea_tin_web.jpg',
  'watermarked_img_16416638390003995335_web.jpg': 'ev_1987_carbon_letter_web.jpg',
  'watermarked_img_17637314306965330169_web.jpg': 'ev_zhao_fengji_web.jpg',
  'watermarked_img_296544918945022003_web.jpg': 'ev_dawn_harbor_web.jpg',
  'watermarked_img_3818448555887998347_web.jpg': 'ev_che_sung_hoon_id_web.jpg',
  'watermarked_img_3908956233591549459_web.jpg': 'ev_1982_land_deed_web.jpg',
  'watermarked_img_4889215462564663571_web.jpg': 'ev_1986_zhao_visit_web.jpg',
  'watermarked_img_5198187758231650957_web.jpg': 'ev_1990_registry_web.jpg',
  'watermarked_img_5496291996407444692_web.jpg': 'ev_b1_desk_web.jpg',
  'watermarked_img_6019783852946829140_web.jpg': 'ev_jung_soo_yeon_id_web.jpg',
  'watermarked_img_6213155138897644421_web.jpg': 'ev_1985_slips_web.jpg',
  'watermarked_img_8943378971624841116_web.jpg': 'ev_park_sungil_id_web.jpg',
  'watermarked_img_9326855078531901192_web.jpg': 'ev_380v_box_web.jpg',
  'watermarked_img_9820792631130980310_web.jpg': 'ev_jise_ext_web.jpg'
};

const MIME = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.woff2': 'font/woff2'
};

function inlineFromSource(srcHtml) {
  let html = srcHtml;
  for (const [oldName, newName] of Object.entries(RENAME_MAP)) {
    html = html.split(oldName).join(newName);
  }
  return html.replace(/\.\.\/assets\/(?:images|media|fonts)\/[A-Za-z0-9_.-]+/g, (rel) => {
    const fp = path.resolve(root, 'src', rel);
    if (!fs.existsSync(fp)) throw new Error(`Missing asset during inline: ${rel}`);
    const mime = MIME[path.extname(fp).toLowerCase()] || 'application/octet-stream';
    return `data:${mime};base64,${fs.readFileSync(fp).toString('base64')}`;
  });
}

function jpegSize(fp) {
  const buf = fs.readFileSync(fp);
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let off = 2;
  while (off + 9 < buf.length) {
    if (buf[off] !== 0xff) { off += 1; continue; }
    const marker = buf[off + 1];
    const len = buf.readUInt16BE(off + 2);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: buf.readUInt16BE(off + 5), width: buf.readUInt16BE(off + 7) };
    }
    off += 2 + len;
  }
  return null;
}

const html = read('index.html');
const srcHtml = read('src/jise_net_act1_unpacked.html');
const errors = [];

// 1. Inline script syntax check (both single-file bundle and unpacked source)
const inlineScripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
const srcInlineScripts = [...srcHtml.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
if (!inlineScripts.length || !srcInlineScripts.length) errors.push('No inline scripts found');
inlineScripts.forEach((code, i) => new vm.Script(code, { filename: `index-inline-${i}.js` }));
srcInlineScripts.forEach((code, i) => new vm.Script(code, { filename: `src-inline-${i}.js` }));

// 2. Resource references
const srcAssetRefs = [...new Set([...srcHtml.matchAll(/\.\.\/assets\/(?:images|media|fonts)\/[A-Za-z0-9_.-]+/g)].map((m) => m[0]))];
const missingAssets = srcAssetRefs.filter((rel) => !fs.existsSync(path.resolve(root, 'src', rel)));
const leftoverInBundle = html.match(/\.\.\/assets\/(?:images|media|fonts)\/[A-Za-z0-9_.-]+/g) || [];
const watermarked = [html, srcHtml].join('\n').match(/watermarked_img_[0-9]+_web\.jpg/g) || [];
if (missingAssets.length) errors.push(`Missing src assets: ${missingAssets.join(', ')}`);
if (leftoverInBundle.length) errors.push(`Unresolved asset paths in index.html: ${leftoverInBundle.length}`);
if (watermarked.length) errors.push(`Legacy watermarked filenames still referenced: ${watermarked.length}`);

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
const combined = html + '\n' + srcHtml;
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
  '1997-11-22 02:45 KST',
  '各部作品存档独立，此处仅支持本部《济世大厦》存档码',
  '1982 年龙山沿海 00 号土地划拨令',
  '点灯人',
  'CE-8305',
  '2002 年 8 月 27 日 24:00',
  '据报社 1994 年旧档整理',
  '21:42 已遇害的人不可能在 21:56',
  '水平推拉幕墙窗',
  '港口工程局公开招投标中标及结汇底档',
  '中心机房会话与总务备用卡柜夜间流水',
  '12F 财务科私人工作簿残页',
  '结局 A《未归档》'
];
const forbiddenCanon = [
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
  '请回 F5'
];
const missingCanon = requiredCanon.filter((s) => !combined.includes(s));
const foundForbidden = forbiddenCanon.filter((s) => combined.includes(s));
if (missingCanon.length) errors.push(`Missing canon anchors: ${missingCanon.join(', ')}`);
if (foundForbidden.length) errors.push(`Found superseded phrases: ${foundForbidden.join(', ')}`);

// 6. index.html sync with src + assets
const expectedBundle = inlineFromSource(srcHtml).replace(/\r\n/g, '\n');
const inSync = expectedBundle === html.replace(/\r\n/g, '\n');
if (!inSync) errors.push('index.html is out of sync with src + assets; run: python tools/build_bundle.py');

// 7. Font subset coverage guard (only active once assets/fonts/serif.woff2 is installed)
const fontErrors = [];
if (fs.existsSync(path.join(root, 'assets/fonts/serif.woff2'))) {
  const csPath = path.join(root, 'assets/fonts/charset.txt');
  if (!fs.existsSync(csPath)) {
    fontErrors.push('Missing assets/fonts/charset.txt; run: python tools/build_fonts.py --install');
  } else {
    const covered = new Set(fs.readFileSync(csPath, 'utf8'));
    const missingGlyphs = [...new Set([...srcHtml].filter((ch) => {
      const o = ch.codePointAt(0);
      return ((o >= 0x3400 && o <= 0x9FFF) || (o >= 0x3000 && o <= 0x303F) || (o >= 0xFF00 && o <= 0xFFEF)) && !covered.has(ch);
    }))];
    if (missingGlyphs.length) fontErrors.push(`Font subset missing ${missingGlyphs.length} chars (${missingGlyphs.slice(0, 8).join('')}); run: python tools/build_fonts.py --install`);
  }
}
errors.push(...fontErrors);

// 8. Dangling static getElementById guard (aligned with Part 1 static_check.js)
const definedStaticIds = new Set();
for (const m of combined.matchAll(/\bid\s*=\s*["']([A-Za-z0-9_-]+)["']/g)) definedStaticIds.add(m[1]);
const danglingIds = [...new Set([...srcHtml.matchAll(/\bgetElementById\(\s*["']([A-Za-z0-9_-]+)["']\s*\)/g)].map((m) => m[1]))]
  .filter((id) => !definedStaticIds.has(id));
if (danglingIds.length) errors.push(`Dangling getElementById targets: ${danglingIds.join(', ')}`);
if (!srcHtml.includes('inputmode="numeric"') || !srcHtml.includes('autocapitalize="characters"')) {
  errors.push('Missing mobile inputmode/autocapitalize hints on code/PLC inputs');
}

const report = {
  htmlLines: html.split(/\r?\n/).length,
  srcLines: srcHtml.split(/\r?\n/).length,
  indexBytes: Buffer.byteLength(html, 'utf8'),
  inlineScripts: inlineScripts.length,
  srcInlineScripts: srcInlineScripts.length,
  srcAssetRefs: srcAssetRefs.length,
  imageCount: jpgFiles.length,
  maxImageWidth: Math.max(...jpgFiles.map((f) => jpegSize(path.join(imgDir, f)).width)),
  missingAssets,
  leftoverInBundle: leftoverInBundle.length,
  missingCanon,
  foundForbidden,
  hangulFound: hangul.length,
  externalUrls: extUrls,
  networkApis: netApis,
  inSync,
  fontErrors,
  danglingIds,
  errors
};
console.log(JSON.stringify(report, null, 2));
if (errors.length) process.exit(1);
