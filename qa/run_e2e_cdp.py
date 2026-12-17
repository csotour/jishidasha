import asyncio, base64, json, os, shutil, subprocess, sys, tempfile, time, urllib.request
from pathlib import Path

import websockets

ROOT = Path(__file__).resolve().parents[1]
HTML_PATH = Path(os.environ.get("PART2_HTML", ROOT / "index.html")).resolve()
FILE_URL = HTML_PATH.as_uri()
REPORT_PATH = ROOT / "qa" / "e2e_report.json"
PORT = int(os.environ.get("PART2_CDP_PORT", "9223"))


def find_browser():
    candidates = [
        os.environ.get("BROWSER_PATH"),
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
        "/usr/bin/chromium",
        "/usr/bin/chromium-browser",
        "/usr/bin/google-chrome",
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    ]
    for c in candidates:
        if c and Path(c).exists():
            return c
    for name in ("msedge", "chrome", "chromium", "chromium-browser", "google-chrome"):
        found = shutil.which(name)
        if found:
            return found
    raise FileNotFoundError("No Chromium/Edge/Chrome binary found. Set BROWSER_PATH.")


class CDP:
    def __init__(self, ws):
        self.ws = ws
        self.mid = 0
        self.pending = {}
        self.console_errors = []
        self.page_errors = []
        self.ext_requests = []
        self._task = asyncio.create_task(self._reader())

    async def _reader(self):
        try:
            async for raw in self.ws:
                msg = json.loads(raw)
                if "id" in msg and msg["id"] in self.pending:
                    fut = self.pending.pop(msg["id"])
                    if "error" in msg:
                        fut.set_exception(RuntimeError(str(msg["error"])))
                    else:
                        fut.set_result(msg.get("result", {}))
                elif "method" in msg:
                    m = msg["method"]
                    p = msg.get("params", {})
                    if m == "Runtime.exceptionThrown":
                        self.page_errors.append(p.get("exceptionDetails", {}).get("text", str(p)))
                    elif m == "Runtime.consoleAPICalled" and p.get("type") == "error":
                        self.console_errors.append(str(p.get("args", [])))
                    elif m == "Network.requestWillBeSent":
                        u = p.get("request", {}).get("url", "")
                        if u.startswith(("http://", "https://")):
                            self.ext_requests.append(u)
        except Exception:
            pass

    async def send(self, method, params=None):
        self.mid += 1
        fut = asyncio.get_event_loop().create_future()
        self.pending[self.mid] = fut
        await self.ws.send(json.dumps({"id": self.mid, "method": method, "params": params or {}}))
        return await asyncio.wait_for(fut, timeout=15)

    async def js(self, expr):
        r = await self.send("Runtime.evaluate", {"expression": expr, "returnByValue": True, "awaitPromise": True})
        if "exceptionDetails" in r:
            raise RuntimeError("JS Exception: " + json.dumps(r["exceptionDetails"], ensure_ascii=False))
        return r.get("result", {}).get("value")


async def run_all():
    profile_dir = tempfile.mkdtemp(prefix="jise_e2e_profile_")
    proc = subprocess.Popen(
        [
            find_browser(),
            "--headless=new",
            "--no-sandbox",
            "--disable-gpu",
            "--disable-dev-shm-usage",
            f"--user-data-dir={profile_dir}",
            f"--remote-debugging-port={PORT}",
            "--window-size=1440,900",
            "about:blank",
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    results = []

    def check(name, cond, detail=""):
        results.append({"name": name, "pass": bool(cond), "detail": str(detail) if detail else ""})
        status = "PASS" if cond else "FAIL"
        print(f"[{status}] {name}" + (f" — {detail}" if detail else ""))

    try:
        ws_url = None
        for _ in range(40):
            try:
                data = json.loads(urllib.request.urlopen(f"http://127.0.0.1:{PORT}/json").read().decode())
                for t in data:
                    if t.get("type") == "page":
                        ws_url = t["webSocketDebuggerUrl"]
                        break
                if ws_url:
                    break
            except Exception:
                await asyncio.sleep(0.25)
        assert ws_url, "Failed to connect to Chromium CDP"

        async with websockets.connect(ws_url, max_size=20 * 1024 * 1024) as ws:
            cdp = CDP(ws)
            await cdp.send("Page.enable")
            await cdp.send("Runtime.enable")
            await cdp.send("Network.enable")
            await cdp.send("Page.navigate", {"url": FILE_URL})
            await asyncio.sleep(1.0)

            img_info = await cdp.js("""(() => {
              const imgs = [...document.querySelectorAll('img')];
              return { total: imgs.length, loaded: imgs.filter(i => i.complete && i.naturalWidth > 0).length };
            })()""")
            check("01_initial_load_images", img_info["total"] >= 2 and img_info["loaded"] == img_info["total"], str(img_info))

            boot_ok = await cdp.js("""(() => {
              const vis = !document.getElementById('bootOverlay').classList.contains('hidden');
              document.getElementById('btnBootEnter').click();
              return vis && document.getElementById('bootOverlay').classList.contains('hidden');
            })()""")
            check("01b_boot_overlay_1994_and_dialup_enter", boot_ok)

            polish_ui_ok = await cdp.js("""(() => {
              const hasUnread = document.querySelectorAll('.dir-file.unread').length >= 5;
              document.querySelector('.ev-photo').click();
              const zOpen = document.getElementById('imgZoomModal').classList.contains('open') && document.getElementById('zoomImg').src.startsWith('data:image/');
              document.getElementById('btnZoomClose').click();
              document.getElementById('btnHint').click();
              const h1 = document.getElementById('hintStage').textContent.includes('1 / 3');
              document.getElementById('btnHintNext').click();
              document.getElementById('btnHintNext').click();
              const h3 = document.getElementById('hintStage').textContent.includes('3 / 3') && document.getElementById('btnHintNext').disabled;
              document.getElementById('btnHintClose').click();
              document.getElementById('btnFont').click();
              const fOn = document.body.classList.contains('large-font');
              document.getElementById('btnFont').click();
              document.getElementById('btnHum').click();
              const hOn = document.getElementById('btnHum').textContent === '[低鸣:开]';
              return hasUnread && zOpen && h1 && h3 && fOn && hOn;
            })()""")
            check("01c_unread_lightbox_hints_font_hum", polish_ui_ok)

            # 02. Act 1: clock sync via F2 shortcut after setting +11m
            await cdp.js("document.querySelector('[data-doc=\"js07\"]').click()")
            await asyncio.sleep(0.15)
            await cdp.js("""(() => {
              document.querySelector('[data-clk="5"]').click();
              document.querySelector('[data-clk="5"]').click();
              document.querySelector('[data-clk="1"]').click();
            })()""")
            await cdp.send("Input.dispatchKeyEvent", {"type": "keyDown", "key": "F2", "code": "F2", "windowsVirtualKeyCode": 113})
            await cdp.send("Input.dispatchKeyEvent", {"type": "keyUp", "key": "F2", "code": "F2", "windowsVirtualKeyCode": 113})
            await asyncio.sleep(0.15)
            synced = await cdp.js("document.getElementById('tbClock').textContent")
            check("02_act1_clock_sync_11m", synced == "东翼:+11m", f"tbClock={synced}")

            # 03. Act 1: PLC regex boundary rejects 412M / 2041, accepts JS-0412 12M
            plc_bound = await cdp.js("""(() => {
              document.querySelector('[data-doc="js10"]').click();
              const form = document.querySelector('[data-role="plc-form"]');
              const tryCmd = (v) => {
                const inp = document.querySelector('[data-plc-cmd]');
                inp.value = v; inp.dispatchEvent(new Event('input', { bubbles: true }));
                form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
                return document.querySelector('[data-doc="js11"]') !== null;
              };
              const bad1 = tryCmd('JS-0412 412M');
              const bad2 = tryCmd('JS-0412 2041');
              const good = tryCmd('JS-0412 12M');
              return !bad1 && !bad2 && good;
            })()""")
            check("03_act1_js0412_mount_12m_and_plc_boundary", plc_bound)

            cctv_ok = await cdp.js("""(() => {
              document.querySelector('[data-doc="cctv17"]').click();
              const c = document.querySelector('[data-role="cctv-canvas"]');
              document.querySelector('[data-cframe="2"]').click();
              document.querySelector('[data-role="toggle-gain"]').click();
              return !!c && c.width === 600 && document.querySelector('[data-role="toggle-gain"]').textContent.includes('开');
            })()""")
            check("04_act1_cctv17_frames_and_gain", cctv_ok)

            # 05. Act 1: non-key power row does NOT unlock seal; key LOAD_DROP row does
            act1_gate = await cdp.js("""(() => {
              document.querySelector('[data-doc="js11"]').click();
              document.querySelector('[data-role="clip-pwr"]').click(); // default pwr_1 WINCH_DOWN
              document.querySelector('[data-doc="dossier"]').click();
              const blocked = document.getElementById('btnSeal1').disabled;
              document.querySelector('[data-doc="js11"]').click();
              document.querySelector('div.ascii-row[data-pidx="4"]').click(); // 22:15:00 LOAD_DROP
              document.querySelector('[data-role="clip-pwr"]').click();
              document.querySelector('[data-doc="dossier"]').click();
              const enabled = !document.getElementById('btnSeal1').disabled;
              const box = document.getElementById('conclusionBox');
              box.value = '东翼慢表11分钟，车成勋21:42在12M遇害后被吊篮外送至17F伪造自杀。';
              box.dispatchEvent(new Event('input', { bubbles: true }));
              document.getElementById('btnSeal1').click();
              return blocked && enabled;
            })()""")
            await asyncio.sleep(0.15)
            check("05_act1_requires_key_power_clip_to_seal", act1_gate)
            act2_open = await cdp.js("!!document.querySelector('[data-doc=\"ledger\"]') && document.getElementById('tbTemp').textContent.includes('-8℃')")
            check("05b_act1_seal_unlock_act2_and_b2_temp_8", act2_open)

            # 06. Act 2: all attachments available upfront (no forced error), no ledger spoiler tags, then tag & verify
            ledger_ok = await cdp.js("""(() => {
              document.querySelector('[data-doc="ledger"]').click();
              const allAttOpen = ['att01','att02','att03','att04','att05','att06','att_oh_int','att07','att08'].every(id => !!document.querySelector(`[data-doc="${id}"]`));
              const txt = document.getElementById('paneABody').textContent;
              const noLedgerSpoiler = !txt.includes('(并账)') && !txt.includes('(空壳)');
              const plan = { 0:'BUILD', 1:'LEGIT', 2:'BUILD', 4:'BUILD', 5:'LEGIT', 6:'BRIBE', 7:'BRIBE', 8:'BRIBE' };
              Object.entries(plan).forEach(([idx, tag]) => {
                document.querySelector(`[data-lidx="${idx}"]`).click();
                document.querySelector(`[data-set-tag="${tag}"]`).click();
              });
              document.querySelector('[data-role="verify-ledger"]').click();
              return allAttOpen && noLedgerSpoiler && !!document.querySelector('[data-doc="eq18f"]');
            })()""")
            check("06_act2_all_attachments_hardcore_ledger_12b_verify", ledger_ok)

            await cdp.js("document.querySelector('[data-doc=\"dossier\"]').click()")
            await asyncio.sleep(0.1)
            await cdp.js("""(() => {
              const box = document.getElementById('conclusionAct2Box');
              box.value = '五海12亿经7749分流：7.5亿建济世大厦，4.5亿流向赵奉吉与具泰成暗股庇护。';
              box.dispatchEvent(new Event('input', { bubbles: true }));
              document.getElementById('btnSeal2').click();
            })()""")
            await asyncio.sleep(0.15)
            act3_open = await cdp.js("!!document.querySelector('[data-doc=\"b2tty\"]') && !document.querySelector('[data-doc=\"dispatch\"]') && document.getElementById('tbTemp').textContent.includes('-11℃')")
            check("07_act2_seal_unlocks_act3_but_keeps_act4_gated", act3_open)
            hijack_ok = await cdp.js("""(() => {
              const opened = document.getElementById('hijackModal').classList.contains('open');
              document.getElementById('btnHijackClose').click();
              return opened && !document.getElementById('hijackModal').classList.contains('open');
            })()""")
            check("07b_act2_seal_0241_hijack_modal", hijack_ok)

            # 07c. Dispatch cannot be bypassed before Act 3 seal
            gate_ok = await cdp.js("""(() => {
              const raw = btoa(unescape(encodeURIComponent(JSON.stringify({ unlocked: { eastSynced: true, mounted12M: true, act1Sealed: true, act2Verified: true, act2Sealed: true }, paneA: 'dispatch' }))));
              document.getElementById('btnSave').click();
              document.getElementById('importBox').value = raw;
              document.getElementById('btnImportSave').click();
              return !document.querySelector('[data-doc="dispatch"]') && !document.getElementById('paneABody').textContent.includes('执行 06:00');
            })()""")
            check("07c_act4_cannot_be_opened_before_act3_seal", gate_ok)

            # 08-10. Act 3: wrong lockdown time rejected, Morse SVG 35 pulses, mute during playback, B2 solve & F11 seal
            morse_ok = await cdp.js("""(() => {
              document.querySelector('[data-doc="g06"]').click();
              const pts = document.querySelector('[data-morse-wave]').getAttribute('points').trim().split(/\\s+/);
              return pts.length === 35 * 4 + 2;
            })()""")
            check("08_morse_svg_waveform_has_35_pulses", morse_ok)

            b2_reject = await cdp.js("""(() => {
              document.querySelector('[data-doc="b2tty"]').click();
              const set = (k, v) => { const el = document.querySelector(`[data-b2="${k}"]`); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
              set('lockTime', '02:30'); set('lockBy', '崔恩贞');
              set('name', '崔恩贞'); set('door', 'B2-204'); set('code', '204248');
              const sub = () => document.querySelector('[data-role="b2-form"]').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
              sub();
              const agg1 = document.getElementById('paneABody').textContent.includes('共有 2 项不符') && !document.getElementById('paneABody').textContent.includes('假封锁尚未拆穿');
              sub();
              sub();
              const detail3 = document.getElementById('paneABody').textContent.includes('假封锁尚未拆穿');
              return agg1 && detail3;
            })()""")
            check("09_act3_b2_anti_bruteforce_aggregate_then_guided", b2_reject)

            await cdp.js("document.getElementById('btnSound').click()")  # mute
            await cdp.js('document.querySelector(\'[data-doc="g06"]\').click()')
            mute_ok = await cdp.js("""(() => {
              document.querySelector('[data-role="play-morse"]').click();
              return document.getElementById('btnSound').textContent === '[音:关]' && document.getElementById('statusMsg').textContent.includes('静音');
            })()""")
            check("10_global_mute_strict_compliance", mute_ok)

            b2_ok = await cdp.js("""(() => {
              document.querySelector('[data-doc="b2tty"]').click();
              const set = (k, v) => { const el = document.querySelector(`[data-b2="${k}"]`); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
              set('lockTime', '02:41'); set('lockBy', '徐明泽');
              set('name', '崔恩贞'); set('door', 'B2-204'); set('code', '204248');
              document.querySelector('[data-role="b2-form"]').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
              document.getElementById('btnCutClose').click();
              const hasSealBtn = !!document.querySelector('[data-role="go-seal3"]');
              document.querySelector('[data-role="go-seal3"]').click();
              const box = document.getElementById('conclusionAct3Box');
              box.value = '02:41徐明泽伪造封锁令，KEEPER_0即崔恩贞，老姜被困B2-204。';
              box.dispatchEvent(new Event('input', { bubbles: true }));
              document.getElementById('btnSeal3').click();
              return hasSealBtn && document.getElementById('paneAPath').textContent.includes('DISPATCH_0600');
            })()""")
            check("11_act3_b2_solved_and_f11_seal_unlocks_act4", b2_ok)

            rej1 = await cdp.js("""(() => {
              document.querySelector('[data-role="exec-dispatch"]').click();
              return document.getElementById('paneABody').textContent.includes('终审驳回') && !document.querySelector('[data-doc="endingView"]');
            })()""")
            check("12_act4_unselected_hard_reject", rej1)
            rej2 = await cdp.js("""(() => {
              document.querySelector('[data-scope="full"]').click();
              document.querySelector('[data-role="exec-dispatch"]').click();
              return document.getElementById('paneABody').textContent.includes('外电抄送') && !document.querySelector('[data-doc="endingView"]');
            })()""")
            check("13_act4_full_without_wire_hard_reject", rej2)
            end_b = await cdp.js("""(() => {
              document.querySelector('[data-toggle="wire"]').click();
              document.querySelector('[data-role="exec-dispatch"]').click();
              document.getElementById('btnCutClose').click();
              return document.getElementById('paneABody').textContent.includes('《烧毁的 12M》');
            })()""")
            check("14_act4_ending_B_burn_12m", end_b)
            end_a = await cdp.js("""(() => {
              document.querySelector('[data-role="back-dispatch"]').click();
              document.querySelector('[data-scope="seo_only"]').click();
              document.querySelector('[data-toggle="fire"]').click();
              document.querySelector('[data-role="exec-dispatch"]').click();
              document.getElementById('btnCutClose').click();
              return document.getElementById('paneABody').textContent.includes('《替罪羊的坠落》');
            })()""")
            check("15_act4_ending_A_scapegoat", end_a)
            end_c_png = await cdp.js("""(() => {
              document.querySelector('[data-role="back-dispatch"]').click();
              document.querySelector('[data-scope="full"]').click();
              document.querySelector('[data-role="exec-dispatch"]').click();
              document.getElementById('btnCutClose').click();
              const isC = document.getElementById('paneABody').textContent.includes('《海面天亮》')
                && document.getElementById('paneABody').textContent.includes('2002 年 8 月 27 日 24:00')
                && document.getElementById('paneABody').textContent.includes('本次核查附记')
                && document.getElementById('paneABody').textContent.includes('7749 账目一次核平')
                && document.getElementById('paneABody').textContent.includes('1982–1997 涉案时间线核对表');
              document.querySelector('[data-role="export-png"]').click();
              const img = document.querySelector('[data-role="png-preview"] img');
              return isC && !!img && img.src.startsWith('data:image/png;base64,') && img.src.length > 5000;
            })()""")
            check("16_act4_true_ending_C_and_png_card", end_c_png)
            check("16b_all_3_ending_badges_collected", await cdp.js("document.querySelectorAll('.end-badge.got').length === 3"))

            # 17. Standalone work: kang94 1994 tape note is directly available in \\00_INBOX without any Part 1 save
            p1_ok = await cdp.js("""(() => {
              localStorage.removeItem('ohae_case_act1_2_v3_save');
              const item = document.querySelector('[data-doc="kang94"]');
              if (!item) return false;
              item.click();
              return document.getElementById('paneABody').textContent.includes('1994 年 6 月 12 日采访磁带');
            })()""")
            check("17_kang94_available_standalone_without_part1_save", p1_ok)

            # 18. Full legal save >32KB roundtrip (standalone Part 2, no cross-part fields)
            big_save_ok = await cdp.js("""(() => {
              const raw = btoa(unescape(encodeURIComponent(JSON.stringify({
                unlocked: { eastSynced: true },
                boardCards: Array.from({ length: 30 }, (_, i) => ({ id: 'bc_' + i, docId: '', title: '满配笔记 ' + i, note: '正史核查记录'.repeat(72), status: 'verified' }))
              }))));
              if (raw.length <= 32768) return false;
              document.getElementById('btnSave').click();
              document.getElementById('importBox').value = raw;
              document.getElementById('btnImportSave').click();
              document.getElementById('btnSave').click();
              const exported = document.getElementById('exportBox').value;
              document.getElementById('btnCloseSave').click();
              const parsed = JSON.parse(decodeURIComponent(escape(atob(exported))));
              return exported.length > 32768 && parsed.boardCards.length === 30 && !('part1Import' in parsed);
            })()""")
            check("18_legal_full_save_over_32kb_roundtrips_standalone", big_save_ok)

            mal_len_ok = await cdp.js("""(() => {
              document.getElementById('btnSave').click();
              document.getElementById('importBox').value = 'A'.repeat(140000);
              document.getElementById('btnImportSave').click();
              const err = document.getElementById('saveErr').textContent;
              document.getElementById('btnCloseSave').click();
              return err.includes('过长');
            })()""")
            check("19_malicious_over_128kb_save_rejected", mal_len_ok)

            xss_payload = base64.b64encode(json.dumps({
                "unlocked": {"eastSynced": True},
                "clips": [{"id": "x", "src": "<img src=x onerror=window.__XSS=1>", "text": "<script>window.__XSS=2</script>"}],
                "conclusionText": "<img src=x onerror=window.__XSS=3>"
            }).encode()).decode()
            xss_ok = await cdp.js(f"""(() => {{
              window.__XSS = 0;
              document.getElementById('btnSave').click();
              document.getElementById('importBox').value = {json.dumps(xss_payload)};
              document.getElementById('btnImportSave').click();
              document.querySelector('[data-doc="dossier"]').click();
              return window.__XSS === 0 && document.getElementById('paneABody').textContent.includes('<script>');
            }})()""")
            check("20_malicious_xss_save_escaped", xss_ok)

            for w, h in [(390, 844), (820, 1180), (960, 768), (1440, 900)]:
                await cdp.send("Emulation.setDeviceMetricsOverride", {"width": w, "height": h, "deviceScaleFactor": 1, "mobile": w < 700})
                await asyncio.sleep(0.15)
                ov = await cdp.js("({sw: document.documentElement.scrollWidth, iw: window.innerWidth, topL: document.querySelector('.tui-top-l').scrollWidth <= document.querySelector('.tui-top-l').clientWidth + 2})")
                check(f"21_viewport_{w}x{h}_no_horiz_overflow", ov["sw"] <= ov["iw"] + 2 and ov["topL"], str(ov))

            # Restore desktop & clean state for targeted feature tests
            await cdp.send("Emulation.setDeviceMetricsOverride", {"width": 1440, "height": 900, "deviceScaleFactor": 1, "mobile": False})
            await cdp.js("document.querySelector('[data-doc=\"dossier\"]').click()")
            grep_ok = await cdp.js("""(() => {
              document.getElementById('findInput').value = '文成哲';
              document.getElementById('findForm').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
              return document.getElementById('paneABody').textContent.includes('NAMES.idx');
            })()""")
            check("22_grep_search_oh019_and_fulltext", grep_ok)

            f4_ok = await cdp.js("""(() => {
              const raw = btoa(unescape(encodeURIComponent(JSON.stringify({
                bootSeen: true,
                unlocked: { eastSynced: true, mounted12M: true, act1Sealed: true, act2Verified: true, act2Sealed: true },
                boardCards: [
                  { id: 'dup', docId: 'js04', title: 'A' },
                  { id: 'dup', docId: 'js10', title: 'B' }
                ],
                boardLinks: [
                  { id: 'l1', from: 'dup', to: 'missing_card', kind: 'support' }
                ]
              }))));
              document.getElementById('btnSave').click();
              document.getElementById('importBox').value = raw;
              document.getElementById('btnImportSave').click();
              const saved1 = JSON.parse(localStorage.getItem('jise_net_v32_full_v6'));
              const dedup = new Set(saved1.boardCards.map(c => c.id)).size === saved1.boardCards.length && saved1.boardLinks.length === 0;
              const pinResults = ['js09', 'js10', 'js11'].map((id) => {
                document.querySelector(`[data-doc="${id}"]`).click();
                document.getElementById('btnPinBoard').click();
                return true;
              });
              const saved2 = JSON.parse(localStorage.getItem('jise_net_v32_full_v6'));
              const pinnedAll = ['js09', 'js10', 'js11'].every(id => saved2.boardCards.some(c => c.docId === id));
              document.getElementById('btnBoard').click();
              document.getElementById('btnAddOpenCard').click();
              const inp = document.querySelector('.b-title-input');
              inp.value = '19F 无刷卡如何运尸？'; inp.dispatchEvent(new Event('input', { bubbles: true }));
              const lastIdx = document.querySelectorAll('[data-cstatus]').length - 1;
              document.querySelectorAll('[data-cstatus]')[lastIdx].click();
              document.querySelectorAll('[data-cstatus]')[lastIdx].click();
              document.getElementById('btnExportBoard').click();
              const cVal = document.getElementById('conclusionAct3Box')?.value || '';
              return { dedup, pinnedAll, cVal };
            })()""")
            check("23_f4_dedupe_pin_core_logs_edit_title_and_export", f4_ok["dedup"] and f4_ok["pinnedAll"] and "19F 无刷卡如何运尸？" in f4_ok["cVal"], str(f4_ok))

            media_ok = await cdp.js("""(() => {
              if (document.getElementById('btnSound').textContent === '[音:关]') document.getElementById('btnSound').click();
              document.querySelector('[data-doc="g06"]').click();
              document.querySelector('[data-role="play-morse"]').click();
              const playing = document.querySelector('[data-role="play-morse"]').disabled;
              document.getElementById('btnSound').click(); // mute during playback
              const stopped = document.querySelector('[data-role="play-morse"]').disabled === false && document.getElementById('btnSound').textContent === '[音:关]';
              document.getElementById('btnSave').click();
              document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
              const escClosed = !document.getElementById('saveModal').classList.contains('open');
              document.getElementById('btnBoard').click();
              const touchCss = getComputedStyle(document.querySelector('.b-hdr')).touchAction;
              return { playing, stopped, escClosed, touchCss };
            })()""")
            check("24_mute_stops_morse_and_esc_closes_modal_and_touch_css", media_ok["playing"] and media_ok["stopped"] and media_ok["escClosed"] and media_ok["touchCss"] == "none", str(media_ok))

            text_ok = await cdp.js("""(() => {
              const html = document.documentElement.innerHTML;
              const noWatermarked = !html.includes('watermarked_');
              const noHangul = !/[\uac00-\ud7a3\u3130-\u318f\ua960-\ua97f\ud7b0-\ud7ff]/.test(html);
              document.querySelector('[data-doc="g07"]').click();
              const pager = document.getElementById('paneABody').textContent;
              const chinesePager = pager.includes('520') && pager.includes('1314') && !pager.includes('486') && !pager.includes('1004');
              document.querySelector('[data-doc="js05"]').click();
              const t5 = document.getElementById('paneABody').textContent;
              document.querySelector('[data-doc="js_scene"]').click();
              const tScene = document.getElementById('paneABody').textContent;
              document.querySelector('[data-doc="js_note"]').click();
              const tNote = document.getElementById('paneABody').textContent;
              document.querySelector('[data-doc="dossier"]').click();
              const tDos = document.getElementById('paneABody').textContent;
              document.querySelector('[data-doc="g05"]').click();
              const g05 = document.getElementById('paneABody').textContent;
              document.querySelector('[data-doc="att04"]').click();
              const tAtt4 = document.getElementById('paneABody').textContent;
              document.querySelector('[data-doc="att02"]').click();
              const tAtt2 = document.getElementById('paneABody').textContent;
              return t5.includes('48岁') && t5.includes('JS-0018') && !t5.includes('52岁') && !t5.includes('JS-0041')
                && !tScene.includes('21:42:00') && !tScene.includes('22:02:18')
                && !tNote.includes('21:43:12') && !tDos.includes('204248')
                && !g05.includes('至此全部证据闭合') && noWatermarked && noHangul && chinesePager
                && !tAtt4.includes('分文不差') && !tAtt4.includes('L-01') && !tAtt2.includes('对应');
            })()""")
            check("25_park_id_age_consistent_and_spoiler_notes_removed", text_ok)

            # 25b. Verify legacy localStorage save without part1Import survives reload without TDZ crash
            await cdp.js("""localStorage.setItem('jise_net_v32_full_v6', JSON.stringify({ bootSeen: true, unlocked: { eastSynced: true } }));""")
            await cdp.send("Page.reload", {})
            await asyncio.sleep(0.8)
            tdz_ok = await cdp.js("document.getElementById('tbClock').textContent === '东翼:+11m'")
            check("25b_legacy_save_without_part1Import_survives_reload", tdz_ok)

            # 25c. Verify back/forward navigation history
            nav_ok = await cdp.js("""(() => {
              document.querySelector('[data-doc="js01"]').click();
              document.querySelector('[data-doc="js05"]').click();
              const canBack = !document.getElementById('btnNavBack').disabled;
              document.getElementById('btnNavBack').click();
              const backToJs01 = document.getElementById('paneAPath').textContent.includes('DH971121');
              document.getElementById('btnNavFwd').click();
              const fwdToJs05 = document.getElementById('paneAPath').textContent.includes('PARK_SUNGIL');
              return canBack && backToJs01 && fwdToJs05;
            })()""")
            check("25c_nav_back_forward_history", nav_ok)

            # 25d. Verify concept synonym grep & clickable doc-ref link
            syn_ref_ok = await cdp.js("""(() => {
              document.getElementById('findInput').value = '时差';
              document.getElementById('findForm').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
              const hitAccess = document.getElementById('paneABody').textContent.includes('ACCESS_EAST.log');
              document.querySelector('[data-doc="js01"]').click();
              const ref = document.querySelector('#paneABody code.doc-ref');
              if (!ref) return false;
              ref.click();
              const jumped = document.getElementById('paneAPath').textContent.includes('SUICIDE_NOTE_17F');
              return hitAccess && jumped;
            })()""")
            check("25d_synonym_grep_and_clickable_doc_ref", syn_ref_ok)

            # 25e. Verify same-origin Part 1 localStorage auto-detection on fresh Part 2 boot
            await cdp.js("""(() => {
              localStorage.removeItem('jise_net_v32_full_v6');
              localStorage.setItem('ohae_case_act1_2_v3_save', JSON.stringify({ unlocked: { oh033: true }, achievedEnding: 'C', achievedEndings: { C: true } }));
            })()""")
            await cdp.send("Page.reload", {})
            await asyncio.sleep(0.8)
            auto_p1_ok = await cdp.js("""(() => {
              const line = document.getElementById('bootP1Line');
              const shown = line && line.style.display !== 'none' && line.textContent.includes('灯塔之下');
              document.getElementById('btnBootEnter').click();
              return shown && !!document.querySelector('[data-doc="kang94"]');
            })()""")
            check("25e_no_cross_save_autodetect_and_p1_import_rejected", (not auto_p1_ok) and await cdp.js("(() => { document.getElementById('btnSave').click(); document.getElementById('importBox').value = btoa(JSON.stringify({unlocked:{oh033:true},achievedEnding:'C'})); document.getElementById('btnImportSave').click(); const err = document.getElementById('saveErr').textContent; document.getElementById('btnCloseSave').click(); return err.includes('无法识别'); })()"))

            # 25f. Verify darkroom lightbox filters, eye-care mode & permanent ending archive survives reset
            ux4_ok = await cdp.js("""(() => {
              document.querySelector('.ev-photo').click();
              document.querySelector('[data-zmode="invert"]').click();
              const invOn = document.getElementById('zoomImg').classList.contains('z-invert');
              document.querySelector('[data-zmode="contrast"]').click();
              const conOn = document.getElementById('zoomImg').classList.contains('z-contrast');
              document.getElementById('btnZoomClose').click();
              document.getElementById('btnEye').click();
              const eyeOn = document.body.classList.contains('eye-care');
              document.getElementById('btnEye').click();
              localStorage.setItem('jise_net_ending_archive_v1', JSON.stringify({ A: true, B: false, C: true }));
              document.getElementById('btnReset').click();
              document.getElementById('btnResetYes').click();
              const archKeep = JSON.parse(localStorage.getItem('jise_net_ending_archive_v1') || '{}');
              document.getElementById('btnReset').click();
              document.getElementById('btnResetFull').click();
              const archWiped = localStorage.getItem('jise_net_ending_archive_v1') === null;
              return invOn && conOn && eyeOn && archKeep.A === true && archKeep.C === true && archWiped;
            })()""")
            check("25f_darkroom_lightbox_eyecare_and_ending_archive_survives_reset", ux4_ok)

            check("26_console_zero_errors", len(cdp.console_errors) == 0, str(cdp.console_errors))
            check("27_page_zero_exceptions", len(cdp.page_errors) == 0, str(cdp.page_errors))
            check("28_offline_zero_external_http", len(cdp.ext_requests) == 0, str(cdp.ext_requests))

    finally:
        proc.terminate()
        try:
            proc.wait(timeout=3)
        except Exception:
            proc.kill()
        shutil.rmtree(profile_dir, ignore_errors=True)

    passed = sum(1 for r in results if r["pass"])
    total = len(results)
    print(f"\n=== E2E SUMMARY: {passed}/{total} PASSED ===")
    REPORT_PATH.write_text(json.dumps({"passed": passed, "total": total, "results": results}, ensure_ascii=False, indent=2), encoding="utf-8")
    sys.exit(0 if passed == total else 1)


if __name__ == "__main__":
    asyncio.run(run_all())
