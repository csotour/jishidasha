"""Replay a v3.9.2 reader's unfinished ledger through the visible UI.

Run python qa/check_ledger_reader.py [screenshot_directory] with Playwright and Edge.
The historical game runs from a temporary extraction. Each import gets a fresh context.
"""
import argparse
import re
import tempfile
import zipfile
import os
from pathlib import Path

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
SCREENS = ((320, 568), (360, 640), (390, 844), (1366, 820))
READER = "131313222433"
LABELS = ("建楼资金", "庇护资金", "正常业务", "不另计入")
MARKS = ("[建楼]", "[庇护]", "[正常]", "[不另计]")


def export_old_game(browser, directory):
    with zipfile.ZipFile(ROOT / "jishidasha-qiandao-v3.9.2.zip") as archive:
        archive.extractall(directory)
    page = browser.new_page(viewport={"width": 1366, "height": 820})
    page.set_default_timeout(6000)
    control = page.locator
    page.goto((directory / "index.html").as_uri())
    control("#btnBootEnter").click()
    control("[data-doc=js07]").click()
    for step in (5, 5, 1):
        control(f'[data-clk="{step}"]').click()
    control("[data-role=apply-clk]").click()
    control("[data-doc=js10]").click()
    control("[data-plc-cmd]").fill("JS-0412 12M")
    control("[data-plc-cmd]").press("Enter")
    control("[data-doc=js11]").click()
    control('.ascii-row[data-pidx="4"]').click()
    control("[data-role=clip-pwr]").click()
    control("#btnNote").click()
    control("#seal1DeathTime").fill("2142")
    control("[data-claim=pressOrder]").select_option("print108")
    control("#btnSeal1").click()
    control("#btnCutClose").click()

    # The original client records option 4 separately from an untouched row.
    for i, digit in enumerate(READER):
        if i:
            page.keyboard.press("ArrowDown")
        page.keyboard.press(digit)
    page.keyboard.press("F8")
    assert control(".ledger-feedback").is_visible()
    assert not control("[data-doc=eq18f]").count()
    control("#btnSave").click()
    code = control("#exportBox").input_value()
    assert code
    page.close()
    return code


def replay(browser, code, width, height, output):
    mobile = width < 960
    page = browser.new_page(viewport={"width": width, "height": height},
                            is_mobile=mobile, has_touch=mobile)
    page.set_default_timeout(6000)
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    pane = page.locator("#paneABody")
    feedback = pane.locator(".ledger-feedback")
    verify = pane.locator("[data-role=verify-ledger]")

    def hit(button, shortcut=None):
        if mobile:
            button.tap()
        elif shortcut:
            page.keyboard.press(shortcut)
        else:
            button.click()

    def shot(tag):
        if output:
            page.screenshot(path=output / f"{width}-{tag}.png", animations="disabled")

    def check_rows(digits):
        marks = pane.locator(".ledger-row .row-mark").all_text_contents()
        assert marks == [MARKS[int(d) - 1] for d in digits], (width, marks)
        assert pane.locator(".ledger-row.sel").get_attribute("data-lidx") == "11"

    page.goto((Path(os.getenv("JISHI_ROOT", ROOT)).resolve() / "index.html").as_uri())
    hit(page.locator("#btnBootEnter"))
    hit(page.locator("#btnSave"))
    page.locator("#importBox").fill(code)
    hit(page.locator("#btnImportSave"))
    assert not page.locator("#saveModal").is_visible(), page.locator("#saveErr").text_content()
    page.reload()
    check_rows(READER)
    assert verify.is_enabled()
    buttons = pane.locator("[data-set-tag]").all_text_contents()
    assert [re.sub(r"[\s1-4]", "", t) for t in buttons] == list(LABELS), (width, buttons)
    pane.evaluate("el => el.scrollTop = 0")
    shot("top")
    assert all(s in pane.locator(".ledger-scope").inner_text() for s in ("五海", "1985.11", "1987.07"))
    hit(page.locator("#btnNote"), "F5")
    assert "只有「不另计入」可留空" in pane.inner_text()
    hit(pane.locator("[data-source-doc=ledger]"))
    check_rows(READER)

    hit(verify, "F8")
    message = feedback.inner_text()
    assert feedback.is_visible() and all(s in message for s in LABELS[2:]), (width, message)
    assert not re.search(r"L-\d|BW-|att0", message) and not page.locator("[data-doc=eq18f]").count()
    check_rows(READER)
    shot("error")
    if mobile:
        hit(page.locator("#btnFont"))
        hit(verify)
        shot("large")
        bounds = pane.evaluate("""p => {
            const rect = s => p.querySelector(s).getBoundingClientRect();
            const row = rect('.ledger-row.sel');
            return [row.top - rect('.ledger-scope').bottom, rect('.ledger-actions').top - row.bottom];
        }""")
        assert min(bounds) >= 0, (width, bounds)
        hit(page.locator("#btnFont"))
        hit(verify)
    top = pane.evaluate("el => el.scrollTop")
    hit(pane.locator("[data-ledger-terms]"))
    modal = page.locator("#ledgerTermsModal")
    assert modal.is_visible() and not re.search(r"L-\d", modal.inner_text())
    shot("terms")
    hit(page.locator("#btnTermsClose"))
    assert not modal.is_visible() and feedback.is_visible() and feedback.inner_text() == message
    assert abs(pane.evaluate("el => el.scrollTop") - top) <= 1, width
    check_rows(READER)

    # Check the note from the source as well, without losing the document on return.
    hit(pane.locator("[data-compare-toggle]"))
    hit(pane.locator("[data-cmp-att=att02]"))
    other = page.locator("#paneBBody")
    hit(other.locator("[data-ledger-terms]"))
    assert "并账" in modal.inner_text()
    page.keyboard.press("Escape")
    assert not modal.is_visible() and "购地" in other.locator("h1").inner_text()
    if mobile:
        hit(page.locator("#mptTabA"))
    assert abs(pane.evaluate("el => el.scrollTop") - top) <= 1
    check_rows(READER)

    if not mobile:
        hit(page.locator("#btnSwap"))
        assert other.locator(".ledger-screen").is_visible()
        page.keyboard.press("ArrowUp")
        page.keyboard.press("2")
        assert other.locator(".ledger-row.sel .row-mark").text_content() == MARKS[1]
        page.keyboard.press("3")
        page.keyboard.press("ArrowDown")
        page.keyboard.press("F8")
        assert other.locator(".ledger-feedback").inner_text() == message
        hit(page.locator("#btnSplit"))
        page.keyboard.press("ArrowUp")
        page.keyboard.press("4")
        hit(page.locator("#btnSplit"))
        hit(page.locator("#btnSwap"))
        check_rows(READER)
    elif width == 390:
        for w, h in [(568, 320), (740, 360)]:
            # Width changes replace both document nodes after the resize debounce.
            previous = pane.locator(".ledger-screen").element_handle()
            page.set_viewport_size(dict(width=w, height=h))
            page.wait_for_function("old => !old.isConnected", arg=previous)
            page.wait_for_function("getComputedStyle(document.querySelector('#paneABody .ledger-actions')).position === 'relative'")
            pane.evaluate("p => p.scrollTop = p.scrollHeight")
            toggle = pane.locator("[data-compare-toggle]")
            hit(toggle)
            menu = pane.locator(".compare-tray")
            shot(f"landscape-{w}")
            assert menu.evaluate("""tray => {
                const bounds = tray.closest('.pane-body').getBoundingClientRect();
                const first = tray.querySelector('[data-cmp-att]').getBoundingClientRect();
                const box = tray.getBoundingClientRect();
                return first.top >= bounds.top && first.bottom <= Math.min(bounds.bottom, box.bottom)
                    && tray.querySelectorAll('.compare-group').length === 4 && tray.querySelectorAll('[data-cmp-att]').length === 9;
            }"""), (w, menu.bounding_box(), pane.bounding_box())
            hit(menu.locator("[data-cmp-att=att08]"))
            assert "催缴" in other.locator("h1").inner_text()
            hit(page.locator("#mptTabA"))
            check_rows(READER)
        previous = pane.locator(".ledger-screen").element_handle()
        page.set_viewport_size(dict(width=width, height=height))
        page.wait_for_function("old => !old.isConnected", arg=previous)

    # Use the row controls even on the smallest viewport where the toolbar is sticky.
    current = 11
    for target in (3, 10, 11):
        step = 1 if current < target else -1
        for _ in range(abs(target - current)):
            hit(pane.locator(f'[data-step="{step}"]'))
        assert pane.locator(".ledger-row.sel").get_attribute("data-lidx") == str(target)
        hit(pane.locator('[data-set-tag=""]'))
        current = target
    check_rows("131413222444")
    hit(verify, "F8")
    assert verify.is_disabled() and page.locator("[data-doc=eq18f]").count()
    hit(page.locator("#btnNote"), "F5")
    assert page.locator("#seal2Amount").input_value() == "12.00"
    assert page.locator("#seal2Platform").input_value() == "LIGHTHOUSE-HK"
    assert not errors, (width, errors)
    print(f"PASS {width}x{height} v3.9.2 ledger, terms, correction and notebook")
    page.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, nargs="?")
    output = parser.parse_args().output
    if output:
        output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
        with pw.chromium.launch(channel="msedge") as browser:
            code = export_old_game(browser, Path(tmp))
            for width, height in SCREENS:
                replay(browser, code, width, height, output)


if __name__ == "__main__":
    main()
