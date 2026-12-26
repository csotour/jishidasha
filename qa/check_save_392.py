"""Save migration and notebook regression for source or an extracted release ZIP.

Run with python qa/check_save_392.py [path/to/release.zip]. Requires Playwright.
"""
import argparse
import base64
import json
import tempfile
import zipfile
from itertools import combinations
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def encode(data):
    return base64.b64encode(json.dumps(data, ensure_ascii=False).encode()).decode()


def load(page, data):
    error = page.evaluate("""code => {
        const by = id => document.getElementById(id);
        by('btnSave').click();
        by('importBox').value = code;
        by('btnImportSave').click();
        return by('saveErr').textContent;
    }""", data if isinstance(data, str) else encode(data))
    assert not error, error
    return page.evaluate("state")


def export(page):
    return page.evaluate("""() => {
        const by = id => document.getElementById(id);
        by('btnSave').click();
        const code = by('exportBox').value;
        by('btnCloseSave').click();
        return code;
    }""")


def check_progress(page):
    # Pre-v3.9 compact save: no ledger breakdown or review choices.
    legacy = dict(
        unlocked={k: True for k in page.evaluate("Object.keys(DEFAULT_STATE.unlocked)")},
        clips=[dict(id="pwr_4", src="PWR", text="LOAD_DROP")],
        seal1DeathTime="2142", seal1SwipeTime="2156", seal2Amount="12", seal2Platform="LIGHTHOUSE-HK",
        b2Name="崔恩贞（郑秀妍）", b2Door="204", b2LockTime="0241", b2LockBy="徐明泽", b2Code="204248",
        seal3Sender="崔恩贞(郑秀妍)", seal3Door="B2-204",
        timelineKst=dict(c1="21:36", c2="21:44", c3="21:54", c4="21:56", c5="22:09", c6="22:15"),
        timelineCrew="2", wireCitations=dict(equity="raw_equity", murder17f="raw_pwr", lockdownB2="raw_session"),
        dispatchScope="full", dispatchWire=True, dispatchFire=True, ending="C", paneA="dispatch",
    )
    current = load(page, legacy)
    assert current["proofVersion"] == 2 and len(current["ledgerTags"]) == 8
    assert current["ending"] == "C" and current["unlocked"]["act3Sealed"]
    page.reload()
    assert page.evaluate("state.ending === 'C' && state.unlocked.timelineVerified")
    page.locator('[data-review="timeReviewOpen"]').evaluate("b => b.click()")
    for key in ("c5", "c6"):
        row = page.locator(f'[data-tl-kst="{key}"]')
        assert row.is_visible() and row.is_disabled() and row.input_value() == "22:18"
    old = dict(current, proofVersion=1, timelineKst=legacy["timelineKst"])
    assert load(page, old)["timelineKst"] == current["timelineKst"]
    draft = dict(legacy, unlocked=dict(legacy["unlocked"], timelineVerified=False))
    saved = load(page, draft)
    assert saved["timelineKst"] == legacy["timelineKst"] and not saved["callProof"] and not saved["ending"]

    for name in ("郑秀妍", "崔恩贞", "郑秀妍（崔恩贞）"):
        assert load(page, dict(current, b2Name=name, seal3Sender=name))["ending"] == "C"
    for name in ("崔恩贞徐明泽", "崔恩贞（崔恩贞）", "崔恩贞（郑秀妍）？"):
        assert not load(page, dict(current, b2Name=name))["unlocked"]["b2Solved"]
        assert not load(page, dict(current, seal3Sender=name))["unlocked"]["act3Sealed"]
    for version in (1, 2):
        bad = dict(current, proofVersion=version, ledgerTags={})
        assert not load(page, bad)["unlocked"]["act2Verified"]
        del bad["ledgerTags"]
        assert not load(page, bad)["unlocked"]["act2Verified"]
    for change in (
        dict(dispatchWire=False), dict(dispatchFire=False), dict(dispatchScope="seo_only"),
        dict(endingLines=dict(l1=False, l2=False)), dict(timelineKst=legacy["timelineKst"]),
        dict(ending="B"), dict(ending="A"), dict(ending=None),
    ):
        saved = load(page, dict(current, **change))
        assert not saved["ending"] and not saved["endingLines"], change
    for ending, scope, fire in (("A", "seo_only", True), ("B", "full", False)):
        valid = dict(current, ending=ending, dispatchScope=scope, dispatchFire=fire,
                     endingLines=dict(l1=(ending == "B"), l2=fire))
        assert load(page, valid)["ending"] == ending
    # Current B2 control and seal form must accept the same unambiguous pair.
    unsealed = dict(current["unlocked"], b2Solved=False, act3Sealed=False)
    load(page, dict(current, unlocked=unsealed, paneA="b2tty", b2Name="", seal3Sender=""))
    name = page.locator("[data-b2=name]")
    name.fill("崔恩贞（郑秀妍）")
    name.evaluate("n => n.form.requestSubmit()")
    assert page.evaluate("state.unlocked.b2Solved")
    page.evaluate("document.getElementById('btnNote').click()")
    page.locator("#seal3Sender").fill("郑秀妍(崔恩贞)")
    page.locator("#btnSeal3").evaluate("b => b.click()")
    assert page.evaluate("state.unlocked.act3Sealed")


def check_notebook(page):
    start = dict(unlocked=dict(eastSynced=False), paneA="board", splitOpen=False)
    load(page, start)
    page.evaluate("""() => {
        for (let i = 0; i < 37; i++) document.getElementById('btnAddOpenCard').click();
        pinToBoard('js11');
    }""")
    cards = page.evaluate("state.boardCards")
    assert len(cards) == 36
    assert len({(c["x"], c["y"]) for c in cards}) == 36
    note = page.locator("[data-cnote]").first
    note.fill("字" * 360)
    assert note.evaluate("n => n.maxLength") == 360
    page.reload()
    assert page.evaluate("state.boardCards[0].note.length") == 360
    assert page.evaluate("state.boardCards.map(c=>c.y)") == [c["y"] for c in cards]
    assert page.evaluate("""() => {
        const canvas = document.getElementById("boardCanvas");
        const svg = canvas.querySelector("svg");
        const rects = [...canvas.querySelectorAll('.b-card')].map(c => c.getBoundingClientRect());
        return canvas.offsetHeight === svg.viewBox.baseVal.height &&
          rects.every((r, i) => r.bottom <= canvas.getBoundingClientRect().bottom &&
          rects.slice(i + 1).every(t => t.left >= r.right || r.left >= t.right || t.top >= r.bottom || r.top >= t.bottom));
    }""")

    # Previously saved overflow, with old rows crushed to y=540.
    cards.append(dict(cards[-1], id="extra", y=540))
    for c in cards[16:]:
        c["y"] = 540
    cards[0].update(status="verified", note="卡片" * 180)
    links = [dict(id=f"link{i}", to=b["id"], **{"from": a["id"]})
             for i, (a, b) in enumerate(combinations(cards, 2)) if i < 66]
    long_text = "记" * 33000
    legacy = dict(start, boardCards=cards, boardLinks=links, proofVersion=1,
                  conclusionText=long_text, conclusionAct2="甲" * 620, conclusionAct3="乙" * 621)
    old = load(page, legacy)
    assert len({(c["x"], c["y"]) for c in old["boardCards"]}) == 37
    assert len(old["boardLinks"]) == 66
    record = export(page)
    assert len(record) > 131072
    restored = load(page, record)
    for key in ("boardCards", "boardLinks", "conclusionText", "conclusionAct2", "conclusionAct3"):
        assert restored[key] == old[key]
    assert restored["conclusionText"] == long_text and len(restored["conclusionAct3"]) == 621
    page.evaluate("document.getElementById('btnNote').click()")
    assert page.locator("#conclusionBox").input_value() == long_text

    load(page, dict(start, boardCards=cards[:12], boardLinks=links[:11], conclusionText="记" * 599))
    page.evaluate("document.getElementById('btnExportBoard').click()")
    assert page.evaluate("state.conclusionText.length === 599 && state.paneA === 'board'")
    page.evaluate("document.getElementById('btnNote').click()")
    box = page.locator("#conclusionBox")
    assert box.evaluate("b => b.maxLength") == 600
    assert box.evaluate("""b => {
        const data = new DataTransfer();
        data.setData('text/plain', '过长');
        b.setSelectionRange(599, 599);
        return !b.dispatchEvent(new ClipboardEvent('paste', {clipboardData:data, cancelable:true}));
    }""")
    box.fill("记" * 600)
    page.reload()
    assert box.input_value() == "记" * 600
    load(page, dict(start, boardCards=cards[:36], boardLinks=links[:60]))
    page.evaluate("""() => {
        document.getElementById('btnModeSup').click();
        for (const i of [24, 25]) document.querySelectorAll('.b-card')[i].click();
    }""")
    assert page.evaluate("state.boardLinks.length === 60 && state.boardLinkDraft === null")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("target", nargs="?", type=Path, default=ROOT)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
        root = args.target.resolve()
        if root.is_file():
            with zipfile.ZipFile(root) as z:
                z.extractall(tmp)
            root = Path(tmp)
        browser = pw.chromium.launch(channel="msedge")
        for width, height in ((1440, 900), (390, 844)):
            errors = []
            page = browser.new_page(viewport=dict(width=width, height=height),
                                    has_touch=width < 960, is_mobile=width < 960)
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.goto((root / "index.html").as_uri())
            page.evaluate("document.getElementById('btnBootEnter').click()")
            check_progress(page)
            check_notebook(page)
            assert not errors, errors
            print(f"PASS {width}x{height}: legacy migration, evidence, dispatch, notes and save round trips")
            page.close()
        browser.close()


if __name__ == "__main__":
    main()
