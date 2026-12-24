"""Visible-control playthroughs. Requires Playwright and Edge. No save injection."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import re, shutil, tempfile, zipfile, sys

ROOT = Path(__file__).resolve().parents[1]
output_dirs = [arg for arg in sys.argv[1:] if arg != "--strict"]
OUT = Path(output_dirs[0]) if output_dirs else Path(tempfile.mkdtemp())
OUT.mkdir(parents=True, exist_ok=True)
old_saves = {}
errors = []


def start(browser, path, width):
    global page, screen
    screen = width
    ctx = browser.new_context(viewport={"width": width, "height": 844 if width < 500 else 820},
                              has_touch=width < 500, is_mobile=width < 500)
    page = ctx.new_page()
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.set_default_timeout(4200)
    page.goto(path.resolve().as_uri())
    assert page.evaluate("localStorage.length") == 0


def el(selector):
    return page.locator(selector).first


def hit(selector):
    el(selector).click()


def text():
    return el("#paneABody").inner_text()


def shot(tag):
    page.wait_for_timeout(350)  # let mobile drawer and CRT transitions settle
    page.screenshot(path=OUT / f"{screen}-{tag}.png")
    for row in page.locator("#paneABody .ascii-row, #paneABody .claim-field").all():
        assert row.evaluate("e => e.scrollWidth <= e.clientWidth + 1"), (tag, row.inner_text())
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1"), tag


def doc(docid):
    if el("#btnMobDir").is_visible() and not el("#dirPane.open").count():
        hit("#btnMobDir")
    hit(f'[data-doc="{docid}"]')
    assert el("#paneABody").is_visible(), docid
    return text()


def jump(docid):
    hit(f'#paneABody [data-source-doc="{docid}"]')
    return text()


def cut():
    hit("#btnCutClose")
    page.wait_for_timeout(240)
    if el("#revealFlash").is_visible():
        hit("#revealFlash")


def claim(key, val):
    el(f'[data-claim="{key}"]').select_option(val)


def export(label):
    hit("#btnSave")
    old_saves[label] = el("#exportBox").input_value()
    assert old_saves[label]
    hit("#btnCloseSave")


def top(pane="#paneABody"):
    return el(pane).evaluate("e => Math.round(e.scrollTop)")


def visible_in_desk(selector):
    return el(selector).evaluate("""e => {
        const r = e.getBoundingClientRect();
        const target = document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2);
        return !!target && e.contains(target);
    }""")


def test_return():
    page.wait_for_timeout(280)
    el("#paneABody").hover()
    page.mouse.wheel(0, 2200)
    page.wait_for_timeout(240)
    last = top()
    assert last > 150
    doc("js_note")
    if screen < 500:
        el("#btnNavBack").tap()
    else:
        page.keyboard.press("Alt+ArrowLeft")
    page.wait_for_timeout(230)
    assert abs(top()-last) <= 2, (last,top())
    hit("#btnNavFwd")
    assert "21:43:12" in text()
    doc("js_scene")
    page.wait_for_timeout(260)
    assert abs(top()-last) <= 2
    print("PASS history / reopen", screen, last, top(), flush=True)


def exercise_ledger():
    page.wait_for_timeout(300)
    assert visible_in_desk("[data-role=verify-ledger]")
    first = el('[data-lidx="0"]').element_handle()
    if screen < 500:
        el('[data-step="1"]').tap()
        el('[data-step="-1"]').tap()
    else:
        page.keyboard.press("ArrowDown")
        page.keyboard.press("ArrowUp")
    assert el(".ledger-row.sel").get_attribute("data-lidx") == "0"
    hit('[data-set-tag="BUILD"]')
    assert first.evaluate("e=>e.isConnected && e.innerText.includes('建楼')")
    for _ in range(11):
        hit('[data-step="1"]')
    assert visible_in_desk('[data-lidx="11"]')
    assert visible_in_desk('[data-role=verify-ledger]')
    assert el('[data-step="1"]').is_disabled()
    assert el('[data-lidx="0"]').inner_text().find("建楼") >= 0
    last = top()
    shot("ledger-last")
    hit("[data-compare-toggle]")
    hit("[data-cmp-att=att03]")
    if screen < 500:
        hit("#mptTabA")
    assert abs(top()-last) < 3, (top(),last)
    assert el(".ledger-row.sel").get_attribute("data-lidx") == "11"
    print("PASS sticky tools, stable elements and comparison",screen,last,top(),flush=True)


def infer_offset():
    # Match two events on the visible guard card with the shift log and TV time.
    doc("js08")
    doc("js07")
    visits = [r.inner_text() for r in page.locator("#paneABody [data-acc-row]").all() if "SIDE" in r.inner_text()]
    assert len(visits) == 2
    name = re.search(r"JS-\d+\s*(\S{3})", visits[0]).group(1)
    local = [re.search(r"\d\d:\d\d", r).group() for r in visits]
    if el("#btnMobDir").is_visible():
        hit("#btnMobDir")
    page.locator("#treeBox [data-doc]").filter(has_text=name).first.click()
    reference = re.findall(r"\d\d:\d\d",text().split("记得死死的")[-1])[:2]
    minutes = lambda t: int(t[:2])*60 + int(t[3:])
    offsets = [minutes(b)-minutes(a) for a,b in zip(local,reference)]
    assert len(offsets)==2 and offsets[0]==offsets[1]
    print("PASS paired events",screen,local,reference,offsets,flush=True)
    return offsets[0]


def play(old=False, strict=False):
    if not old:
        assert "12M" not in el("#bootOverlay").inner_text()
        shot("boot")
    hit("#btnBootEnter")
    card = re.search(r"JS-\d{4}", text()).group()
    assert card == "JS-0412"
    if old:
        doc("js_memo")
        hit("#btnPinRight")
        doc("js_press")
        export("early")
    else:
        shot("box")
        assert page.locator("#treeBox [data-doc]").count() == 11
        assert page.locator("#treeBox .old-files [data-doc]").count() == 2
        assert el("#paneABody p").bounding_box()["y"] < 500
        assert "拟按自杀" in (jump("js01") if screen < 500 else doc("js01"))
        assert not re.search("20[.]50|22:15|LOAD_DROP|12M|380V", doc("dossier"))
        assert "别处记的是几点" in text() and "朴成日" not in text()
        shot("notes")
        if screen < 500:
            el("#btnAudit").tap()
            assert el("#btnAuditMode").bounding_box()["height"] >= 44
            el("#btnAuditMode").tap()
            assert "严格核查" in el("#auditMode").inner_text()
            assert "自动带入" in el("#auditModeInfo").inner_text()
            shot("audit-mode")
            if not strict:
                el("#btnAuditMode").tap()
            el("#btnAuditClose").tap()
        elif strict:
            hit("#btnStrict")
    doc("js01")
    doc("js_scene")
    if not old:
        test_return()
    assert "21:43:12" in doc("js_note")
    if old:
        assert "20:01" in doc("js05")
        doc("js08")
        offset = 11
    else:
        offset = infer_offset()
    doc("js07")
    for _ in range(offset // 5):
        hit('[data-clk="5"]')
    hit('[data-role=apply-clk]')
    assert not el('[data-doc=js10]').count()
    for _ in range(offset % 5):
        hit('[data-clk="1"]')
    hit('[data-role=apply-clk]')
    if not old:
        assert "21:56:00" in text()
        shot("clock")
        assert all(el(f'[data-doc="{k}"]').count() for k in ("js02","js_memo","js_press","js09","js10"))
        assert "不存在" in jump("js02")
        doc("js_press")
        doc("js10")
        stop = page.locator("#paneABody [data-elev-row]").filter(has_text="UNREG_STOP").inner_text()
        rev = re.search(r"\d+\.\d+R",stop).group()
        doc("js09")
        row = page.locator("#paneABody [data-bp]").filter(has_text=rev)
        assert row.count() == 1
        level = row.locator("text").first.text_content().split()[0]
        print("PASS matched unregistered stop",screen,rev,level,flush=True)
        assert el('[data-bp="12F"] rect').get_attribute("stroke") == "#e2b04a"
        if screen < 500:
            menu = el("#btnMobDir").bounding_box()
            assert menu["y"] >= 0 and menu["height"] >= 44
            assert el("#btnNavBack").bounding_box()["width"] >= 44
            assert el(f'[data-level="{level}"]').bounding_box()["height"] >= 44
            el(f'[data-level="{level}"]').tap()
            hit("[data-diagram-zoom]")
            assert el(".diagram").evaluate("e=>e.scrollWidth>e.clientWidth")
            hit("[data-diagram-zoom]")
        else:
            hit(f'[data-bp="{level}"]')
        assert "20.50R" in el(".diagram-info").inner_text()
        shot("plan")
    doc("js10")
    if not old:
        el("[data-plc-cmd]").fill("JS-0412 12M 14F")
        el("[data-plc-cmd]").press("Enter")
        assert not el('[data-doc=js12]').count()
    target = "20.50R" if old else rev if screen < 500 else level
    el("[data-plc-cmd]").fill(f"{card} {target}")
    el("[data-plc-cmd]").press("Enter")
    if not old:
        if screen < 500:
            assert not el('[data-doc=js12]').count()
            assert el("[data-plc-floor]").is_visible()
            el("[data-plc-floor]").fill("14F")
            el("[data-plc-confirm] button[type=submit]").tap()
            assert not el('[data-doc=js11]').count() and el("[data-plc-error]").is_visible()
            shot("lift-check")
            el("[data-plc-floor]").fill("12")
            jump("js09")
            assert "20.50R" in el(".diagram-info").inner_text()
            el("#btnNavBack").tap()
            page.reload()
            assert el("[data-plc-cmd]").input_value() == "JS-0412 20.50R"
            assert el("[data-plc-floor]").input_value() == "12"
            el("[data-plc-floor]").fill("１２ｍ")
            el("[data-plc-floor]").press("Enter")
        assert el('[data-doc=js12]').count()
        shot("lift")
        assert "21:42" in jump("js12")
        doc("cctv17")
        doc("js_kang_log")
        doc("js06")
        assert not re.search("22:15|LOAD_DROP", doc("dossier"))
        jump("js11")
    else:
        doc("js11")
    hit('.ascii-row[data-pidx="1"]')
    hit('[data-role=clip-pwr]')
    if not old:
        hit('[data-role=clip-pwr]')
        assert el(".buf-clip.clip-flash").is_visible() and page.locator(".buf-clip").count()==1
    else:
        doc("dossier")
    assert el("#btnSeal1").is_disabled()
    doc("js11")
    hit('.ascii-row[data-pidx="4"]')
    hit('[data-role=clip-pwr]')
    if old:
        doc("dossier")
    else:
        jump("dossier")
    el("#seal1DeathTime").fill("2142")
    if old:
        el("#seal1SwipeTime").fill("2156")
    else:
        assert el("#seal1SwipeTime").input_value() == "21:56"
        hit("#btnSeal1")
        assert "退稿" in text()
        assert el('[data-claim=pressOrder]').evaluate("e=>e===document.activeElement")
        claim("pressOrder","print108")
    hit("#btnSeal1")
    cut()
    doc("ledger")
    if old:
        export("ledger")
    else:
        exercise_ledger()
        for x in ("att01","att03","att05"):
            hit('[data-compare-toggle]')
            hit(f'[data-cmp-att="{x}"]')
            if screen < 500:
                hit("#mptTabA")
    for i, tag in enumerate(("BUILD","LEGIT","BUILD",None,"BUILD","LEGIT","BRIBE","BRIBE","BRIBE")):
        if tag:
            hit(f'[data-lidx="{i}"]')
            hit(f'[data-set-tag="{tag}"]')
    if not old:
        hit('[data-lidx="3"]')
        hit('[data-set-tag="BUILD"]')
        hit('[data-role=verify-ledger]')
        assert "ERR" in text() and "尚未定性" not in text()
        assert el(".ledger-row.sel").get_attribute("data-lidx")=="3"
        assert visible_in_desk('[data-lidx="3"]')
        shot("ledger-error")
        hit('[data-set-tag=""]')
    hit('[data-role=verify-ledger]')
    if old:
        doc("dossier")
        el("#seal2Amount").fill("12.00")
        el("#seal2Platform").fill("LIGHTHOUSE-HK")
    else:
        assert "38 张" in text()
        shot("ledger")
        assert "19 日" in jump("att07")
        doc("alert18f")
        doc("eq18f")
        doc("dossier")
        assert el("[data-current]").bounding_box()["y"] < 350
        assert el("#seal2Amount").input_value() == "12.00"
        assert el("#seal2Platform").input_value() == "LIGHTHOUSE-HK"
        hit("#btnSeal2")
        assert "退稿" in text()
        el("[data-claim=signatory]").fill("具泰成")
        claim("shareRight","sign15")
        hit("#btnSeal2")
        assert "退稿" in text()
        claim("shareRight","div15")
        page.reload()
        assert el("[data-claim=signatory]").input_value() == "具泰成"
        assert el("[data-claim=shareRight]").input_value() == "div15"
        assert el("[data-current]").bounding_box()["y"] < 350
        shot("equity")
    hit("#btnSeal2")
    hit("#btnHijackClose")
    if old:
        export("ghost")
    else:
        assert "02:41" not in el('[data-doc=g02]').text_content()
        assert "截下一名男子" in doc("g02")
    for k in ("g03","g04","g05","g_diary","g06","g07","g08","b2tty"):
        doc(k)
    for k, v in zip(("lockTime","lockBy","name","door","code"),("02:41","徐明泽","郑秀妍","204","204248")):
        el(f'[data-b2="{k}"]').fill(v)
    hit('[data-role=b2-form] button[type=submit]')
    cut()
    doc("dossier")
    if not old:
        assert el("[data-current]").bounding_box()["y"] < 350
    hit("#btnSeal3")
    hit("[data-scope=full]")
    hit("[data-toggle=fire]")
    hit("[data-toggle=wire]")
    if strict:
        assert not el("[data-role=copy-calibrated]").count()
        if screen > 500:
            export("strictDesktop")
        for row in page.locator("#paneABody .tl-row").all():
            hh,mm = map(int,row.locator(".tl-raw").inner_text()[:5].split(":"))
            minute = hh*60 + mm + (offset if "本地" in row.locator(".tl-clock").inner_text() else 0)
            row.locator("input").fill(f"{minute//60:02d}:{minute%60:02d}")
    else:
        hit("[data-role=copy-calibrated]")
    hit(".tl-tools summary")
    if old:
        el('[data-tl-kst=c2]').fill("2144")
        el('[data-tl-kst=c5]').fill("2218")
        el('[data-tl-crew]').fill("2")
    else:
        assert el('[data-tl-kst=c2]').input_value() == "21:44"
        assert el('[data-tl-kst=c5]').input_value() == "22:18"
    if not old:
        el('[data-tl-kst=c3]').fill("21:")
        page.reload()
        assert el('[data-tl-kst=c3]').input_value()=="21:"
        assert el(".tl-tools details").evaluate("e=>e.open")
    el('[data-tl-kst=c3]').fill("2154")
    if not old:
        claim("callProof","trunk")
        claim("liftProof","hold")
        hit("[data-role=verify-timeline]")
        assert el("[data-tl-error]").is_visible()
        claim("callProof","voice")
        shot("proof")
    hit("[data-role=verify-timeline]")
    assert "已校准封存" in text()
    if not old:
        assert el('[data-review=timeReviewOpen]').get_attribute("aria-expanded")=="false"
        hit('[data-review=timeReviewOpen]')
        assert el(".tl-tools details").evaluate("e=>e.open")
        hit('[data-wc-pick=equity]')
        assert el(".tl-tools details").evaluate("e=>e.open")
        doc("js05")
        hit("#btnNavBack")
        assert el(".tl-tools details").evaluate("e=>e.open")
        assert el('[data-wc-set="equity:raw_equity"]').is_visible()
        hit('[data-wc-pick=equity]')
        hit('[data-review=timeReviewOpen]')
    for key, val in (("equity","raw_equity"),("murder17f","raw_pwr"),("lockdownB2","raw_session")):
        hit(f'[data-wc-pick="{key}"]')
        hit(f'[data-wc-set="{key}:{val}"]')
    hit("[data-role=verify-wire]")
    if not old:
        assert el('[data-review=wireReviewOpen]').get_attribute("aria-expanded")=="false"
        hit('[data-review=wireReviewOpen]')
        assert el('[data-role=verify-wire]').is_disabled()
        hit('[data-review=wireReviewOpen]')
        shot("review")
    if old:
        export("signed")
    hit("[data-role=exec-dispatch]")
    cut()
    assert "海面天亮" in text()
    if old:
        export("C")
    else:
        shot("C")
    if strict:
        hit("#btnAudit")
        assert "[已录] 严格核查完成归档" in el("#auditBody").inner_text()
        assert "[已录] 未调提示完成发稿" in el("#auditBody").inner_text()
    print("PASS", screen, "3.8" if old else "3.9.1", "strict" if strict else "standard", "fresh through C", flush=True)
    page.context.close()


def import_old(key):
    hit("#btnBootEnter")
    hit("#btnSave")
    el("#importBox").fill(old_saves[key])
    hit("#btnImportSave")
    assert not el("#saveModal").is_visible()
    page.reload()
    if key == "early":
        assert "法务" in text() and "物业" in el("#paneBBody").inner_text()
        assert not el("[data-doc=js02]").count()
        doc("js_memo")
    elif key == "ledger":
        assert el("[data-role=verify-ledger]").is_enabled()
        doc("dossier")
        assert el("[data-claim=pressOrder]").is_disabled()
    elif key == "ghost":
        doc("g02")
        doc("dossier")
        assert el("[data-claim=signatory]").input_value() == "具泰成"
        assert el("[data-claim=shareRight]").is_disabled()
    elif key == "signed":
        assert el("[data-role=verify-timeline]").is_disabled()
        hit("[data-role=exec-dispatch]")
        cut()
        assert "海面天亮" in text()
    else:
        assert "海面天亮" in text()
    print("PASS migrated", key, flush=True)
    page.context.close()


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    try:
        for w in (390,1366):
            start(browser, ROOT/"index.html", w)
            play(strict="--strict" in sys.argv)
        if "strictDesktop" in old_saves:
            start(browser, ROOT/"index.html", 390)
            hit("#btnBootEnter")
            hit("#btnSave")
            el("#importBox").fill(old_saves.pop("strictDesktop"))
            hit("#btnImportSave")
            page.reload()
            assert not el("[data-role=copy-calibrated]").count()
            el("#btnAudit").tap()
            assert "严格核查" in el("#auditMode").inner_text()
            assert "无法新增" in el("#auditEligibility").inner_text()
            el("#btnAuditMode").tap()
            el("#btnAuditClose").tap()
            assert el("[data-role=copy-calibrated]").is_visible()
            page.reload()
            assert el("[data-role=copy-calibrated]").is_visible()
            el("#btnAudit").tap()
            el("#btnAuditMode").tap()
            assert "不能新增" in el("#auditEligibility").inner_text()
            el("#btnAuditClose").tap()
            assert not el("[data-role=copy-calibrated]").count()
            print("PASS strict desktop save on phone, switches, eligibility, reload",flush=True)
            page.context.close()
        with tempfile.TemporaryDirectory() as tmp:
            with zipfile.ZipFile(ROOT/"jishidasha-qiandao-v3.8.0.zip") as z:
                z.extractall(tmp)
            start(browser, Path(tmp)/"index.html", 1366)
            play(True)
            # Keep the exact file URL and the original local storage. Replace only the temporary copy.
            path = Path(tmp) / "index.html"
            start(browser, path, 1366)
            hit("#btnBootEnter")
            doc("js_memo")
            hit("#btnPinRight")
            doc("js_press")
            for folder in ("css","js"):
                shutil.copytree(ROOT / folder, path.parent / folder, dirs_exist_ok=True)
            shutil.copy2(ROOT / "index.html", path)
            page.reload()
            assert "v3.9.1" in page.title()
            assert "法务" in text() and "物业" in el("#paneBBody").inner_text()
            assert not el("[data-doc=js02]").count()
            print("PASS same URL v3.8 -> v3.9 with both documents open",flush=True)
            page.context.close()
        for key in old_saves:
            start(browser, ROOT/"index.html", 1366)
            import_old(key)
        assert not errors, errors
    except Exception:
        page.screenshot(path=OUT/"failure.png")
        print("PAGE ERRORS",errors,"OUTPUT",OUT)
        raise
    finally:
        browser.close()
