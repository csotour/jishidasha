import asyncio, base64, json, os, shutil, socket, subprocess, sys, tempfile, time, urllib.request
from pathlib import Path

import websockets

ROOT = Path(os.environ.get("JISHI_ROOT", Path(__file__).resolve().parents[1])).resolve()
HTML_PATH = (ROOT / "index.html").resolve()
FILE_URL = HTML_PATH.as_uri()
REPORT_PATH = Path(os.environ.get("PART2_REPORT", ROOT / "qa" / "e2e_report.json")).resolve()


def pick_port():
    env_port = os.environ.get("PART2_CDP_PORT")
    if env_port:
        return int(env_port)
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


PORT = pick_port()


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
        for _ in range(80):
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
            await cdp.send("Emulation.setFocusEmulationEnabled", {"enabled": True})
            await cdp.send("Page.navigate", {"url": FILE_URL})
            await asyncio.sleep(1.0)

            img_info = await cdp.js("""(() => {
              const imgs = [...document.querySelectorAll('img[src]')];
              return { total: imgs.length, loaded: imgs.filter(i => i.complete && i.naturalWidth > 0).length };
            })()""")
            check("01_initial_load_images", img_info["total"] >= 2 and img_info["loaded"] == img_info["total"], str(img_info))

            boot_terms = await cdp.js("""(() => {
              const visible = !document.getElementById('bootOverlay').classList.contains('hidden');
              const kst = document.querySelector('[data-glossary="boot-kst"]');
              const media = document.querySelector('[data-glossary="boot-media"]');
              const text = kst.textContent + media.textContent;
              return visible && [kst, media].every(n => n.getClientRects().length > 0)
                && text.includes('KST＝韩国标准时间')
                && text.includes('两块内容同步的镜像盘，拔走一块仍有另一块')
                && text.includes('56K MODEM＝拨号上网设备') && text.includes('56K 为速度规格');
            })()""")
            check("01a_boot_kst_raid_modem_glossary_visible", boot_terms)

            boot_ok = await cdp.js("""(() => {
              const vis = !document.getElementById('bootOverlay').classList.contains('hidden');
              document.getElementById('btnBootEnter').click();
              return vis && document.getElementById('bootOverlay').classList.contains('hidden');
            })()""")
            check("01b_boot_overlay_1994_and_dialup_enter", boot_ok)

            polish_ui_ok = await cdp.js("""(() => {
              const hasUnread = document.querySelectorAll('.dir-file.unread').length >= 5;
              document.querySelector('.ev-photo').click();
              const zImg = document.getElementById('zoomImg');
              const zOpen = document.getElementById('imgZoomModal').classList.contains('open') && zImg.complete && zImg.naturalWidth > 0 && (zImg.src.startsWith('data:image/') || zImg.src.startsWith('file:'));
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

            js04_ok = await cdp.js("""(() => {
              document.querySelector('[data-doc="js04"]').click();
              const txt = document.getElementById('paneABody').textContent;
              const noCoords = !txt.includes('19F') && !txt.includes('吊篮') && !txt.includes('B2') && !txt.includes('凶手') && !txt.includes('12M');
              const hasCardAndTime = txt.includes('JS-0412') && txt.includes('21:42');
              const tempHidden = document.getElementById('tbTemp').style.display === 'none' && !document.getElementById('tbTemp').textContent.includes('B2');
              return noCoords && hasCardAndTime && tempHidden;
            })()""")
            check("01d_opening_js04_no_spoiler_coords_and_no_b2_temp", js04_ok)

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

            # 03. Act 1: PLC regex boundary rejects 412M / 2041 / 3-token input, accepts JS-0412 12M without pre-clicking row
            plc_bound = await cdp.js("""(() => {
              document.querySelector('[data-doc="js10"]').click();
              const tryCmd = (v) => {
                const form = document.querySelector('[data-role="plc-form"]');
                const inp = document.querySelector('[data-plc-cmd]');
                inp.value = v; inp.dispatchEvent(new Event('input', { bubbles: true }));
                form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
                return document.querySelector('[data-doc="js11"]') !== null;
              };
              const bad1 = tryCmd('JS-0412 412M');
              const bad2 = tryCmd('JS-0412 2041');
              const bad3 = tryCmd('JS-0412 12M 14F');
              const good = tryCmd('JS-0412 12M');
              return !bad1 && !bad2 && !bad3 && good;
            })()""")
            check("03_act1_js0412_mount_12m_and_plc_boundary", plc_bound)

            # 03b. Blueprint rev/elev formats (20.50R / 41.00M) & full-width PLC input accepted
            plc_suffix = await cdp.js("""(() => {
              const resetMount = () => {
                const raw = btoa(unescape(encodeURIComponent(JSON.stringify({ unlocked: { eastSynced: true } }))));
                document.getElementById('btnSave').click();
                document.getElementById('importBox').value = raw;
                document.getElementById('btnImportSave').click();
                document.querySelector('[data-doc="js10"]').click();
              };
              const tryCmd = (v, floor = '12M') => {
                const form = document.querySelector('[data-role="plc-form"]');
                if (!form || !form.querySelector('[data-plc-cmd]')) return false;
                const inp = form.querySelector('[data-plc-cmd]');
                inp.value = v; inp.dispatchEvent(new Event('input', { bubbles: true }));
                form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
                const field = form.querySelector('[data-plc-floor]');
                if (state.unlocked.mounted12M || !field?.getClientRects().length || document.querySelector('[data-doc=js12]')) return false;
                field.value = floor; field.dispatchEvent(new Event('input', { bubbles: true }));
                form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
                return JSON.parse(localStorage.getItem('jise_net_v32_full_v6')).unlocked.mounted12M === true;
              };
              resetMount();
              const okR = tryCmd('JS-0412 20.50R');
              resetMount();
              const okM = tryCmd('JS-0412 41.00M');
              resetMount();
              const okWide = tryCmd('ＪＳ－０４１２ ２０．５０Ｒ', '１２ｍ');
              return okR && okM && okWide;
            })()""")
            check("03b_act1_plc_20_50R_41_00M_and_fullwidth_accepted", plc_suffix)

            r_note = await cdp.js("""(() => {
              openDoc('js10');
              const plc = document.getElementById('paneABody').textContent;
              const plcOk = plc.includes('圈数(R)') && plc.includes('R＝卷扬圈数，1 圈＝2m');
              openDoc('js09');
              document.querySelector('[data-level="14F"]').click();
              const diagram = document.getElementById('paneABody').textContent;
              return plcOk && diagram.includes('圈数（R）') && diagram.includes('R＝卷扬圈数；1 圈＝2m') && diagram.includes('22.10R');
            })()""")
            check("03e_r_units_visible_in_plc_and_diagram", r_note)

            workbench_terms = await cdp.js("""(() => {
              openDoc('js10');
              const plc = document.querySelector('#paneABody [data-glossary="plc"]');
              const plcVisible = plc?.getClientRects().length > 0 && plc.textContent.includes('PLC＝电梯控制器');
              const rKept = document.getElementById('paneABody').textContent.includes('R＝卷扬圈数，1 圈＝2m');
              openDoc('js11');
              const power = document.querySelector('#paneABody [data-glossary="power"]');
              const text = power?.textContent || '';
              const powerVisible = power?.getClientRects().length > 0
                && text.includes('LOAD_DROP＝载荷骤降') && !/22:15|死亡|摘录/.test(text)
                && text.includes('WINCH_DOWN_80S／WINCH_UP_80S＝下降／上升 80 秒')
                && text.includes('BRAKE_HOLD_100S＝制动保持 100 秒');
              return {plcVisible, rKept, powerVisible};
            })()""")
            check("03f_plc_and_power_glossary_visible_r_kept", all(workbench_terms.values()), str(workbench_terms))

            cross_check = await cdp.js("""(() => {
              const mounted = state;
              const draft = hydrate({unlocked:{eastSynced:true}, plcCmd:'JS-0412 41.00M', plcAwaiting:true, plcFloor:'12'});
              const old = hydrate({unlocked:{eastSynced:true, mounted12M:true}, plcCmd:'JS-0412 20.50R'});
              const stale = hydrate({unlocked:{eastSynced:true}, plcCmd:'JS-0412 20.50R 12M', plcAwaiting:true, plcFloor:'12M'});
              const checks = {oldMount:old.unlocked.mounted12M, draft:draft.plcAwaiting && draft.plcFloor==='12' && !draft.unlocked.mounted12M,
                                stale:!stale.plcAwaiting && !stale.plcFloor && !stale.unlocked.mounted12M};
              state = draft; state.paneA='js10'; renderAll();
              const cmd = document.querySelector('[data-plc-cmd]');
              const floor = document.querySelector('[data-plc-floor]');
              const set = (field,v) => {field.value=v; field.dispatchEvent(new Event('input',{bubbles:true}));};
              const submit = () => cmd.form.requestSubmit();
              const locked = () => !state.unlocked.mounted12M && !document.querySelector('[data-doc=js11],[data-doc=js12]');
              set(floor,'14F'); submit(); checks.wrongFloor=locked();
              set(floor,'12M'); set(cmd,'JS-0412 22.10R'); checks.editClears=!floor.value && !state.plcAwaiting;
              submit(); set(floor,'12M'); submit(); checks.wrongMeasure=locked();
              set(cmd,'JS-XXXX 20.50R'); submit(); checks.badCard=locked();
              set(cmd,'JS-0412 41.00M'); submit(); submit(); checks.double=locked();
              set(floor,'12M 14F'); submit(); checks.mixed=locked();
              state = mounted; saveState(); renderAll();
              return checks;
            })()""")
            check("03c_plc_measurement_needs_matching_floor_and_old_mount_survives", all(cross_check.values()), str(cross_check))

            interview = await cdp.js("""(() => {
              openDoc('js06');
              const date = '1997-11-22 00:25 KST';
              return document.getElementById('footTime').textContent === date &&
                document.querySelector('#paneABody .sheet-hdr').textContent.includes(date);
            })()""")
            check("03d_mount_advances_past_midnight_to_interview", interview)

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
              const clickableBeforeKeys = !document.getElementById('btnSeal1').disabled
                && document.getElementById('seal1DeathTime').closest('label').textContent.includes('碎表停摆时刻');
              const box = document.getElementById('conclusionBox');
              box.value = '';
              box.dispatchEvent(new Event('input', { bubbles: true }));
              const setKey = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
              setKey('seal1DeathTime', '21:42');
              setKey('seal1SwipeTime', '21:45');
              const wrongKeyClickable = !document.getElementById('btnSeal1').disabled;
              document.getElementById('seal1SwipeTime').focus();
              document.dispatchEvent(new KeyboardEvent('keydown', {key:'F9', bubbles:true}));
              const inlineErr = document.getElementById('sealErr1').textContent.includes('尚未同时核准') && !state.unlocked.act1Sealed;
              setKey('seal1SwipeTime', '２１：５６');
              const errCleared = document.getElementById('sealErr1').textContent === '';
              const proof = document.querySelector('[data-claim="pressOrder"]');
              const choose = v => { proof.value = v; proof.dispatchEvent(new Event('input',{bubbles:true})); };
              choose('door108'); document.getElementById('btnSeal1').click();
              const rejected = !state.unlocked.act1Sealed && !!document.getElementById('sealErr1').textContent;
              choose('print108');
              const keysOk = rejected && !document.getElementById('btnSeal1').disabled;
              document.getElementById('btnSeal1').click();
              return blocked && clickableBeforeKeys && wrongKeyClickable && inlineErr && errCleared && keysOk && state.conclusionText === '';
            })()""")
            await asyncio.sleep(0.15)
            check("05_act1_requires_key_power_clip_to_seal", act1_gate)
            act2_open = await cdp.js("!!document.querySelector('[data-doc=\"ledger\"]') && document.getElementById('tbTemp').style.display === 'none' && !document.getElementById('tbTemp').textContent.includes('B2')")
            check("05b_act1_seal_unlock_act2_and_still_hides_b2_temp", act2_open)

            # 05c. F1 distinguishes separate settlements from a real change order billed later.
            ledger_hints = await cdp.js("""(() => {
              document.getElementById('btnCutClose').click();
              document.getElementById('revealFlash').click();
              document.querySelector('[data-doc="ledger"]').click();
              document.getElementById('btnHint').click();
              const first = document.getElementById('hintBody').textContent;
              document.getElementById('btnHintNext').click();
              const second = document.getElementById('hintBody').textContent;
              document.getElementById('btnHintNext').click();
              const third = document.getElementById('hintBody').textContent;
              document.getElementById('btnHintClose').click();
              return {
                rule: ['1985 年 11 月','1987 年 7 月','7749','12 亿','收款人','对照','查词'].every(s => first.includes(s)),
                attachments: ['港务局回函', '海关水单', '土建付款单', '工商底档', '跨期进出对账'].every(s => second.includes(s)),
                bridge: ['并账说明','单独付过','调账记录','离岸催缴电传'].every(s => second.includes(s)),
                third: ['购地及施工', '单独付款', '「正常业务」', '「建楼资金」', '「庇护资金」','「不另计入」', '留空', 'F8'].every(s => third.includes(s)),
                noAnswerRows: !/L-[0-9]{2}/.test(first + second + third)
              };
            })()""")
            check("05c_act2_f1_two_level_rule_hints_no_answer_rows", all(ledger_hints.values()), str(ledger_hints))

            # 05d. Act 2 exposes prior stages only: default ledger, review clock, reset levels, strict mode still caps at level 2
            hint_history = await cdp.js("""(() => {
              document.getElementById('btnHint').click();
              const keys = [...document.querySelectorAll('[data-hint-stage]')].map(b => b.dataset.hintStage);
              const defaultCurrent = document.querySelector('[data-hint-stage="ledger"]').getAttribute('aria-selected') === 'true'
                && document.getElementById('hintTitle').textContent.includes('追查 7749');
              const history = ['clock', 'shaft', 'act1', 'ledger'].every(k => keys.includes(k));
              const futureHidden = ['equity', 'ghost', 'seal3', 'dispatch'].every(k => !keys.includes(k));
              document.querySelector('[data-hint-stage="clock"]').click();
              const clockReview = document.getElementById('hintBody').textContent.includes('话单能告诉你哪只钟准')
                && document.getElementById('hintStage').textContent.includes('1 / 3');
              document.getElementById('btnHintNext').click();
              document.querySelector('[data-hint-stage="shaft"]').click();
              const levelReset = document.getElementById('hintStage').textContent.includes('1 / 3');
              const previousStrict = state.strictMode;
              state.strictMode = true;
              document.querySelector('[data-hint-stage="clock"]').click();
              document.getElementById('btnHintNext').click();
              const strictCap = document.getElementById('hintStage').textContent.includes('2 / 2')
                && document.getElementById('btnHintNext').disabled;
              document.querySelector('[data-hint-stage="shaft"]').click();
              const strictReset = document.getElementById('hintStage').textContent.includes('1 / 2')
                && !document.getElementById('btnHintNext').disabled;
              state.strictMode = previousStrict;
              document.getElementById('btnHintClose').click();
              return { defaultCurrent, history, futureHidden, clockReview, levelReset, strictCap, strictReset };
            })()""")
            check("05d_hint_history_tabs_default_review_future_and_strict_reset", all(hint_history.values()), str(hint_history))

            # Reading a term is independent of F1, tagging and case progress.
            reader = await cdp.js("""(() => {
              const q = s => document.querySelector(s);
              const pane = q('#paneABody');
              const head = pane.querySelector('.ledger-scope').textContent;
              const labels = [...pane.querySelectorAll('[data-set-tag]')].map(b => b.textContent.trim());
              const before = JSON.stringify(state);
              const button = pane.querySelector('[data-ledger-terms]');
              button.click();
              const modal = q('#ledgerTermsModal');
              const words = modal.innerText;
              const opened = getTopOverlay() === modal && modal.contains(document.activeElement);
              for (const key of ['1','ArrowDown','F8','Escape']) {
                document.dispatchEvent(new KeyboardEvent('keydown', {key, bubbles:true, cancelable:true}));
              }
              const untouched = !isOverlayVisible(modal) && document.activeElement === button &&
                before === JSON.stringify(state);
              return {
                scope: ['五海','12 亿','1985.11','1987.07'].every(s => head.includes(s)),
                labels: labels.join('/') === '1 建楼资金/2 庇护资金/3 正常业务/4 不另计入',
                opened, untouched,
                terms: ['并账','催缴','核销','过桥户','暗股','质押','信用证','分红'].every(s => words.includes(s)),
                neutral: !/L-[0-9]|BW-|7749_|att0|[0-9]亿|[0-9] 亿|[0-9]%|正常业务|不另计入|建楼资金|庇护资金/.test(words)
              };
            })()""")
            check("05e_ledger_scope_plain_labels_optional_terms_no_progress_change", all(reader.values()), str(reader))

            # 06. Act 2: all attachments available upfront (no forced error), no ledger spoiler tags, then tag & verify
            ledger_ok = await cdp.js("""(() => {
              document.getElementById('btnCutClose').click();
              document.getElementById('revealFlash').click();
              document.querySelector('[data-doc="ledger"]').click();
              const allAttOpen = ['att01','att02','att03','att04','att05','att06','att_oh_int','att07','att08'].every(id => !!document.querySelector(`[data-doc="${id}"]`));
              const txt = document.getElementById('paneABody').textContent;
              const noLedgerSpoiler = !txt.includes('(并账)') && !txt.includes('(空壳)');
              const rows = [...document.querySelectorAll('.ascii-row')].map(r => r.textContent);
              const blackIdx = [0, 2, 4, 6, 7, 8];
              const noBreakwater = !txt.includes('防波堤');
               const noKeywordBlindSplit = noBreakwater && blackIdx.every(i => !rows[i].includes('保证金')) && !rows[1].includes('保证金') && !rows[5].includes('保证金');
              const ruleCopy = ['单独付款','已计入另一笔','只改了账','另一期','只见催款','正常业务','不另计入','也可留空'].every(s => txt.includes(s));
              // 06a. F8 must not pick the next unsolved row or disclose its class.
              const pane = document.getElementById('paneABody');
              const click = selector => pane.querySelector(selector).click();
              const probe = () => {
                const selected = pane.querySelector('.ledger-row.sel');
                const before = [...pane.querySelectorAll('.row-mark')].map(row => row.innerText).join('|');
                click('[data-role="verify-ledger"]');
                const feedback = pane.querySelector('.ledger-feedback').innerText;
                if (!selected.matches('.sel') || document.querySelector('[data-doc="eq18f"]')
                    || !feedback || /L-[0-9]|BW-|att0|应标|首笔|[0-9]{4}-/.test(feedback)
                    || [...pane.querySelectorAll('.row-mark')].map(row => row.innerText).join('|') !== before) {
                  throw new Error('F8 leaked a row, erased tags or accepted an incomplete ledger: ' + feedback);
                }
                return feedback;
              };
              click('[data-lidx="11"]');
              const blank = probe();
              const noProbe = blank === probe();
              // 06b. Every attachment should be available by the same name in both places.
              click('[data-compare-toggle]');
              document.querySelector('[data-cmp-att="att01"]').click();
              const cmpOk = !document.getElementById('paneB').classList.contains('hidden')
                && document.querySelector('#paneBBody h1').textContent.includes('港务局基建科回函');
              const buttons = [...pane.querySelectorAll('[data-cmp-att]')];
              const cmpLabelsOk = buttons.length === 9 && buttons.every(button => {
                const id = button.dataset.cmpAtt;
                const entry = document.querySelector(`[data-doc="${id}"]`);
                const label = entry.querySelector('span').textContent;
                const numbered = /^att[0-9]+$/.test(id);
                return entry.textContent.includes(id) === numbered
                  && button.textContent === (numbered ? `⇄ ${label}（${id}）` : `⇄ ${label}`);
              });
              const readableRows = [...document.querySelectorAll('#paneABody [data-lidx]')].every((row, i) => {
                const [money, party, reference] = row.children;
                const r = LEDGER_ROWS[i];
                return money.textContent.includes(r.dt) && money.textContent.includes(r.amt.toFixed(2))
                  && party.textContent.includes(r.via) && party.textContent.includes(r.desc)
                  && reference.textContent.includes(r.ref) && reference.textContent.includes(r.id)
                  && row.scrollWidth <= row.clientWidth + 1;
              });
              document.querySelector('[data-lidx="0"]').click();
              document.dispatchEvent(new KeyboardEvent('keydown', {key:'3', bubbles:true}));
              const keyTag = document.getElementById('paneABody').querySelector('[data-lidx="0"]').textContent.includes('[正常]');
              const partial = probe();
              // All rows tagged, even a changed first mismatch must give identical guidance.
              for (let i = 1; i < 12; i++) {
                click(`[data-lidx="${i}"]`);
                click('[data-set-tag="LEGIT"]');
              }
              const full = probe();
              click('[data-lidx="0"]'); click('[data-set-tag="BUILD"]');
              const stable = full === probe() && full === partial;
              for (const i of [3,9,10,11]) {
                click(`[data-lidx="${i}"]`); click('[data-set-tag=""]');
              }
              const plan = { 0:'BUILD', 1:'LEGIT', 2:'BUILD', 4:'BUILD', 5:'LEGIT', 6:'BRIBE', 7:'BRIBE', 8:'BRIBE' };
              Object.entries(plan).forEach(([idx, tag]) => {
                document.querySelector(`[data-lidx="${idx}"]`).click();
                document.querySelector(`[data-set-tag="${tag}"]`).click();
              });
              // Reproduce the player screenshot: all substantive classes are right,
              // only L-04/L-11/L-12 were misread as legitimate exclusions.
              for (const i of [3,10,11]) {
                click(`[data-lidx="${i}"]`); click('[data-set-tag="LEGIT"]');
              }
              const targeted = probe();
              const targetedHint = targeted.includes('建楼和庇护已对上')
                && ['另有付款凭证','正常业务','并账','不另计入'].every(s => targeted.includes(s))
                && !/L-04|L-11|L-12/.test(targeted);
              state.strictMode = true;
              const strictFeedback = probe();
              const strictKept = strictFeedback.includes('合计相符，分类还没对上')
                && !strictFeedback.includes('建楼和庇护已对上');
              state.strictMode = false;
              click('[data-lidx="9"]'); click('[data-set-tag="BRIBE"]');
              const mixed = probe() === strictFeedback;
              click('[data-set-tag=""]');
              for (const i of [3,10,11]) {
                click(`[data-lidx="${i}"]`); click('[data-set-tag=""]');
              }
              click('[data-lidx="9"]'); click('[data-set-tag="BUILD"]');
              const zeroBuild = probe() === strictFeedback;
              click('[data-set-tag="BRIBE"]');
              const zeroBribe = probe() === strictFeedback;
              click('[data-set-tag=""]');
              click('[data-lidx="1"]'); click('[data-set-tag=""]');
              const reversed = probe() === targeted;
              click('[data-set-tag="LEGIT"]');
              // Keep 12.00 and change the failing row. Neither first error nor its tag may leak.
              click('[data-lidx="0"]'); click('[data-set-tag="BRIBE"]');
              const wrongClass = probe();
              click('[data-set-tag="BUILD"]');
              click('[data-lidx="6"]'); click('[data-set-tag="BUILD"]');
              const sameTotal = wrongClass === probe();
              click('[data-set-tag="BRIBE"]');
              click('[data-role="verify-ledger"]');
               return { keyTag, allAttOpen, noLedgerSpoiler, noKeywordBlindSplit, ruleCopy, readableRows, cmpLabelsOk, cmpOk,
                        noProbe, stable, targetedHint, strictKept, mixed, zeroBuild, zeroBribe, reversed, sameTotal,
                        opened: !!document.querySelector('[data-doc="eq18f"]') };
            })()""")
            check("06_act2_all_attachments_hardcore_ledger_12b_verify", all(ledger_ok.values()), str(ledger_ok))
            alert_clock = await cdp.js("""(() => {
              document.querySelector('[data-doc="alert18f"]').click();
              return document.getElementById('footTime').textContent.includes('02:26 KST')
                && document.getElementById('paneABody').textContent.includes('02:25:12 KST');
            })()""")
            check("06b_shadow_clock_after_trace_log", alert_clock)

            await cdp.js("document.querySelector('[data-doc=\"dossier\"]').click()")
            await asyncio.sleep(0.1)
            act2_keys_ok = await cdp.js("""(() => {
              const box = document.getElementById('conclusionAct2Box');
              box.value = '';
              box.dispatchEvent(new Event('input', { bubbles: true }));
              const setKey = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
              setKey('seal2Amount', '11.50');
              setKey('seal2Platform', 'LIGHTHOUSE-HK');
              const wrongAmtClickable = !document.getElementById('btnSeal2').disabled;
              document.getElementById('btnSeal2').click();
              const badSeal = () => {
                const msg = document.getElementById('sealErr2').textContent;
                return !state.unlocked.act2Sealed && msg.includes('7749 主表') && msg.includes('离岸公司名称')
                  && !msg.includes('12.00') && !msg.includes('LIGHTHOUSE-HK');
              };
              const inlineErr = badSeal();
              setKey('seal2Amount', '12.00亿');
              setKey('seal2Platform', 'JISE-18F');
              document.getElementById('btnSeal2').click();
              const wrongPlatRejected = badSeal();
              setKey('seal2Platform', 'lighthouse−hk');
              const errCleared = document.getElementById('sealErr2').textContent === '';
              const choose = (key,v) => {const el=document.querySelector('[data-claim="'+key+'"]'); el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));};
              document.getElementById('btnSeal2').click();
              const missing = !state.unlocked.act2Sealed && !!state.sealErr2;
              choose('signatory','具泰成'); choose('shareRight','sign15'); document.getElementById('btnSeal2').click();
              const rejected = !state.unlocked.act2Sealed && !!state.sealErr2;
              choose('shareRight','div15');
              const keysOk = missing && rejected && !document.getElementById('btnSeal2').disabled;
              document.getElementById('btnSeal2').click();
              return wrongAmtClickable && wrongPlatRejected && inlineErr && errCleared && keysOk && state.conclusionAct2 === '';
            })()""")
            check("06b_act2_seal_requires_amount_and_offshore_platform", act2_keys_ok)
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
              const raw = btoa(unescape(encodeURIComponent(JSON.stringify({
                unlocked: { eastSynced: true, mounted12M: true, act1Sealed: true, act2Verified: true, act2Sealed: true },
                clips: [{ id: 'pwr_4', src: 'PWR_380V_RF.csv', text: '22:15:00 LOAD_DROP' }],
                conclusionText: '17F 坠亡系共犯盗卡并借吊篮伪造的密室自杀',
                seal1DeathTime: '21:42', seal1SwipeTime: '21:56',
                conclusionAct2: '济世大厦地皮与政治庇护均来自五海十二亿黑金',
                seal2Amount: '12.00', seal2Platform: 'LIGHTHOUSE-HK',
                paneA: 'dispatch'
              }))));
              document.getElementById('btnSave').click();
              document.getElementById('importBox').value = raw;
              document.getElementById('btnImportSave').click();
              return !document.querySelector('[data-doc="dispatch"]') && !document.getElementById('paneABody').textContent.includes('签发查封前指令');
            })()""")
            check("07c_act4_cannot_be_opened_before_act3_seal", gate_ok)

            # 07d. Crafted skip-level / direct-ending-C save must be converged by unlock DAG
            dag_ok = await cdp.js("""(() => {
              const importObj = (obj) => {
                document.getElementById('btnSave').click();
                document.getElementById('importBox').value = btoa(unescape(encodeURIComponent(JSON.stringify(obj))));
                document.getElementById('btnImportSave').click();
                return JSON.parse(localStorage.getItem('jise_net_v32_full_v6'));
              };
              // Case 1: no clock sync, no power clip, forged act3Sealed + ending C
              const s1 = importObj({
                unlocked: { eastSynced: false, mounted12M: true, act1Sealed: true, act2Verified: true, act2Sealed: true, b2Solved: true, act3Sealed: true },
                ending: 'C', paneA: 'endingView'
              });
              const c1 = !s1.unlocked.mounted12M && !s1.unlocked.act1Sealed && !s1.unlocked.act3Sealed && s1.ending === null
                && !document.querySelector('[data-doc="dispatch"]') && !document.querySelector('[data-doc="endingView"]');
              // Case 2: clock synced + mounted12M, but act1Sealed forged without key 380V clip
              const s2 = importObj({
                unlocked: { eastSynced: true, mounted12M: true, act1Sealed: true, act2Verified: true, act2Sealed: true, b2Solved: true, act3Sealed: true },
                clips: [{ id: 'pwr_1', src: 'PWR_380V_RF.csv', text: 'non-key row' }],
                conclusionText: '17F 坠亡系共犯盗卡并借吊篮伪造的密室自杀',
                seal1DeathTime: '21:42', seal1SwipeTime: '21:56',
                ending: 'C', paneA: 'endingView'
              });
              const c2 = s2.unlocked.eastSynced && s2.unlocked.mounted12M && !s2.unlocked.act1Sealed && !s2.unlocked.act2Sealed && s2.ending === null;
              // Case 3: key clip + conclusion present, but wrong structured seal key must also be rejected
              const s3 = importObj({
                unlocked: { eastSynced: true, mounted12M: true, act1Sealed: true, act2Verified: true },
                clips: [{ id: 'pwr_4', src: 'PWR_380V_RF.csv', text: '22:15:00 LOAD_DROP' }],
                conclusionText: '17F 坠亡系共犯盗卡并借吊篮伪造的密室自杀',
                seal1DeathTime: '21:42', seal1SwipeTime: '21:45'
              });
              const c3 = !s3.unlocked.act1Sealed && !s3.unlocked.act2Verified;
              // Restore valid Act 3 entry state for subsequent Act 3 tests
              importObj({
                unlocked: { eastSynced: true, mounted12M: true, act1Sealed: true, act2Verified: true, act2Sealed: true },
                clips: [{ id: 'pwr_4', src: 'PWR_380V_RF.csv', text: '22:15:00 LOAD_DROP' }],
                conclusionText: '17F 坠亡系共犯盗卡并借吊篮伪造的密室自杀',
                seal1DeathTime: '21:42', seal1SwipeTime: '21:56',
                conclusionAct2: '济世大厦地皮与政治庇护均来自五海十二亿黑金',
                seal2Amount: '12.00', seal2Platform: 'LIGHTHOUSE-HK'
              });
              return c1 && c2 && c3;
            })()""")
            check("07d_import_skip_act1_bad_seal_key_and_direct_ending_C_converged_by_DAG", dag_ok)

            # 08-10. Act 3: wrong lockdown time rejected, Morse SVG 35 pulses, mute during playback, B2 solve & F11 seal
            morse_ok = await cdp.js("""(() => {
              document.querySelector('[data-doc="g06"]').click();
              const pts = document.querySelector('[data-morse-wave]').getAttribute('points').trim().split(/\\s+/);
              return pts.length === 35 * 4 + 2 && document.getElementById('footTime').textContent.includes('02:50 KST')
                && document.getElementById('paneABody').textContent.includes('02:50 KST');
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

            # 09b. Non-zero seconds (02:41:30) must NOT pass as 02:41:00
            b2_sec_reject = await cdp.js("""(() => {
              document.querySelector('[data-doc="b2tty"]').click();
              const set = (k, v) => { const el = document.querySelector(`[data-b2="${k}"]`); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
              set('lockTime', '02:41:30'); set('lockBy', '徐明泽');
              set('name', '崔恩贞'); set('door', 'B2-204'); set('code', '204248');
              document.querySelector('[data-role="b2-form"]').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
              return !JSON.parse(localStorage.getItem('jise_net_v32_full_v6')).unlocked.b2Solved;
            })()""")
            check("09b_act3_b2_nonzero_seconds_024130_rejected", b2_sec_reject)

            await cdp.js("document.getElementById('btnSound').click()")  # mute
            await cdp.js('document.querySelector(\'[data-doc="g06"]\').click()')
            mute_ok = await cdp.js("""(() => {
              document.querySelector('[data-role="play-morse"]').click();
              return document.getElementById('btnSound').textContent === '[音:关]' && document.getElementById('statusMsg').textContent.includes('静音');
            })()""")
            check("10_global_mute_strict_compliance", mute_ok)

            # 11a. Full-width ０２：４１ accepted; revealFlash waits for cutscene close, persists until clicked
            b2_fw = await cdp.js("""(async () => {
              document.querySelector('[data-doc="b2tty"]').click();
              const set = (k, v) => { const el = document.querySelector(`[data-b2="${k}"]`); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
              set('lockTime', '０２：４１'); set('lockBy', '徐明泽');
              set('name', '崔恩贞'); set('door', 'B2-204'); set('code', '204248');
              document.querySelector('[data-role="b2-form"]').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
              const solved = JSON.parse(localStorage.getItem('jise_net_v32_full_v6')).unlocked.b2Solved;
              const cutOpen = document.getElementById('cutsceneModal').classList.contains('open');
              const rfHiddenDuringCut = !document.getElementById('revealFlash').classList.contains('show');
              document.getElementById('btnCutClose').click();
              const rfShownAfterCut = document.getElementById('revealFlash').classList.contains('show');
              await new Promise(r => setTimeout(r, 1500));
              const rfStillShown = document.getElementById('revealFlash').classList.contains('show');
              document.getElementById('revealFlash').click();
              const rfDismissed = !document.getElementById('revealFlash').classList.contains('show');
              return solved && cutOpen && rfHiddenDuringCut && rfShownAfterCut && rfStillShown && rfDismissed;
            })()""")
            check("11a_act3_b2_fullwidth_0241_and_reveal_after_cutscene_click_dismiss", b2_fw)

            # 11b. HH:MM:SS (02:41:00) also accepted
            b2_hms = await cdp.js("""(() => {
              const raw = btoa(unescape(encodeURIComponent(JSON.stringify({
                unlocked: { eastSynced: true, mounted12M: true, act1Sealed: true, act2Verified: true, act2Sealed: true },
                clips: [{ id: 'pwr_4', src: 'PWR_380V_RF.csv', text: '22:15:00 LOAD_DROP' }],
                conclusionText: '17F 坠亡系共犯盗卡并借吊篮伪造的密室自杀',
                seal1DeathTime: '21:42', seal1SwipeTime: '21:56',
                conclusionAct2: '济世大厦地皮与政治庇护均来自五海十二亿黑金',
                seal2Amount: '12.00', seal2Platform: 'LIGHTHOUSE-HK'
              }))));
              document.getElementById('btnSave').click();
              document.getElementById('importBox').value = raw;
              document.getElementById('btnImportSave').click();
              document.querySelector('[data-doc="b2tty"]').click();
              const set = (k, v) => { const el = document.querySelector(`[data-b2="${k}"]`); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
              set('lockTime', '02:41:00'); set('lockBy', '徐明泽');
              set('name', '郑秀妍'); set('door', '204'); set('code', '204248');
              document.querySelector('[data-role="b2-form"]').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
              const solved = JSON.parse(localStorage.getItem('jise_net_v32_full_v6')).unlocked.b2Solved;
              document.getElementById('btnCutClose').click();
              document.getElementById('revealFlash').click();
              return solved;
            })()""")
            check("11b_act3_b2_hhmmss_024100_accepted", b2_hms)

            b2_ok = await cdp.js("""(() => {
              document.querySelector('[data-doc="b2tty"]').click();
              const hasSealBtn = !!document.querySelector('[data-role="go-seal3"]');
              document.querySelector('[data-role="go-seal3"]').click();
              const box = document.getElementById('conclusionAct3Box');
              box.value = '';
              box.dispatchEvent(new Event('input', { bubbles: true }));
              const setKey = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
              const carried = document.getElementById('seal3Sender').value === '郑秀妍' && document.getElementById('seal3Door').value === '204';
              setKey('seal3Sender', '郑秀妍');
              setKey('seal3Door', 'B2-203');
              const wrongDoorClickable = !document.getElementById('btnSeal3').disabled;
              document.getElementById('btnSeal3').click();
              const inlineErr = document.getElementById('sealErr3').textContent.includes('尚未同时核准');
              setKey('seal3Sender', '徐明泽');
              setKey('seal3Door', '204');
              const wrongSenderClickable = !document.getElementById('btnSeal3').disabled;
              setKey('seal3Sender', '崔恩贞');
              setKey('seal3Door', 'Ｂ２−２０４');
              const errCleared = document.getElementById('sealErr3').textContent === '';
              const keysOk = !document.getElementById('btnSeal3').disabled;
              document.getElementById('btnSeal3').click();
              return carried && hasSealBtn && wrongDoorClickable && wrongSenderClickable && inlineErr && errCleared && keysOk && state.conclusionAct3 === '' && document.getElementById('paneAPath').textContent.includes('DISPATCH_0600');
            })()""")
            check("11_act3_b2_solved_and_f11_seal_unlocks_act4", b2_ok)

            support = await cdp.js("""(() => {
              document.querySelector('[data-doc="g_18f_wire"]').click();
              const text = document.getElementById('paneABody').textContent;
              document.querySelector('[data-doc="dispatch"]').click();
              document.getElementById('btnHint').click();
              const hint = document.getElementById('hintBody').textContent;
              document.getElementById('btnHintClose').click();
              return text.includes('1801 桌机摘机，未转接') && text.includes('22:18:30') && text.includes('组长独自出轿厢')
                && hint.includes('两路至少办妥一路') && !hint.includes('任何一项缺失')
                && document.querySelector('[data-role="exec-dispatch"]').textContent.includes('签发查封前指令');
            })()""")
            check("11d_dual_dispatch_hint_and_independent_crew_evidence", support)

            dispatch_clean = await cdp.js("""(() => {
              const t = document.getElementById('paneABody').textContent;
              return t.includes('结局 A《未归档》') && t.includes('结局 B《未归档》') && t.includes('结局 C《未归档》')
                && !t.includes('《替罪羊') && !t.includes('《烧毁') && !t.includes('《海面天亮') && !t.includes('真结局')
                && !t.includes('当前达标状态') && !t.includes('免得被本地查封压住');
            })()""")
            check("11c_dispatch_masks_unachieved_endings_and_no_live_scoreboard", dispatch_clean)

            receipt = await cdp.js("""(() => {
              const t = document.getElementById('paneABody').textContent;
              return t.includes('7749 资金去向') && !t.includes('12 亿暗股')
                && t.includes('温感 −11°C（02:36）') && t.includes('02:50 传真回路脉冲');
            })()""")
            check("11e_dispatch_funds_temperature_and_pulse", receipt)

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

            copy_prior = await cdp.js("""(() => {
              const row = k => document.querySelector('[data-tl-kst="' + k + '"]');
              const copy = () => document.querySelector('[data-role="copy-calibrated"]').click();
              row('c1').value = '2100';
              row('c1').dispatchEvent(new Event('input', {bubbles:true}));
              copy();
              if (row('c1').value !== '2100' || row('c4').value !== '21:56' || row('c6').value !== '22:18') return false;
              row('c1').value = '';
              copy();
              if (document.activeElement !== row('c3') || row('c2').value !== '21:44' || row('c1').value !== '21:36') return false;
              row('c2').value = '2144';
              row('c2').dispatchEvent(new KeyboardEvent('keydown', {key:'Enter', bubbles:true}));
              return document.activeElement === row('c3') && !row('c3').value && row('c5').value === '22:18'
                && !document.querySelector('[data-claim=callProof]').value && !document.querySelector('[data-claim=liftProof]').value && !row('c4').disabled
                && document.querySelector('.tl-tools details').textContent.includes('持续按住下行键')
                && document.querySelector('.dispatch-receipt').textContent.includes('空白');
            })()""")
            check("13a_only_calibrated_rows_keep_draft_focus_and_open_sources", copy_prior)

            await cdp.send("Emulation.setDeviceMetricsOverride", {"width":390, "height":844, "deviceScaleFactor":1, "mobile":True})
            await asyncio.sleep(0.25)
            mobile_cal = await cdp.js("""(() => {
              const panel = document.getElementById('paneABody');
              const details = panel.querySelector('.tl-tools details');
              details.open = true;
              const targets = [...panel.querySelectorAll('[data-tl-kst], [data-claim], .tl-tools summary, [data-role="copy-calibrated"]')];
              return targets.length === 10 && targets.every(el=>el.getBoundingClientRect().height >= 44)
                && details.scrollWidth <= details.clientWidth + 1 && !/共犯结构|CO_CONSPIRACY/.test(panel.textContent);
            })()""")
            check("13a2_mobile_touch_and_appendix_no_crew_spoiler", mobile_cal)
            await cdp.send("Emulation.setDeviceMetricsOverride", {"width":1440, "height":900, "deviceScaleFactor":1, "mobile":False})
            await asyncio.sleep(0.25)
            # 13b. Full + wire dispatch is blocked until co-conspirator timeline & wire citations pass
            gate_block = await cdp.js("""(() => {
              document.querySelector('[data-toggle="wire"]').click();
              document.querySelector('[data-role="exec-dispatch"]').click();
              return document.getElementById('paneABody').textContent.includes('外电发稿拦截') && !document.querySelector('[data-doc="endingView"]');
            })()""")
            check("13b_full_wire_blocked_until_new_gates_pass", gate_block)

            # A reader may assemble the wire before correcting the clocks.
            wire_first = await cdp.js("""(() => {
              const previous = JSON.parse(JSON.stringify(state));
              state.wireAttempts = 1;
              for (const [s,c] of [['equity','raw_equity'],['murder17f','raw_pwr'],['lockdownB2','raw_session']]) {
                document.querySelector(`[data-wc-pick="${s}"]`).click();
                document.querySelector(`[data-wc-set="${s}:${c}"]`).click();
              }
              document.querySelector('[data-role="verify-wire"]').click();
              const msg = document.getElementById('statusMsg').textContent;
              const partial = state.unlocked.wireVerified && !state.unlocked.timelineVerified &&
                msg.includes('还需核验时序与分工') && !msg.includes('可全链公开发稿');
              document.querySelector('[data-role="exec-dispatch"]').click();
              const blocked = !state.ending && state.dispatchErr.includes('时序与分工核验');
              state = previous; saveState(); renderAll();
              return {partial, blocked};
            })()""")
            check("13b2_wire_before_timeline_keeps_dispatch_blocked", all(wire_first.values()), str(wire_first))

            # 13c. Zero-teaching KST timebase calibration: unconverted clock -> wrong occurrence despite count=2 -> simultaneous evidence
            tl_slow = await cdp.js("""(() => {
              const setVal = (sel, v) => { const el = document.querySelector(sel); el.value = v; el.dispatchEvent(new Event('input', {bubbles:true})); };
              const ans = { c1:'21:36', c2:'21:44', c3:'21:54', c4:'21:56', c5:'22:18', c6:'22:18' };
              for (const [k, v] of Object.entries(ans)) setVal(`[data-tl-kst="${k}"]`, v);
              setVal('[data-tl-kst="c1"]', '21:25');
              setVal('[data-claim=callProof]', 'voice'); setVal('[data-claim=liftProof]', 'hold');
              document.querySelector('[data-role="verify-timeline"]').click();
              const errTxt = document.querySelector('[data-role="verify-timeline"]').parentElement.previousElementSibling.textContent;
              const sourceOk = TIMELINE_RECORDS.map(r => r.clock).join('|') === '设备本地|KT 局端|设备本地|设备本地|KT 局端|设备本地'
                && [...document.querySelectorAll('.tl-clock')].map(n => n.textContent).join('|') === '设备本地|KT 局端|设备本地|设备本地|KT 局端|设备本地';
              return sourceOk && errTxt.includes('ELEV_C_PLC.log') && errTxt.includes('时钟源') && !errTxt.includes('11');
            })()""")
            tl_solo = await cdp.js("""(() => {
              const setVal = (sel, v) => { const el = document.querySelector(sel); el.value = v; el.dispatchEvent(new Event('input', {bubbles:true})); };
              setVal('[data-tl-kst="c1"]', '21:36');
              state.timelineCrew='2'; setVal('[data-claim=liftProof]', 'key');
              document.querySelector('[data-role="verify-timeline"]').click();
              return !state.unlocked.timelineVerified && document.getElementById('paneABody').textContent.includes('桌机录音和机电班交接簿');
            })()""")
            seconds = await cdp.js("""(() => {
              const set = (e,v) => { e.value=v; e.dispatchEvent(new Event('input', {bubbles:true})); };
              set(document.querySelector('[data-claim=liftProof]'),'hold');
              const times = Object.entries(state.timelineKst);
              const withSeconds = suffix => Object.fromEntries(times.map(([k,v])=>[k,v + suffix]));
              const draft = { ...state, timelineCrew:'2', unlocked:{...state.unlocked, timelineVerified:true} };
              const load = suffix => hydrate({...draft, timelineKst:withSeconds(suffix)}).unlocked.timelineVerified;
              const saved = load(':00') && load(':59') && load('') && !load(':60') && !load(':99') && !load(':599');
              for (const [k,v] of times) set(document.querySelector(`[data-tl-kst="${k}"]`), v + ':99');
              document.querySelector('[data-role="verify-timeline"]').click();
              const rejected = !state.unlocked.timelineVerified && state.timelineErr.includes('00–59');
              for (const [k,v] of times) set(document.querySelector(`[data-tl-kst="${k}"]`), v + ':59');
              return {saved, rejected};
            })()""")
            check("13c1_seconds_validated_on_submit_and_restore", all(seconds.values()), str(seconds))
            tl_pass = await cdp.js("""(() => {
              const el = document.querySelector('[data-claim=liftProof]'); el.value = 'hold'; el.dispatchEvent(new Event('input', {bubbles:true}));
              document.querySelector('[data-role="verify-timeline"]').click();
              return document.getElementById('paneABody').textContent.includes('✓ 已校准封存');
            })()""")
            check("13c_coconspirator_timeline_slowclock_wrong_pair_reject_simultaneous_pass", tl_slow and tl_solo and tl_pass, f"slow={tl_slow}, solo={tl_solo}, pass={tl_pass}")

            # 13d. Wire citations: 1994 press clipping & single-row access log rejected -> raw records pass
            wc_news = await cdp.js("""(() => {
              document.querySelector('[data-wc-pick="equity"]').click();
              document.querySelector('[data-wc-set="equity:news_94"]').click();
              document.querySelector('[data-wc-pick="murder17f"]').click();
              document.querySelector('[data-wc-set="murder17f:raw_pwr"]').click();
              document.querySelector('[data-wc-pick="lockdownB2"]').click();
              document.querySelector('[data-wc-set="lockdownB2:raw_session"]').click();
              document.querySelector('[data-role="verify-wire"]').click();
              return document.getElementById('paneABody').textContent.includes('缺少逐名股东的持股比例');
            })()""")
            wc_acc = await cdp.js("""(() => {
              document.querySelector('[data-wc-pick="equity"]').click();
              document.querySelector('[data-wc-set="equity:raw_equity"]').click();
              document.querySelector('[data-wc-pick="murder17f"]').click();
              document.querySelector('[data-wc-set="murder17f:acc_17f"]').click();
              document.querySelector('[data-role="verify-wire"]').click();
              return document.getElementById('paneABody').textContent.includes('缺少 22:15 前后 380V 馈线载荷消失');
            })()""")
            wc_pass = await cdp.js("""(() => {
              for (const [s, c] of [['equity','raw_equity'],['murder17f','raw_pwr'],['lockdownB2','raw_session']]) {
                document.querySelector(`[data-wc-pick="${s}"]`)?.click();
                document.querySelector(`[data-wc-set="${s}:${c}"]`)?.click();
              }
              document.querySelector('[data-role="verify-wire"]').click();
              return document.getElementById('paneABody').textContent.includes('外电片段已签发');
            })()""")
            check("13d_wire_citations_hearsay_reject_raw_pass", wc_news and wc_acc and wc_pass, f"news={wc_news}, acc={wc_acc}, pass={wc_pass}")

            end_b = await cdp.js("""(() => {
              document.querySelector('[data-role="exec-dispatch"]').click();
              const warned = document.getElementById('paneABody').textContent.includes('二次确认')
                && document.getElementById('paneABody').textContent.includes('可能因失温遇难')
                && !document.getElementById('paneABody').textContent.includes('进入结局 B')
                && state.ending === null && !document.querySelector('[data-doc="endingView"]');
              document.querySelector('[data-role="exec-dispatch"]').click();
              document.getElementById('btnCutClose').click();
              const text = document.getElementById('paneABody').textContent;
              return warned && text.includes('《烧毁的 12M》') && text.includes('05:58') && !text.includes('05:44 消防破拆');
            })()""")
            check("14_act4_ending_B_burn_12m", end_b)
            end_a = await cdp.js("""(() => {
              document.querySelector('[data-role="back-dispatch"]').click();
              document.querySelector('[data-scope="seo_only"]').click();
              document.querySelector('[data-toggle="fire"]').click();
              document.querySelector('[data-role="exec-dispatch"]').click();
              document.getElementById('btnCutClose').click();
              const txt = document.getElementById('paneABody').textContent;
              const isA = txt.includes('《替罪羊的坠落》') && txt.includes('05:48') && !txt.includes('05:58 全链报道发出')
                && txt.includes('结局 C《未归档》')
                && !txt.includes('真结局');
              return { ok: isA, pane: document.getElementById('paneAPath').textContent, hasTitle: txt.includes('《替罪羊的坠落》'), hasUnarchC: txt.includes('结局 C《未归档》'), hasTrue: txt.includes('真结局'), head: txt.slice(0, 200) };
            })()""")
            check("15_act4_ending_A_scapegoat", end_a["ok"], "" if end_a["ok"] else str(end_a))
            end_c_png = await cdp.js("""(() => {
              document.querySelector('[data-role="back-dispatch"]').click();
              document.querySelector('[data-scope="full"]').click();
              document.querySelector('[data-role="exec-dispatch"]').click();
              document.getElementById('btnCutClose').click();
              const isC = document.getElementById('paneABody').textContent.includes('《海面天亮》')
                && document.getElementById('paneABody').textContent.includes('坠落所致损伤形成于死后')
                && !document.getElementById('paneABody').textContent.includes('21:42 在 12M 遇害')
                && document.getElementById('paneABody').textContent.includes('2002 年 8 月 27 日 24:00')
                && document.getElementById('paneABody').textContent.includes('本次核查附记')
                && document.getElementById('paneABody').textContent.includes('7749 去向一次查清')
                && document.getElementById('paneABody').textContent.includes('1982–1997 涉案时间线核对表');
              document.querySelector('[data-role="export-png"]').click();
              const img = document.querySelector('[data-role="png-preview"] img');
              return isC && !!img && img.src.startsWith('data:image/png;base64,') && img.src.length > 5000;
            })()""")
            check("16_act4_true_ending_C_and_png_card", end_c_png)
            check("16b_all_3_ending_badges_collected", await cdp.js("document.querySelectorAll('.end-badge.got').length === 3"))

            # 16c. Qiming-inspired UX: Bobby maint_log discovery, strict mode (no synonyms, L3 hint locked), landscape modal cap, reset stops audio
            maint_hidden = await cdp.js("!document.querySelector('[data-doc=\"maint_log\"]')")
            maint_found = await cdp.js("""(() => {
              document.getElementById('findInput').value = 'Bobby';
              document.getElementById('findForm').dispatchEvent(new Event('submit', {cancelable: true}));
              const item = document.querySelector('[data-doc="maint_log"]');
              if (!item) return false;
              item.click();
              return document.getElementById('paneABody').textContent.includes('管理员：Bobby');
            })()""")
            strict_ok = await cdp.js("""(() => {
              const find = (q) => {
                document.getElementById('findInput').value = q;
                document.getElementById('findForm').dispatchEvent(new Event('submit', {cancelable: true}));
                return document.getElementById('statusMsg').textContent;
              };
              const stdMsg = find('快慢');
              document.getElementById('btnStrict').click();
              const strictMsg = find('快慢');
              const noSyn = stdMsg.includes('已扩展同义概念') && !strictMsg.includes('已扩展同义概念') && document.getElementById('paneABody').textContent.includes('未找到');
              document.getElementById('btnHint').click();
              document.getElementById('btnHintNext').click();
              const capped = document.getElementById('btnHintNext').disabled && document.getElementById('hintStage').textContent.includes('严格核查');
              document.getElementById('btnHintClose').click();
              const labelOk = document.getElementById('btnStrict').textContent.includes('严格');
              document.getElementById('btnStrict').click();
              return noSyn && capped && labelOk;
            })()""")
            await cdp.send("Emulation.setDeviceMetricsOverride", {"width": 844, "height": 390, "deviceScaleFactor": 1, "mobile": True})
            await asyncio.sleep(0.1)
            land_ok = await cdp.js("""(() => {
              document.getElementById('btnSave').click();
              const r = document.getElementById('saveModal').querySelector('.modal-box').getBoundingClientRect();
              document.querySelector('[data-close="saveModal"]').click();
              return r.height <= window.innerHeight * 0.93 && r.top >= 0;
            })()""")
            await cdp.send("Emulation.setDeviceMetricsOverride", {"width": 1440, "height": 900, "deviceScaleFactor": 1, "mobile": False})
            reset_audio = await cdp.js("""(() => {
              document.getElementById('btnReset').click();
              document.getElementById('btnResetYes').click();
              const vidsPaused = [...document.querySelectorAll('video')].every(v => v.paused);
              return vidsPaused && !document.getElementById('cutsceneModal').classList.contains('open') && document.getElementById('paneABody').textContent.length > 0;
            })()""")
            check("16c_qiming_strict_maintlog_landscape_modal_reset_audio", maint_hidden and maint_found and strict_ok and land_ok and reset_audio,
                  f"maint={maint_hidden}/{maint_found}, strict={strict_ok}, land={land_ok}, audio={reset_audio}")

            # 17. Standalone work: kang94 1994 tape note is directly available in \\00_INBOX without any Part 1 save
            p1_ok = await cdp.js("""(() => {
              localStorage.removeItem('ohae_case_act1_2_v3_save');
              const item = document.querySelector('[data-doc="kang94"]');
              if (!item) return false;
              item.click();
              const t = document.getElementById('paneABody').textContent;
              return t.includes('离职独白磁带') && t.includes('天窗外侧的铁扣') && t.includes('烟盒') && t.includes('8804')
                && !t.includes('阁楼的钥匙') && !t.includes('具泰成') && !t.includes('采访磁带转写');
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
              document.getElementById('importBox').value = 'A'.repeat(2 * 1024 * 1024 + 1);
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

            # 21b. Mobile (390px) dual-pane compare tabs (Qiming/Part1 parity)
            await cdp.send("Emulation.setDeviceMetricsOverride", {"width": 390, "height": 844, "deviceScaleFactor": 1, "mobile": True})
            await asyncio.sleep(0.15)
            mob_tabs = await cdp.js("""(() => {
              document.querySelector('[data-doc="js02"]').click();
              document.getElementById('btnPinRight').click();
              const tabsVisible = !document.getElementById('mobilePaneTabs').hidden;
              const bShownFirst = document.getElementById('stagePanes').classList.contains('mobile-show-b')
                && getComputedStyle(document.getElementById('paneB')).display !== 'none'
                && getComputedStyle(document.getElementById('paneA')).display === 'none';
              document.getElementById('mptTabA').click();
              const aShown = !document.getElementById('stagePanes').classList.contains('mobile-show-b')
                && getComputedStyle(document.getElementById('paneA')).display !== 'none';
              document.getElementById('mptTabB').click();
              const bShownAgain = document.getElementById('stagePanes').classList.contains('mobile-show-b');
              document.getElementById('mptSwap').click();
              const swappedOk = document.getElementById('paneAPath').textContent.includes('js01') || document.getElementById('mptTabA').textContent.length > 4;
              document.getElementById('btnCloseB').click();
              const closed = document.getElementById('mobilePaneTabs').hidden;
              return { tabsVisible, bShownFirst, aShown, bShownAgain, swappedOk, closed };
            })()""")
            check("21b_mobile_dual_pane_compare_tabs", all(mob_tabs.values()), str(mob_tabs))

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
                unlocked: { eastSynced: true, mounted12M: true, act1Sealed: true, act2Verified: true, act2Sealed: true, b2Solved: true },
                clips: [{ id: 'pwr_4', src: 'PWR_380V_RF.csv', text: '22:15:00 LOAD_DROP' }],
                conclusionText: '17F 坠亡系共犯盗卡并借吊篮伪造的密室自杀',
                seal1DeathTime: '21:42', seal1SwipeTime: '21:56',
                conclusionAct2: '济世大厦地皮与政治庇护均来自五海十二亿黑金',
                seal2Amount: '12.00', seal2Platform: 'LIGHTHOUSE-HK',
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
              const pinnedNotesEmpty = saved2.boardCards.filter(c => ['js09', 'js10', 'js11'].includes(c.docId)).every(c => c.note === '');
              document.getElementById('btnBoard').click();
              document.getElementById('btnAddOpenCard').click();
              const pickLast = () => { const cs = document.querySelectorAll('.b-card'); return cs[cs.length - 1]; };
              const inp = pickLast().querySelector('.b-title-input');
              inp.value = '19F 无刷卡如何运尸？'; inp.dispatchEvent(new Event('input', { bubbles: true }));
              const ta = pickLast().querySelector('.b-note');
              ta.value = '19F 墙内副控箱可绕过天台门禁'; ta.dispatchEvent(new Event('input', { bubbles: true }));
              const lastIdx = document.querySelectorAll('[data-cstatus]').length - 1;
              document.querySelectorAll('[data-cstatus]')[lastIdx].click();
              document.querySelectorAll('[data-cstatus]')[lastIdx].click();
              document.getElementById('btnExportBoard').click();
              const cVal = document.getElementById('conclusionAct3Box')?.value || '';
              return { dedup, pinnedAll, pinnedNotesEmpty, cVal };
            })()""")
            check("23_f4_dedupe_pin_empty_notes_and_export_player_note_only", f4_ok["dedup"] and f4_ok["pinnedAll"] and f4_ok["pinnedNotesEmpty"] and "19F 无刷卡如何运尸？" in f4_ok["cVal"] and "19F 墙内副控箱可绕过天台门禁" in f4_ok["cVal"] and "JS-1986-ARC-07" not in f4_ok["cVal"], str(f4_ok))

            # 23a. F4 link tag layer stays above occluding card (elementFromPoint) + bottom strip edit & delete
            f4_occ = await cdp.js("""(() => {
              document.getElementById('btnBoard').click();
              const st = JSON.parse(localStorage.getItem('jise_net_v32_full_v6'));
              const cs = st.boardCards;
              if (cs.length < 3) return { ok: false, reason: 'need >=3 cards' };
              const mx = (cs[0].x + 107 + cs[1].x + 107) / 2, my = (cs[0].y + 52 + cs[1].y + 52) / 2;
              const mod = JSON.parse(JSON.stringify(st));
              mod.boardCards[2].x = Math.max(0, mx - 100);
              mod.boardCards[2].y = Math.max(0, my - 40);
              mod.boardLinks = [{ id: 'lk_occ', from: cs[0].id, to: cs[1].id, kind: 'conflict', label: '互证关联' }];
              document.getElementById('btnSave').click();
              document.getElementById('importBox').value = btoa(unescape(encodeURIComponent(JSON.stringify(mod))));
              document.getElementById('btnImportSave').click();
              const stage = document.getElementById('boardStage');
              stage.scrollLeft = Math.max(0, mx - 300); stage.scrollTop = Math.max(0, my - 150);
              const sr = document.getElementById('boardCanvas').getBoundingClientRect();
              const hit = document.elementFromPoint(sr.left + mx, sr.top + my);
              const hitTag = Boolean(hit && hit.closest('[data-link-id="lk_occ"]'));
              const tagsZ = Number(getComputedStyle(document.querySelector('.board-svg-tags')).zIndex);
              const cardZ = Number(getComputedStyle(document.querySelector('.b-card')).zIndex);
              document.querySelector('[data-link-id="lk_occ"]').dispatchEvent(new MouseEvent('click', { bubbles: true }));
              const editOpened = Boolean(document.getElementById('boardLinkLabelInput'));
              if (editOpened) {
                document.getElementById('boardLinkLabelInput').value = '时间冲突';
                document.getElementById('btnSaveLinkLabel').click();
              }
              const afterEdit = JSON.parse(localStorage.getItem('jise_net_v32_full_v6')).boardLinks[0]?.label;
              document.querySelector('[data-link-jump="lk_occ"]')?.click();
              const stripOpened = Boolean(document.getElementById('boardLinkLabelInput'));
              document.getElementById('btnDeleteLink')?.click();
              const deleted = JSON.parse(localStorage.getItem('jise_net_v32_full_v6')).boardLinks.length === 0;
              return { ok: tagsZ > cardZ && hitTag && editOpened && afterEdit === '时间冲突' && stripOpened && deleted, tagsZ, cardZ, hitTag, editOpened, afterEdit, stripOpened, deleted };
            })()""")
            check("23a_f4_occluded_link_tag_hit_test_and_strip_edit", f4_occ["ok"], str(f4_occ))

            # 23b. F4 custom card title & note XSS escaping
            f4_xss = await cdp.js("""(() => {
              window.__XSS = 0;
              document.getElementById('btnBoard').click();
              document.getElementById('btnAddOpenCard').click();
              const pickLast = () => { const cs = document.querySelectorAll('.b-card'); return cs[cs.length - 1]; };
              const inp = pickLast().querySelector('.b-title-input');
              inp.value = '<img src=x onerror=window.__XSS=11>';
              inp.dispatchEvent(new Event('input', { bubbles: true }));
              const ta = pickLast().querySelector('.b-note');
              ta.value = '<script>window.__XSS=12</script>';
              ta.dispatchEvent(new Event('input', { bubbles: true }));
              document.getElementById('btnBoard').click();
              const card = pickLast();
              const titleInp = card.querySelector('.b-title-input');
              const noteTa = card.querySelector('.b-note');
              return window.__XSS === 0
                && !!titleInp && !!noteTa
                && titleInp.value === '<img src=x onerror=window.__XSS=11>'
                && noteTa.value === '<script>window.__XSS=12</script>'
                && !card.querySelector('img')
                && !card.querySelector('script');
            })()""")
            check("23b_f4_custom_card_title_note_xss_escaped", f4_xss)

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

            # 24b. Esc closes only topmost overlay, cutscene Esc clears video, titlebar [x] closes dialog
            overlay_ok = await cdp.js("""(() => {
              // Open cutscene via Act 1 seal flow simulation: use dispatch or directly click through save + hint
              document.getElementById('btnHint').click();
              document.getElementById('btnSave').click();
              // Both hintModal and saveModal open; Esc must close ONLY saveModal (topmost)
              document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
              const afterEsc1 = !document.getElementById('saveModal').classList.contains('open') && document.getElementById('hintModal').classList.contains('open');
              document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
              const afterEsc2 = !document.getElementById('hintModal').classList.contains('open');
              // Titlebar [x] close binding
              document.getElementById('btnSave').click();
              document.querySelector('#saveModal .dlg-x[data-close="saveModal"]').click();
              const xSave = !document.getElementById('saveModal').classList.contains('open');
              document.getElementById('btnReset').click();
              document.querySelector('#resetModal .dlg-x[data-close="resetModal"]').click();
              const xReset = !document.getElementById('resetModal').classList.contains('open');
              // Cutscene video Esc clears #cutMedia
              document.getElementById('btnCutClose').click();
              const cut = document.getElementById('cutsceneModal');
              cut.classList.add('open');
              document.getElementById('cutMedia').innerHTML = '<video class="cut-vid" src="data:video/mp4;base64,AAAA" autoplay loop></video>';
              document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
              const cutEsc = !cut.classList.contains('open') && document.getElementById('cutMedia').innerHTML === '';
              return afterEsc1 && afterEsc2 && xSave && xReset && cutEsc;
            })()""")
            check("24b_esc_topmost_only_cutscene_video_cleared_and_titlebar_x_close", overlay_ok)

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
                && tNote.includes('21:43:12') && !tNote.includes('21:54') && !tDos.includes('204248')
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
            check("25e_no_cross_save_autodetect_and_p1_import_rejected", (not auto_p1_ok) and await cdp.js("(() => { document.getElementById('btnSave').click(); document.getElementById('importBox').value = btoa(JSON.stringify({unlocked:{oh033:true},achievedEnding:'C'})); document.getElementById('btnImportSave').click(); const err = document.getElementById('saveErr').textContent; document.getElementById('btnCloseSave').click(); return err.includes('各部作品存档独立'); })()"))

            # 25g. Part 1 (vaultInput/summaryForm) & Part 3 (interlockSlots/briefcaseChecks) explicit independence notice
            cross_msg_ok = await cdp.js("""(() => {
              const tryImport = (obj) => {
                document.getElementById('btnSave').click();
                document.getElementById('importBox').value = btoa(unescape(encodeURIComponent(JSON.stringify(obj))));
                document.getElementById('btnImportSave').click();
                const err = document.getElementById('saveErr').textContent;
                document.getElementById('btnCloseSave').click();
                return err === '各部作品存档独立，此处仅支持本部《济世大厦》存档码。';
              };
              const p1 = tryImport({ wuhai_part1: true, unlocked: { oh033: true }, vaultInput: '051401', summaryForm: { q1a: 'doc07' } });
              const p3 = tryImport({ guihai: true, node: 4, interlockSlots: { g1_s1: 'tok' }, briefcaseChecks: { el1: ['a'] } });
              return p1 && p3;
            })()""")
            check("25g_part1_and_part3_save_codes_explicit_independence_notice", cross_msg_ok)

            # 25h. Synonyms tolerate technical terms only; never translate person names or conclusory labels
            syn_hardcore_ok = await cdp.js("""(() => {
              const raw = btoa(unescape(encodeURIComponent(JSON.stringify({
                unlocked: { eastSynced: true, mounted12M: true, act1Sealed: true, act2Verified: true, act2Sealed: true },
                clips: [{ id: 'pwr_4', src: 'PWR_380V_RF.csv', text: '22:15:00 LOAD_DROP' }],
                conclusionText: '17F 坠亡系共犯盗卡并借吊篮伪造的密室自杀',
                seal1DeathTime: '21:42', seal1SwipeTime: '21:56',
                conclusionAct2: '济世大厦地皮与政治庇护均来自五海十二亿黑金',
                seal2Amount: '12.00', seal2Platform: 'LIGHTHOUSE-HK'
              }))));
              document.getElementById('btnSave').click();
              document.getElementById('importBox').value = raw;
              document.getElementById('btnImportSave').click();
              const search = (q) => {
                document.getElementById('findInput').value = q;
                document.getElementById('findForm').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
                return document.getElementById('paneABody').textContent;
              };
              const rName = search('郑秀妍');
              const noNameTranslate = rName.includes('REGISTRY_NAME_90.doc') && !rName.includes('CARBON_BLUE_87.raw');
              const rObj = search('茶罐');
              const noObjTranslate = rObj.includes('CARBON_BLUE_87.raw') && !rObj.includes('NET_SESSION_0241.log');
              const rTech = search('时差');
              const techKept = rTech.includes('ACCESS_EAST.log');
              return noNameTranslate && noObjTranslate && techKept;
            })()""")
            check("25h_synonyms_no_person_name_or_conclusion_translation", syn_hardcore_ok)

            # 25f. Verify darkroom lightbox filters, eye-care mode & permanent ending archive survives reset
            ux4_ok = await cdp.js("""(() => {
              document.querySelector('[data-doc="js04"]').click();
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

            # 29. Multi-file entry uses external css/js and real asset files (no Base64 single-file media)
            mf_ok = await cdp.js("""(() => {
              const cssOk = [...document.styleSheets].some(s => (s.href || '').endsWith('/css/style.css?v=3.9.8'));
              const jsOk = [...document.scripts].some(s => (s.src || '').endsWith('/js/01-constants-data.js?v=3.9.8'))
                && [...document.scripts].some(s => (s.src || '').endsWith('/js/10-boot.js?v=3.9.8'));
              const docImgs = [...document.querySelectorAll('#paneABody img')];
              const realImgs = docImgs.length >= 1 && docImgs.every(i => (i.getAttribute('src') || '').startsWith('assets/images/') && !i.src.startsWith('data:') && i.complete && i.naturalWidth > 0);
              const noDataMedia = !document.documentElement.innerHTML.includes('data:image/jpeg;base64');
              return cssOk && jsOk && realImgs && noDataMedia && document.getElementById('paneABody').textContent.includes('牛皮纸箱里的便签');
            })()""")
            check("29_multifile_external_css_js_and_real_assets", mf_ok)

            # 30. Part 2 independent audit archive: persists across current-run reset & PLC bracket tolerance & zero cross-part writes
            p2_audit = await cdp.js("""(() => {
              localStorage.setItem('ohae_case_ending_archive_v1', '{"A":true}');
              localStorage.setItem('guihai_desk_2002_ending_archive_v1', '{"B":true}');
              state.seen.kang94 = true; recordPart2Note('kang94_read'); recordPart2Note('b2_first'); saveState();
              document.getElementById('btnReset').click();
              document.getElementById('btnResetYes').click();
              document.getElementById('btnAudit').click();
              const t = document.getElementById('auditBody').textContent;
              const arch = JSON.parse(localStorage.getItem('jise_net_ending_archive_v1') || '{}');
              const ok = t.includes('[已录] 复核 1994 年旧档') && t.includes('[已录] B2 营救一次校验')
                && arch.notes.kang94_read === true && arch.notes.b2_first === true
                && localStorage.getItem('ohae_case_ending_archive_v1') === '{"A":true}'
                && localStorage.getItem('guihai_desk_2002_ending_archive_v1') === '{"B":true}';
              document.getElementById('btnAuditClose').click();
              localStorage.removeItem('ohae_case_ending_archive_v1');
              localStorage.removeItem('guihai_desk_2002_ending_archive_v1');
              return ok;
            })()""")
            check("30_part2_audit_persists_across_reset_independent", p2_audit)

            # 31. Mobile 390x844 real CDP touch-swipe scroll on long document (prevents flex min-height:auto clipping regression)
            await cdp.send("Emulation.setDeviceMetricsOverride", {"width": 390, "height": 844, "deviceScaleFactor": 2, "mobile": True, "screenWidth": 390, "screenHeight": 844})
            await cdp.send("Emulation.setTouchEmulationEnabled", {"enabled": True, "maxTouchPoints": 5})
            await cdp.send("Page.enable")
            await cdp.send("Page.reload", {"ignoreCache": True})
            await asyncio.sleep(0.8)
            geom = await cdp.js("""(() => {
              document.getElementById('btnSkipBoot')?.click();
              document.getElementById('btnBootEnter')?.click();
              openDoc('g_diary');
              const el = document.getElementById('paneABody');
              el.scrollTop = 0;
              const b = el.getBoundingClientRect();
              return { x: Math.round(b.left + b.width / 2), y0: Math.round(Math.min(b.bottom - 30, innerHeight - 80)), y1: Math.round(Math.max(b.top + 30, 80)), clientH: el.clientHeight, scrollH: el.scrollHeight, bottom: Math.round(b.bottom), vh: innerHeight };
            })()""")
            await cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": geom["x"], "y": geom["y0"]}]})
            for step in range(1, 9):
                yy = geom["y0"] + (geom["y1"] - geom["y0"]) * step / 8
                await cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": geom["x"], "y": yy}]})
                await asyncio.sleep(0.02)
            await cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
            await asyncio.sleep(0.35)
            after = await cdp.js("(() => { const el = document.getElementById('paneABody'); return { top: Math.round(el.scrollTop), bottom: Math.round(el.getBoundingClientRect().bottom), vh: innerHeight }; })()")
            touch_ok = geom["scrollH"] > geom["clientH"] + 50 and geom["bottom"] <= geom["vh"] + 2 and after["top"] > 40 and after["bottom"] <= after["vh"] + 2
            check("31_mobile_390px_long_doc_real_touch_swipe_scrolls", touch_ok, f"geom={geom}, after={after}")

            # 32. Mobile 390px sticky bottom action bar on long forms + dvh viewport (Qiming-style mobile UX)
            sticky_chk = await cdp.js("""(() => {
              openDoc('js07');
              const pb = document.getElementById('paneABody');
              pb.scrollTop = 0;
              const bar = pb.querySelector('.ascii-action');
              const cs = getComputedStyle(bar);
              const r0 = bar.getBoundingClientRect();
              pb.scrollTop = pb.scrollHeight;
              const r1 = bar.getBoundingClientRect();
              return { pos: cs.position, dvh: getComputedStyle(document.body).height, vh: innerHeight, r0Bottom: Math.round(r0.bottom), r1Top: Math.round(r1.top), r1Bottom: Math.round(r1.bottom) };
            })()""")
            sticky_ok = sticky_chk["pos"] == "sticky" and sticky_chk["r0Bottom"] <= sticky_chk["vh"] + 2 and sticky_chk["r1Bottom"] <= sticky_chk["vh"] + 2 and sticky_chk["r1Top"] >= 100
            check("32_mobile_390px_sticky_action_bar_visible_without_scrolling", sticky_ok, str(sticky_chk))

            # 33. Soft-keyboard height-only resize MUST NOT destroy focused inputs or dismiss typing (player video bug)
            await cdp.send("Page.reload", {"ignoreCache": True})
            await asyncio.sleep(0.8)
            await cdp.js("document.getElementById('btnBootEnter')?.click(); openDoc('dossier');")
            await asyncio.sleep(0.15)
            kb_step1 = await cdp.js("""(() => {
              const ta = document.getElementById('conclusionBox');
              ta.focus();
              window.__kbNode = ta;
              return document.activeElement === ta;
            })()""")
            await cdp.send("Emulation.setDeviceMetricsOverride", {"width": 390, "height": 500, "deviceScaleFactor": 2, "mobile": True, "screenWidth": 390, "screenHeight": 844})
            await asyncio.sleep(0.35)
            kb_step2 = await cdp.js("""(() => {
              const ta = document.getElementById('conclusionBox');
              const kept = document.activeElement === ta && ta === window.__kbNode && ta.isConnected;
              ta.value = '17F 坠亡系 12M 遇害后吊篮伪造'; ta.dispatchEvent(new Event('input', { bubbles: true }));
              document.getElementById('seal1DeathTime').focus();
              return kept;
            })()""")
            await cdp.send("Emulation.setDeviceMetricsOverride", {"width": 390, "height": 844, "deviceScaleFactor": 2, "mobile": True, "screenWidth": 390, "screenHeight": 844})
            await asyncio.sleep(0.35)
            kb_step3 = await cdp.js("""(() => {
              const inp = document.getElementById('seal1DeathTime');
              const kept = document.activeElement === inp;
              inp.value = '21：42'; inp.dispatchEvent(new Event('input', { bubbles: true }));
              document.getElementById('seal1SwipeTime').focus();
              document.getElementById('seal1SwipeTime').value = '21:56'; document.getElementById('seal1SwipeTime').dispatchEvent(new Event('input', { bubbles: true }));
              return { kept, conclusion: state.conclusionText, t1: state.seal1DeathTime, t2: state.seal1SwipeTime };
            })()""")
            check("33_soft_keyboard_resize_keeps_input_focus_and_dom", kb_step1 and kb_step2 and kb_step3["kept"] and kb_step3["conclusion"].startswith("17F"), f"{kb_step1}, {kb_step2}, {kb_step3}")

            # 34. Full 4-act playthrough at 390x844 WITH keyboard height resizes + full-width punctuation (12。00 / 21：42) + zero overflow on every screen
            await cdp.send("Page.reload", {"ignoreCache": True})
            await asyncio.sleep(0.8)
            mob_play = await cdp.js("""(async () => {
              const sleep = (ms) => new Promise(r => setTimeout(r, ms));
              const setV = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
              const ov = () => document.documentElement.scrollWidth > innerWidth + 1;
              const bad = [];
              document.getElementById('btnBootEnter').click(); await sleep(80);
              if (ov()) bad.push('boot');
              openDoc('js07'); await sleep(50);
              document.querySelector('[data-clk="5"]').click(); document.querySelector('[data-clk="5"]').click(); document.querySelector('[data-clk="1"]').click();
              document.querySelector('[data-role="apply-clk"]').click(); await sleep(50);
              openDoc('js10'); await sleep(50);
              document.querySelector('[data-elev-row="2"]').click();
              setV(document.querySelector('[data-plc-cmd]'), 'js－0412　12m');
              document.querySelector('[data-role="plc-form"]').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); await sleep(50);
              openDoc('js11'); await sleep(50);
              document.querySelector('.ascii-row[data-pidx="4"]').click(); await sleep(20);
              document.querySelector('[data-role="clip-pwr"]').click(); await sleep(50);
              if (ov()) { const w = []; for (const el of document.querySelectorAll('body *')) { const r = el.getBoundingClientRect(); if (r.right > innerWidth + 1 && r.width > 0 && getComputedStyle(el).position !== 'fixed' && !el.closest('.dir-pane') && !el.closest('.modal-bg')) w.push(el.tagName + '#' + el.id + '.' + el.className + ':' + Math.round(r.right) + '/' + Math.round(r.width)); } bad.push('act1:' + document.documentElement.scrollWidth + ':' + w.slice(0,5).join('|')); }
              openDoc('dossier'); await sleep(50);
              setV(document.getElementById('conclusionBox'), '17F 坠亡系 12M 遇害后经外墙吊篮伪造，380V 馈线载荷回升可证。');
              setV(document.getElementById('seal1DeathTime'), '21：42');
              setV(document.getElementById('seal1SwipeTime'), '21:56');
              setV(document.querySelector('[data-claim=pressOrder]'), 'print108');
              document.getElementById('btnSeal1').click(); await sleep(80); closeCutscene(); await sleep(50);
              if (ov()) bad.push('dossier1');
              openDoc('ledger'); await sleep(50);
              const rows = LEDGER_ROWS;
              for (let i = 0; i < rows.length; i++) {
                document.querySelector('[data-lidx="' + i + '"]').click();
                document.querySelector(rows[i].truth === 'NONE' ? '[data-set-tag=""]' : '[data-set-tag="' + rows[i].truth + '"]').click();
              }
              document.querySelector('[data-role="verify-ledger"]').click(); await sleep(60);
              if (ov()) bad.push('ledger');
              openDoc('dossier'); await sleep(50);
              setV(document.getElementById('conclusionAct2Box'), '12 亿经空壳过桥户穿透为 7.50 亿建楼与 4.50 亿离岸暗股。');
              setV(document.getElementById('seal2Amount'), '12。00');
              setV(document.getElementById('seal2Platform'), 'lighthouse-hk');
              setV(document.querySelector('[data-claim=signatory]'), '具泰成');
              setV(document.querySelector('[data-claim=shareRight]'), 'div15');
              document.getElementById('btnSeal2').click(); await sleep(80);
              document.getElementById('btnHijackClose').click(); await sleep(50);
              if (ov()) bad.push('dossier2');
              openDoc('b2tty'); await sleep(50);
              setV(document.querySelector('[data-b2="lockTime"]'), '02：41');
              setV(document.querySelector('[data-b2="lockBy"]'), '徐明泽');
              setV(document.querySelector('[data-b2="name"]'), '崔恩贞');
              setV(document.querySelector('[data-b2="door"]'), 'b2-204');
              setV(document.querySelector('[data-b2="code"]'), '204248');
              document.querySelector('[data-role="b2-form"]').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); await sleep(80);
              closeCutscene(); await sleep(50);
              document.getElementById('revealFlash')?.click(); await sleep(50);
              if (ov()) bad.push('b2tty');
              openDoc('dossier'); await sleep(50);
              setV(document.getElementById('conclusionAct3Box'), '寄件人为崔恩贞（郑秀妍），02:41 假封锁系徐明泽冒签，被困 B2-204。');
              setV(document.getElementById('seal3Sender'), '崔恩贞');
              setV(document.getElementById('seal3Door'), '204');
              document.getElementById('btnSeal3').click(); await sleep(60);
              openDoc('dispatch'); await sleep(50);
              document.querySelector('[data-scope="full"]').click();
              document.querySelector('[data-toggle="wire"]').click();
              document.querySelector('[data-toggle="fire"]').click(); await sleep(40);
              const kst = { c1: '21:36', c2: '21:44', c3: '21:54', c4: '21:56', c5: '22:18', c6: '22:18' };
              for (const k of Object.keys(kst)) setV(document.querySelector('[data-tl-kst="' + k + '"]'), kst[k]);
              setV(document.querySelector('[data-claim=callProof]'), 'voice'); setV(document.querySelector('[data-claim=liftProof]'), 'hold');
              document.querySelector('[data-role="verify-timeline"]').click(); await sleep(50);
              for (const p of [['equity','raw_equity'], ['murder17f','raw_pwr'], ['lockdownB2','raw_session']]) {
                document.querySelector('[data-wc-pick="' + p[0] + '"]').click();
                document.querySelector('[data-wc-set="' + p[0] + ':' + p[1] + '"]').click();
              }
              document.querySelector('[data-role="verify-wire"]').click(); await sleep(50);
              if (ov()) bad.push('dispatch');
              document.querySelector('[data-role="exec-dispatch"]').click(); await sleep(100);
              closeCutscene(); await sleep(60);
              if (ov()) bad.push('ending');
              return { ending: state.ending, bad, overflowNow: ov() };
            })()""")
            check("34_full_playthrough_390px_with_mobile_keyboards_and_zero_overflow", mob_play["ending"] == "C" and not mob_play["bad"] and not mob_play["overflowNow"], str(mob_play))

            # 35. Mobile directory drawer, dual-pane tabs keep inputs, modals & 360x800 narrow viewport zero overflow
            await cdp.js("localStorage.clear()")
            await cdp.send("Page.reload", {"ignoreCache": True})
            await asyncio.sleep(0.8)
            mob_misc = await cdp.js("""(async () => {
              const sleep = (ms) => new Promise(r => setTimeout(r, ms));
              document.getElementById('btnBootEnter').click(); await sleep(60);
              // Drawer
              document.getElementById('btnMobDir').click(); await sleep(40);
              const drawerOpened = document.querySelector('.dir-pane').classList.contains('open');
              document.querySelector('.dir-pane [data-doc="js01"]').click(); await sleep(50);
              const drawerClosed = !document.querySelector('.dir-pane').classList.contains('open') && state.paneA === 'js01';
              // Dual-pane tabs keep input draft
              openDoc('dossier'); await sleep(40);
              const ta = document.getElementById('conclusionBox');
              ta.value = '手机草稿保留测试'; ta.dispatchEvent(new Event('input', { bubbles: true }));
              state.paneB = 'js01'; state.splitOpen = true; renderPanes(); await sleep(40);
              const tabsVisible = !document.getElementById('mobilePaneTabs').hidden;
              document.getElementById('mptTabB').click(); await sleep(40);
              const onB = document.getElementById('stagePanes').classList.contains('mobile-show-b');
              document.getElementById('mptTabA').click(); await sleep(40);
              const draftKept = document.getElementById('conclusionBox').value === '手机草稿保留测试';
              // Modals zero overflow
              const ov = () => document.documentElement.scrollWidth > innerWidth + 1;
              const bad = [];
              document.getElementById('btnSave').click(); await sleep(30); if (ov()) bad.push('save'); document.getElementById('btnCloseSave').click();
              document.getElementById('btnHint').click(); await sleep(30); if (ov()) bad.push('hint'); document.getElementById('btnHintClose').click();
              document.getElementById('btnAudit').click(); await sleep(30); if (ov()) bad.push('audit'); document.getElementById('btnAuditClose').click();
              openDoc('board'); await sleep(40); if (ov()) bad.push('board');
              return { drawerOpened, drawerClosed, tabsVisible, onB, draftKept, bad };
            })()""")
            check("35_mobile_390px_drawer_dual_tabs_and_modals_no_overflow", mob_misc["drawerOpened"] and mob_misc["drawerClosed"] and mob_misc["tabsVisible"] and mob_misc["onB"] and mob_misc["draftKept"] and not mob_misc["bad"], str(mob_misc))

            await cdp.send("Emulation.setDeviceMetricsOverride", {"width": 360, "height": 800, "deviceScaleFactor": 2, "mobile": True, "screenWidth": 360, "screenHeight": 800})
            await cdp.send("Page.reload", {"ignoreCache": True})
            await asyncio.sleep(0.8)
            ov360 = await cdp.js("""(() => {
              document.getElementById('btnBootEnter')?.click();
              const ov = () => document.documentElement.scrollWidth > innerWidth + 1;
              const bad = [];
              if (ov()) bad.push('boot');
              for (const id of ['dossier', 'js07', 'ledger', 'dispatch', 'board']) { try { openDoc(id); if (ov()) bad.push(id); } catch (e) {} }
              return { sw: document.documentElement.scrollWidth, iw: innerWidth, bad };
            })()""")
            check("36_mobile_360x800_narrow_android_zero_overflow", not ov360["bad"] and ov360["sw"] <= ov360["iw"] + 1, str(ov360))

            # 37. Mobile 390px input ergonomics: >=16px anti-zoom, no numeric inputmode blocking colon/letters, kbd-open releases sticky, drawer find auto-closes
            await cdp.send("Emulation.setFocusEmulationEnabled", {"enabled": True})
            await cdp.send("Emulation.setDeviceMetricsOverride", {"width": 390, "height": 844, "deviceScaleFactor": 2, "mobile": True, "screenWidth": 390, "screenHeight": 844})
            await cdp.send("Page.reload", {"ignoreCache": True})
            await asyncio.sleep(0.8)
            mob_inp = await cdp.js("""(async () => {
              const sleep = (ms) => new Promise(r => setTimeout(r, ms));
              document.getElementById('btnBootEnter')?.click(); await sleep(60);
              openDoc('dossier'); await sleep(40);
              const ta = document.getElementById('conclusionBox');
              const s1d = document.getElementById('seal1DeathTime');
              const s1s = document.getElementById('seal1SwipeTime');
              const fsOk = parseFloat(getComputedStyle(ta).fontSize) >= 16
                && parseFloat(getComputedStyle(s1d).fontSize) >= 16
                && parseFloat(getComputedStyle(s1s).fontSize) >= 16;
              const noNumColon = s1d.getAttribute('inputmode') !== 'numeric' && s1s.getAttribute('inputmode') !== 'numeric';
              // Plain 4-digit HHMM without colon should also pass Act 1 seal check
              const plain4Ok = hasAct1SealKeys({ seal1DeathTime: '2142', seal1SwipeTime: '2156' });
              // Focus triggers body.kbd-open and releases sticky .ascii-action; blur restores sticky
              s1d.focus(); await sleep(40);
              const kbdOn = document.body.classList.contains('kbd-open');
              const barWhileKbd = getComputedStyle(document.querySelector('#paneABody .ascii-action')).position;
              s1d.blur(); await sleep(180);
              const kbdOff = !document.body.classList.contains('kbd-open');
              const barAfterBlur = getComputedStyle(document.querySelector('#paneABody .ascii-action')).position;
              // Mobile drawer grep submit auto-closes drawer and blurs input
              document.getElementById('btnMobDir').click(); await sleep(40);
              const fi = document.getElementById('findInput');
              const fiFs = parseFloat(getComputedStyle(fi).fontSize);
              fi.focus(); fi.value = '吊篮';
              document.getElementById('findForm').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
              await sleep(60);
              const findDrawerClosed = !document.getElementById('dirPane').classList.contains('open') && state.paneA === 'find' && document.activeElement !== fi;
              return { fsOk, fiFs, noNumColon, plain4Ok, kbdOn, barWhileKbd, kbdOff, barAfterBlur, findDrawerClosed };
            })()""")
            check(
                "37_mobile_390px_input_font16_no_numeric_colon_block_kbd_sticky_and_drawer_find",
                mob_inp["fsOk"] and mob_inp["fiFs"] >= 16 and mob_inp["noNumColon"] and mob_inp["plain4Ok"]
                and mob_inp["kbdOn"] and mob_inp["barWhileKbd"] == "static"
                and mob_inp["kbdOff"] and mob_inp["barAfterBlur"] == "sticky"
                and mob_inp["findDrawerClosed"],
                str(mob_inp),
            )

            await cdp.send("Emulation.setDeviceMetricsOverride", {"width": 1440, "height": 900, "deviceScaleFactor": 1, "mobile": False})
            await cdp.send("Emulation.setTouchEmulationEnabled", {"enabled": False})

            # 38. Dossier guidance names exact 380V file/button & 12-row ledger, and modal-open suppresses background selection bar
            await cdp.send("Page.reload", {"ignoreCache": True})
            await asyncio.sleep(0.8)
            sel_guard = await cdp.js("""(async () => {
              const sleep = (ms) => new Promise(r => setTimeout(r, ms));
              document.getElementById('btnBootEnter')?.click(); await sleep(50);
              state.clips = [{ id: 'sel_1', src: 'JS01', text: '21:43:12' }]; saveState(); openDoc('dossier'); await sleep(50);
              const t1 = document.getElementById('paneABody').textContent;
              const early = !/20[.]50|22:15|LOAD_DROP|12M|PWR_380V_RF/.test(t1);
              state.unlocked.eastSynced = true; state.unlocked.mounted12M = true; renderAll();
              const mounted = document.getElementById('paneABody').textContent;
              const guideOk = early && mounted.includes('PWR_380V_RF.csv') && mounted.includes('摘录此采样点') && !/LOAD_DROP|22:15/.test(mounted);
              state.unlocked.eastSynced = true; state.unlocked.mounted12M = true; state.unlocked.act1Sealed = true;
              state.clips.push({ id: 'pwr_4', src: 'PWR', text: '22:15' }); saveState(); renderAll(); await sleep(50);
              const t2 = document.getElementById('paneABody').textContent;
              const ledgerGuideOk = t2.includes('全部 12 笔') && !t2.includes('完成 6 笔') && t2.includes('「正常业务」也要标明，只有「不另计入」可留空');
              // Normal selection in pane shows #selBar
              const sealed = document.querySelector('#paneABody .sealed-review');
              if (!sealed || sealed.open) throw Error('sealed review should start folded');
              sealed.querySelector('summary').click();
              const row = sealed.querySelector('.txt-line');
              row.scrollIntoView({block:'center'});
              const range = document.createRange(); range.selectNodeContents(row);
              const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range);
              document.dispatchEvent(new Event('selectionchange')); await sleep(220);
              const shownWithoutModal = document.getElementById('selBar').classList.contains('show');
              // Open hint modal -> same selection must NOT show background #selBar
              document.getElementById('btnHint').click(); await sleep(50);
              document.dispatchEvent(new Event('selectionchange')); await sleep(220);
              const hiddenWithModal = !document.getElementById('selBar').classList.contains('show');
              document.getElementById('btnHintClose').click(); await sleep(40);
              return { guideOk, ledgerGuideOk, shownWithoutModal, hiddenWithModal };
            })()""")
            check("38_dossier_guidance_and_modal_selection_bar_guard", sel_guard["guideOk"] and sel_guard["ledgerGuideOk"] and sel_guard["shownWithoutModal"] and sel_guard["hiddenWithModal"], str(sel_guard))

            # 39. Selection bar yields to native contextmenu (right-click) and copy (Ctrl+C)
            sel_yield = await cdp.js("""(async () => {
              const sleep = (ms) => new Promise(r => setTimeout(r, ms));
              openDoc('js01'); await sleep(50);
              const row = document.querySelector('#paneABody p') || document.getElementById('paneABody');
              const tn = row.firstChild && row.firstChild.nodeType === 3 ? row.firstChild : row;
              const range = document.createRange(); range.setStart(tn, 0); range.setEnd(tn, Math.min(12, tn.textContent.length));
              const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range);
              document.dispatchEvent(new Event('selectionchange')); await sleep(220);
              const bar = document.getElementById('selBar');
              const shown1 = bar.classList.contains('show');
              document.getElementById('paneABody').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })); await sleep(40);
              const hidCtx = !bar.classList.contains('show');
              document.dispatchEvent(new Event('selectionchange')); await sleep(220);
              const shown2 = bar.classList.contains('show');
              document.dispatchEvent(new Event('copy', { bubbles: true, cancelable: true })); await sleep(40);
              const hidCopy = !bar.classList.contains('show');
              sel.removeAllRanges();
              return { shown1, hidCtx, shown2, hidCopy };
            })()""")
            check("39_selection_bar_yields_to_contextmenu_and_copy", sel_yield["shown1"] and sel_yield["hidCtx"] and sel_yield["shown2"] and sel_yield["hidCopy"], str(sel_yield))

            # 40. v3.6.3 adversarial audit guards: audit spoiler mask, sealed 380V clip delete lock, F2 split toggle, non-pin workbench guard, deduped maint_log search, forged achievedEndings rejected
            adv_ok = await cdp.js("""(async () => {
              const sleep = (ms) => new Promise(r => setTimeout(r, ms));
              // Reset cleanly (including archive) to test opening audit modal has zero Act 2/3/4 spoiler
              document.getElementById('btnReset').click(); await sleep(30);
              document.getElementById('btnResetFull').click(); await sleep(40);
              document.getElementById('btnAudit').click(); await sleep(30);
              const auditOpenTxt = document.getElementById('auditBody').textContent;
              const noAuditSpoiler = !auditOpenTxt.includes('12.00 亿') && !auditOpenTxt.includes('B2 营救') && !auditOpenTxt.includes('六条设备') && auditOpenTxt.includes('尚未解开的留档');
              document.getElementById('btnAuditClose').click(); await sleep(30);

              // Forged achievedEndings in save import must NOT pollute local ending archive
              document.getElementById('btnSave').click(); await sleep(20);
              const fakeSave = { unlocked: { eastSynced: false }, achievedEndings: { A: true, B: true, C: true }, ending: 'C' };
              document.getElementById('importBox').value = btoa(unescape(encodeURIComponent(JSON.stringify(fakeSave))));
              document.getElementById('btnImportSave').click(); await sleep(40);
              const archAfterFake = JSON.parse(localStorage.getItem('jise_net_ending_archive_v1') || '{}');
              const noFakeBadge = !archAfterFake.A && !archAfterFake.B && !archAfterFake.C;

              // F2 toggles split pane outside unsynced js07; pinning dossier to right pane is blocked
              openDoc('js01'); await sleep(30);
              const splitBefore = state.splitOpen;
              document.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true })); await sleep(30);
              const f2Toggled = state.splitOpen !== splitBefore;
              openDoc('dossier'); await sleep(30);
              document.getElementById('btnPinRight').click(); await sleep(30);
              const dossierNotPinnedB = state.paneB !== 'dossier';

              // Sealed Act 1 locks pwr_4 clip from deletion
              state.unlocked.eastSynced = true; state.unlocked.mounted12M = true; state.unlocked.act1Sealed = true;
              state.clips = [{ id: 'pwr_4', src: 'PWR_380V_RF.csv', text: '22:15:00 LOAD_DROP' }, { id: 'sel_x', src: 'JS01', text: 'note' }];
              state.conclusionText = '17F 坠亡系 12M 遇害后由吊篮伪造';
              state.seal1DeathTime = '21:42'; state.seal1SwipeTime = '21:56';
              saveState(); renderAll(); await sleep(40);
              const delBtns = document.querySelectorAll('[data-del-clip]');
              const pwrLocked = delBtns.length === 1 && document.getElementById('paneABody').textContent.includes('[已封存]');

              // Searching Bobby returns maint_log exactly once
              document.getElementById('findInput').value = 'Bobby';
              document.getElementById('findForm').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
              await sleep(40);
              const maintHits = (state.findHits || []).filter(h => h.id === 'maint_log').length;
              return { noAuditSpoiler, noFakeBadge, f2Toggled, dossierNotPinnedB, pwrLocked, maintHits };
            })()""")
            check(
                "40_v363_adversarial_audit_guards",
                adv_ok["noAuditSpoiler"] and adv_ok["noFakeBadge"] and adv_ok["f2Toggled"]
                and adv_ok["dossierNotPinnedB"] and adv_ok["pwrLocked"] and adv_ok["maintHits"] == 1,
                str(adv_ok),
            )

            # 41. v3.7.0: optional freehand conclusions survive DAG hydration; clock sources stay explicit; Unicode punctuation is safe
            v370_ok = await cdp.js("""(() => {
              const hydrated = hydrate({
                unlocked: { eastSynced: true, mounted12M: true, act1Sealed: true, act2Verified: true, act2Sealed: true, b2Solved: true, act3Sealed: true },
                clips: [{ id: 'pwr_4', src: 'PWR_380V_RF.csv', text: '22:15:00 LOAD_DROP' }],
                conclusionText: '', conclusionAct2: '', conclusionAct3: '',
                seal1DeathTime: '21:42', seal1SwipeTime: '21:56',
                seal2Amount: '12.00', seal2Platform: 'LIGHTHOUSE-HK',
                b2Name: '郑秀妍', b2Door: '204', b2LockTime: '0241', b2LockBy: '徐明泽', b2Code: '204248',
                seal3Sender: '郑秀妍', seal3Door: 'B2-204'
              });
              const optionalDag = hydrated.unlocked.act1Sealed && hydrated.unlocked.act2Sealed && hydrated.unlocked.act3Sealed
                && hydrated.conclusionText === '' && hydrated.conclusionAct2 === '' && hydrated.conclusionAct3 === '';
              const unicodeDoor = normWide('Ｂ２−２０４') === 'B2-204'
                && hasAct3SealKeys({ seal3Sender: '崔恩贞', seal3Door: 'Ｂ２−２０４' });
              const unicodePlatform = hasAct2SealKeys({ seal2Amount: '１２．００', seal2Platform: 'ＬＩＧＨＴＨＯＵＳＥ−ＨＫ' });
              const sourceLabels = TIMELINE_RECORDS.filter(r => r.clock === 'KT 局端').map(r => r.id).join(',') === 'c2,c5'
                && TIMELINE_RECORDS.every(r => r.clock === 'KT 局端' || r.clock === '设备本地');
              const tampered = hydrate({...hydrated, b2Code: '204249'});
              const rescueChecked = !tampered.unlocked.b2Solved && !tampered.unlocked.act3Sealed
                && !hasAct3SealKeys({seal3Sender:'崔恩贞徐明泽', seal3Door:'204'});
              return { optionalDag, unicodeDoor, unicodePlatform, sourceLabels, rescueChecked };
            })()""")
            check("41_v370_optional_notes_dag_clock_sources_unicode_inputs", all(v370_ok.values()), str(v370_ok))

            review = await cdp.js("""(() => {
              const ledgerTags = Object.fromEntries(LEDGER_ROWS.filter(r=>r.truth!=='NONE').map(r=>[r.id,r.truth]));
              const early = Array.from({length:40}, (_,i)=>({id:'sel_'+i, src:'field', text:'note '+i}));
              const old = {
                unlocked:{eastSynced:true,mounted12M:true,act1Sealed:true,act2Verified:true,act2Sealed:true,
                  b2Solved:true,act3Sealed:true,timelineVerified:true,wireVerified:true},
                clips:[...early,{id:'pwr_5',src:'PWR_380V_RF.csv',text:'22:15:10 WINCH_UP_80S'}],
                seal1DeathTime:'2142',seal1SwipeTime:'2156',seal2Amount:'12',seal2Platform:'LIGHTHOUSE-HK',ledgerTags,
                b2Name:'崔恩贞',b2Door:'204',b2LockTime:'0241',b2LockBy:'徐明泽',b2Code:'204248',
                timelineKst:{c1:'21:36',c2:'21:44',c3:'21:54',c4:'21:56',c5:'22:18',c6:'22:18'},
                timelineCrew:'2',wireCitations:{equity:'raw_equity',murder17f:'raw_pwr',lockdownB2:'raw_session'},
                ending:'C',paneA:'endingView',dispatchFire:true,dispatchWire:true,dispatchScope:'full'
              };
              const v = hydrate(hydrate(old));
              const draft = hydrate({...old, unlocked:{eastSynced:true,mounted12M:true}});
              const badPrint = hydrate({...v,pressOrder:'door108'});
              const badLedger = hydrate({...v,ledgerTags:{...ledgerTags,'L-04':'BUILD'}});
              const badShare = hydrate({...v,shareRight:'sign15'});
              const badPresence = hydrate({...v,callProof:'trunk'});
              return {
                retained:v.ending==='C' && v.clips.length===41 && v.unlocked.timelineVerified,
                draft:!draft.pressOrder && !draft.shareRight && !draft.callProof && !draft.unlocked.act1Sealed,
                print:!badPrint.unlocked.act1Sealed && !badPrint.unlocked.act3Sealed && !badPrint.ending,
                ledger:badLedger.unlocked.act1Sealed && !badLedger.unlocked.act2Verified && !badLedger.ending,
                equity:badShare.unlocked.act2Verified && !badShare.unlocked.act2Sealed && !badShare.ending,
                pair:badPresence.unlocked.act3Sealed && !badPresence.unlocked.timelineVerified && !badPresence.ending
              };
            })()""")
            for label, passed in review.items():
                check("42_v390_migration_and_evidence_" + label, passed)

            # 43. v3.9.3 red-team polish guards: UI anti-AI borders/buttons, neutral opening dossier, 06:00 urgency, strict-mode copy guard
            v391_ok = await cdp.js("""(() => {
              // 1. Fresh state opening F5 dossier: no Park spoiler, independent time reference, js04 keeps 06:00 deadline line
              document.getElementById('btnReset').click();
              document.getElementById('btnResetYes').click();
              document.getElementById('btnCloseB')?.click();
              openDoc('js04');
              const js04Body = document.getElementById('paneABody');
              const js04Text = js04Body.textContent;
              const hasUrgency = js04Text.includes('封条落地前别断线');
              const paperBtn = js04Body.querySelector('.sheet .source-links .vt-btn');
              const btnBg = paperBtn ? getComputedStyle(paperBtn).backgroundColor : '';
              const btnColor = paperBtn ? getComputedStyle(paperBtn).color : '';
              const paperBtnStyled = !!paperBtn && btnBg !== 'rgb(13, 33, 21)' && btnColor === 'rgb(0, 56, 117)';
              openDoc('dossier');
              const dosText = document.getElementById('paneABody').textContent;
              const neutralOpen = !/朴班长|朴成日|21:55|21:57|21:56|11 分钟/.test(dosText) && dosText.includes('别处记的是几点');

              // 2. Receipt has no left-stripe callout and strictMode disables copy-calibrated button in Act 4
              const ledgerTags = Object.fromEntries(LEDGER_ROWS.filter(r => r.truth !== 'NONE').map(r => [r.id, r.truth]));
              const act4Base = {
                unlocked: { eastSynced: true, mounted12M: true, act1Sealed: true, act2Verified: true, act2Sealed: true, b2Solved: true, act3Sealed: true },
                clips: [{ id: 'pwr_4', src: 'PWR_380V_RF.csv', text: '22:15:00 LOAD_DROP' }],
                seal1DeathTime: '21:42', seal1SwipeTime: '21:56', pressOrder: 'fax53',
                seal2Amount: '12.00', seal2Platform: 'LIGHTHOUSE-HK', ledgerTags, signatory: 'choi', shareRight: 'hold28',
                b2Name: '郑秀妍', b2Door: '204', b2LockTime: '02:41', b2LockBy: '徐明泽', b2Code: '204248',
                seal3Sender: '郑秀妍', seal3Door: 'B2-204', dispatchScope: 'full', paneA: 'dispatch'
              };
              const loadRaw = (obj) => {
                const raw = btoa(unescape(encodeURIComponent(JSON.stringify(obj))));
                document.getElementById('btnSave').click();
                document.getElementById('importBox').value = raw;
                document.getElementById('btnImportSave').click();
              };
              loadRaw({ ...act4Base, strictMode: false });
              const receiptEl = document.querySelector('.dispatch-receipt');
              const receiptStyle = receiptEl ? getComputedStyle(receiptEl) : null;
              const noLeftBar = !!receiptStyle && receiptStyle.borderLeftWidth === '0px' && receiptStyle.borderTopStyle === 'dashed';
              const stdHasCopy = document.querySelector('[data-role="copy-calibrated"]') !== null;
              loadRaw({ ...act4Base, strictMode: true });
              const strictNoCopy = document.querySelector('[data-role="copy-calibrated"]') === null;
              return { hasUrgency, neutralOpen, paperBtnStyled, noLeftBar, stdHasCopy, strictNoCopy };
            })()""")
            check("43_v391_redteam_polish_guards", all(v391_ok.values()), str(v391_ok))

            # 44. Reject bad imported cursors; recover the rest of a damaged local save.
            rollback = await cdp.js("""(() => {
              const by = id => document.getElementById(id);
              openDoc('ledger');
              document.querySelector('[data-lidx="8"]').click();
              by('btnSave').click();
              const original = state, prior = dec(by('exportBox').value);
              const saved = localStorage.getItem(STORAGE_KEY), archive = localStorage.getItem(ENDING_ARCHIVE_KEY);
              const history = navHist.join('|');
              const rejected = change => {
                by('importBox').value = enc({...prior, ...change});
                by('btnImportSave').click();
                return by('saveModal').classList.contains('open') && by('saveErr').offsetHeight > 0 &&
                  state === original && navHist.join('|') === history && by('paneABody').dataset.currentDoc === 'ledger' &&
                  by('paneABody').querySelector('.ledger-row.sel')?.dataset.lidx === '8' &&
                  localStorage.getItem(STORAGE_KEY) === saved && localStorage.getItem(ENDING_ARCHIVE_KEY) === archive;
              };
              const keys = ['accSelIdx', 'elevSelIdx', 'pwrSelIdx', 'ledgerSelIdx', 'cctvFrame'];
              const indices = keys.every(key => [0.5, -1, 200, '1', null].every(v => rejected({[key]:v})));
              const draw = renderContent, write = Storage.prototype.setItem;
              let render, quota;
              try {
                renderContent = (el, id) => {
                  if (id === 'js11') throw new Error('test render failure');
                  return draw(el, id);
                };
                render = rejected({paneA:'js11'});
                renderContent = draw;
                Storage.prototype.setItem = () => { throw new DOMException('Quota', 'QuotaExceededError'); };
                quota = rejected({paneA:'js04'}) && by('saveErr').textContent.includes('未导入');
              } finally {
                renderContent = draw;
                Storage.prototype.setItem = write;
              }
              by('btnCloseSave').click();
              cancelPendingSave();
              const damaged = {...prior, ...Object.fromEntries(keys.map(k => [k, 0.5]))};
              localStorage.setItem(STORAGE_KEY, JSON.stringify(damaged));
              return {indices, render, quota};
            })()""")
            check("44_bad_cursor_render_and_storage_failure_preserve_original", all(rollback.values()), str(rollback))
            await cdp.send("Page.reload", {})
            await asyncio.sleep(0.6)
            recovered = await cdp.js("""(() => {
              return ['accSelIdx','elevSelIdx','pwrSelIdx','ledgerSelIdx','cctvFrame'].every(k=>state[k] === DEFAULT_STATE[k]) &&
                state.unlocked.act3Sealed && document.querySelector('#paneABody .ledger-row.sel')?.dataset.lidx === '0';
            })()""")
            check("44b_corrupt_local_cursor_resets_without_losing_progress", recovered)

            # 45. The ledger answers, settlement evidence, and private enclosure are separate.
            ledger_review = await cdp.js("""(() => {
              const read = id => { openDoc(id); return document.getElementById('paneABody').textContent; };
              const verified = read('att07').includes('38 张') && read('ledger').includes('烧第二回');
              const dossier = read('dossier');
              const amounts = ['12.00 亿','4.50 亿','31.40 亿'].every(s => dossier.includes(s));
              const purchases = ['att02','att04'].every(id => read(id).includes('土地竞拍保证金专户'));
              state.unlocked.act2Verified = false;
              state = hydrate({...state, strictMode:false, paneA:'ledger', paneB:'att07', splitOpen:true});
              renderAll();
              const memo = document.getElementById('paneBBody').textContent;
              const ledger = document.getElementById('paneABody').textContent;
              const before = ['ADJ-88','HK-9406','0.48 亿'].every(s => memo.includes(s)) &&
                ledger.includes('每月十五') && !/38 张|烧第二回/.test(memo + ledger);
              runFind('烧第二回');
              const hidden = !state.findHits.some(h => h.id === 'att07');
              openDoc('ledger');
              let refused = 0;
              for (const row of LEDGER_ROWS) {
                for (const tag of ['BUILD','BRIBE','LEGIT','NONE']) {
                  if (tag === row.truth) continue;
                  if (tag === 'NONE') delete state.ledgerTags[row.id];
                  else state.ledgerTags[row.id] = tag;
                  if (!ledgerBalanced(state)) refused++;
                }
                if (row.truth === 'NONE') delete state.ledgerTags[row.id];
                else state.ledgerTags[row.id] = row.truth;
              }
              const untouched = ledgerBalanced(state);
              for (const i of [3,10,11]) state.ledgerTags[LEDGER_ROWS[i].id] = 'LEGIT';
              state.ledgerOmitted = ['L-10'];
              state.ledgerSelIdx = 11;
              saveState();
              return {verified, amounts, purchases, before, hidden, untouched, refused:refused===36};
            })()""")
            check("45_ledger_evidence_order_and_36_single_changes", all(ledger_review.values()), str(ledger_review))
            for w, h in [(320, 568), (360, 640), (390, 844)]:
                await cdp.send("Emulation.setDeviceMetricsOverride", {"width":w, "height":h, "deviceScaleFactor":1, "mobile":True})
                await asyncio.sleep(0.25)
                mobile_tray = await cdp.js("""(() => {
                  const pane = document.getElementById('paneABody');
                  const q = s => pane.querySelector(s);
                  const results = {};
                  for (const large of [false,true]) {
                    state.largeFont = large; renderAll();
                    q('[data-role="verify-ledger"]').click();
                    const top = pane.scrollTop, message = q('.ledger-feedback');
                    const selected = q('.ledger-row.sel'), mark = selected.querySelector('.row-mark');
                    const size = el => parseFloat(getComputedStyle(el).fontSize);
                    const strike = el => getComputedStyle(el).textDecorationLine === 'line-through';
                    const rowBounds = selected.getBoundingClientRect();
                    const clearance = [rowBounds.top - q('.ledger-scope').getBoundingClientRect().bottom,
                      q('.ledger-actions').getBoundingClientRect().top - rowBounds.bottom];
                    const readable = !strike(mark) && mark.textContent === '[正常]' && !strike(selected) && !strike(selected.querySelector('strong')) &&
                      clearance[0] >= 0 &&
                      clearance[1] >= 0 &&
                      (!large || size(selected.querySelector('strong')) >= 14 && size(selected.querySelector('.row-code')) >= 14) &&
                      [...pane.querySelectorAll('.ledger-row, .ledger-tags button, .ledger-nav button')]
                        .every(r => r.clientWidth+1 >= r.scrollWidth && r.offsetHeight >= 44);
                    q('[data-compare-toggle]').click();
                    const tray = q('.compare-tray').getBoundingClientRect();
                    const buttons = [...pane.querySelectorAll('[data-cmp-att]')];
                    const visible = buttons.filter(b => b.getBoundingClientRect().bottom <= tray.bottom).length;
                    // On the shortest 320px viewport keep group labels and 44px touch targets:
                    // two fully visible + scroll is preferable to shrinking evidence text.
                    const minVisible = window.innerHeight <= 568 ? 2 : 3;
                    const trayOk = !message.offsetHeight && buttons.length===9 && visible>=minVisible &&
                      tray.top >= pane.getBoundingClientRect().top && buttons.every(b => b.offsetHeight >= 44);
                    q('[data-compare-toggle]').click();
                    const restored = () => q('.ledger-feedback').offsetHeight > 0 && q('.ledger-feedback').textContent.includes('另有付款凭证') &&
                      q('.ledger-row.sel').dataset.lidx === '11' && Math.abs(top-pane.scrollTop) <= 1;
                    const closed = restored();
                    q('[data-compare-toggle]').click();
                    q('[data-cmp-att=att02]').click();
                    document.getElementById('mptTabA').click();
                    results[large?'large':'normal'] = {readable, clearance, trayOk, closed, returned:restored(), visible, top, after:pane.scrollTop};
                  }
                  return results;
                })()""")
                check(f"45b_mobile_ledger_tray_and_large_font_{w}", all(
                    row[k] for row in mobile_tray.values() for k in ("readable","trayOk","closed","returned")
                ), str(mobile_tray))
                if w == 320:
                    small_debug = await cdp.js("""(() => {
                        const pane = document.getElementById('paneABody');
                        const toggle = pane.querySelector('[data-compare-toggle]');
                        if (pane.querySelector('.compare-tray').hidden) toggle.click();
                        const tray = pane.querySelector('.compare-tray').getBoundingClientRect();
                        const buttons = [...pane.querySelectorAll('[data-cmp-att]')].map(b => {
                            const r = b.getBoundingClientRect();
                            return {id:b.dataset.cmpAtt, top:r.top, bottom:r.bottom, height:r.height};
                        });
                        const out = {tray:{top:tray.top,bottom:tray.bottom,height:tray.height},buttons};
                        toggle.click(); return out;
                    })()""")
                    print('320_TRAY_DEBUG', json.dumps(small_debug, ensure_ascii=False))
            check("45c_final_page_and_console_clean", not cdp.page_errors and not cdp.console_errors, str(cdp.page_errors + cdp.console_errors))

            # 46. Four neutral groups cover all nine attachments in both directory and tray, without renaming entries.
            attachment_groups = await cdp.js("""(() => {
              openDoc('ledger');
              const expected = [
                ['查业务真伪', ['att01','att03']],
                ['查资金去向', ['att02','att05']],
                ['查跨期并账与后续往来', ['att04','att07','att08']],
                ['人物与旧案旁证', ['att06','att_oh_int']]
              ];
              const signature = groups => groups.map(g => g.label + ':' + g.ids.join(',')).join('|');
              const complete = signature(LEDGER_ATTACHMENT_GROUPS) === signature(expected.map(([label,ids]) => ({label,ids})));
              const tray = [...document.querySelectorAll('#paneABody .compare-group')];
              const trayMatch = tray.length === expected.length && tray.every((group, i) =>
                group.dataset.ledgerGroup === expected[i][0] &&
                [...group.querySelectorAll('[data-cmp-att]')].map(b => b.dataset.cmpAtt).join(',') === expected[i][1].join(','));
              const original = {
                att01:'港务局回函与12M水单残页', att02:'购地与土建付款单（85–86）', att03:'港务招标与海关水单',
                att04:'7749 跨期进出对账', att05:'壳公司工商底档', att06:'吴美善转交旧剪报',
                att_oh_int:'吴美善茶馆口述笔录', att07:'车成勋调账与汇款单', att08:'离岸暗股催缴电传'
              };
              const catalogGroup = getCatalog().find(g => g.dir.endsWith('04_ACT2_LEDGER'));
              const catalog = catalogGroup ? catalogGroup.items : [];
              const directoryOrder = catalog.filter(it => original[it.id]).map(it => it.id).join(',') === expected.flatMap(g => g[1]).join(',');
              const directoryGroups = [...document.querySelectorAll('#treeBox .dir-group')].map(n => n.dataset.ledgerGroup).join('|') === expected.map(g => g[0]).join('|');
              const names = LEDGER_ATTACHMENTS.every(it => it.name === original[it.id]) && [...document.querySelectorAll('#paneABody [data-cmp-att]')].every(b => {
                const id = b.dataset.cmpAtt, suffix = /^att\d+$/.test(id) ? `（${id}）` : '';
                return b.textContent === `⇄ ${original[id]}${suffix}` && catalog.find(it => it.id === id)?.name === original[id];
              });
              return {complete, trayMatch, directoryOrder, directoryGroups, names,
                catalogPresent:!!catalogGroup, catalogDirs:getCatalog().map(g => g.dir),
                act1Sealed:!!state.unlocked.act1Sealed, active:state.paneA};
            })()""")
            check("46_v395_attachment_groups_complete_original_names", all(attachment_groups.values()), str(attachment_groups))

            await cdp.send("Emulation.setDeviceMetricsOverride", {"width":1366, "height":820, "deviceScaleFactor":1, "mobile":False})

            # 47. Recent materials are capped/deduped and return with split, draft and reading position intact.
            recent_review = await cdp.js("""(async () => {
              const ids = ['js04','js01','js_note','js_scene','js05','js07','js08','ledger','att01','att03'];
              ids.forEach(openDoc); openDoc('js04'); openDoc('js01');
              state.paneB = 'att02'; state.splitOpen = true; openDoc('ledger');
              document.querySelector('#paneABody [data-lidx="4"]').click();
              const pane = document.getElementById('paneABody');
              pane.scrollTop = Math.min(120, pane.scrollHeight - pane.clientHeight);
              rememberPane(pane); saveState();
              const expectedTop = Math.round(pane.scrollTop);
              openDoc('dossier');
              const draft = document.getElementById('conclusionAct2Box');
              draft.value = '最近材料回看状态保留测试'; draft.dispatchEvent(new Event('input',{bubbles:true}));
              const recent = recentDocumentIds();
              const cappedUnique = recent.length === 8 && new Set(recent).size === 8;
              const excludes = !recent.includes('dossier') && !recent.includes(state.paneA) && !recent.includes('board') && !recent.includes('find');
              const box = document.getElementById('recentFiles'); box.open = true;
              const listed = [...document.querySelectorAll('[data-recent-doc]')].map(b => b.dataset.recentDoc).join(',') === recent.join(',');
              document.querySelector('[data-recent-doc="ledger"]').click();
              await new Promise(r => setTimeout(r, 120));
              const stateKept = state.paneA === 'ledger' && state.paneB === 'att02' && state.splitOpen
                && state.conclusionAct2 === '最近材料回看状态保留测试' && state.ledgerSelIdx === 4;
              const scrollKept = Math.abs(document.getElementById('paneABody').scrollTop - expectedTop) <= 1;
              const currentExcluded = !recentDocumentIds().includes('ledger');
              return {cappedUnique, excludes, listed, stateKept, scrollKept, currentExcluded};
            })()""")
            check("47_v395_recent_documents_dedup_and_reading_state", all(recent_review.values()), str(recent_review))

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
