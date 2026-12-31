"""Real mouse/touch notes UI with isolated save and malformed-input fixtures."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
OUT = Path(os.getenv("TRILOGY_RESULTS", ROOT / "archive" / "pencheck"))


def check(browser, game, width):
    mobile = width < 700
    height = 844 if mobile else 768
    page = browser.new_page(viewport={"width": width, "height": height}, is_mobile=mobile, has_touch=mobile)
    page.set_default_timeout(4200)
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.on("dialog", lambda dialog: dialog.accept())
    page.goto((Path(os.getenv("JISHI_ROOT", ROOT)).resolve() / "index.html").as_uri())
    loc = page.locator
    ev = page.evaluate
    j = game == "jishi"

    def hit(q):
        if mobile:
            loc(q).tap()
        else:
            loc(q).click()

    if j:
        hit("#btnBootEnter")
        entry = ".tui-top-l [data-pen-notes]"
    else:
        hit("#btn-boot-skip")
        hit("#start-btn")
        hit('.sm-item[data-open="win-sms"]')
        entry = "#win-sms [data-pen-notes]"
    if not j:
        loc("#boot-screen").wait_for(state="hidden")
    page.screenshot(path=OUT / f"{game}-{width}-entry.png")
    hit(entry)
    field = loc(".pen-sheet textarea")
    expect(field).to_be_visible()
    assert not field.input_value()
    value = "证词比对\n112233　名字待核对\n<em>仅为推测</em>"
    page.keyboard.insert_text(value)
    assert not loc(".pen-sheet em").count()

    def select(a, b):
        field.evaluate("(f, range) => {f.focus(); f.setSelectionRange(...range)}", [a,b])

    select(5, 9)
    if mobile:
        hit('.pen-tools [data-bit="1"]')
    else:
        page.keyboard.press("Control+b")
    hit('.pen-tools [data-bit="2"]')
    expect(loc(".ink-3")).to_have_text("1122")
    assert not loc(".pen-sheet em").count()
    select(7, 9)
    hit('.pen-tools [data-bit="0"]')
    expect(loc(".ink-3")).to_have_text("11")
    hit(".pen-tools [data-undo]")
    expect(loc(".ink-3")).to_have_text("1122")
    hit(".pen-tools [data-redo]")
    expect(loc(".ink-3")).to_have_text("11")
    select(5, 5)
    page.keyboard.insert_text("1")
    assert ev("state.penNotes.ink") == "00000033"
    page.keyboard.press("Backspace")
    assert ev("state.penNotes.ink") == "0000033"
    select(12, 14)
    hit('.pen-tools [data-bit="2"]')
    select(0, 4)
    hit('.pen-tools [data-bit="1"]')
    select(len(value), len(value))
    page.screenshot(path=OUT / f"{game}-{width}.png")
    saved = ev("state.penNotes")
    hit(".pen-head [data-case-index]")
    expect(loc(".case-index")).to_be_visible()
    hit(".case-index header button")
    expect(field).to_have_value(value)
    select(0, 0)
    cdp = page.context.new_cdp_session(page)
    cdp.send("Input.imeSetComposition", {"text":"xian", "selectionStart":4, "selectionEnd":4})
    cdp.send("Input.insertText", {"text":"线"})
    assert field.input_value() == "线" + value
    assert ev("state.penNotes.ink") == '0' + saved["ink"]
    page.keyboard.press("Control+z")
    assert ev("state.penNotes") == saved, (saved, ev("state.penNotes"))
    select(len(value), len(value))
    page.keyboard.insert_text("\n这是重复数字 112233 以及长行文字。" * 60)
    page.set_viewport_size({"width": width, "height": 360})
    field.evaluate("(f) => f.scrollTop=f.scrollHeight")
    page.wait_for_timeout(180)
    assert ev("""() => {
      const d = document.querySelector('.pen-pad'), t = d.querySelector('textarea');
      const m = d.querySelector('.pen-sheet div');
      return d.scrollWidth <= d.clientWidth+1 && d.getBoundingClientRect().bottom <= innerHeight
        && Math.abs(m.offsetHeight - t.scrollHeight) <= 2 && t.scrollTop>0;
    }""")
    page.keyboard.press("Control+z")
    assert ev("state.penNotes") == saved, (saved, ev("state.penNotes"))
    page.set_viewport_size({"width": width, "height": height})
    select(3, 3)
    hit(".pen-head [data-back]")
    loc(".pen-pad").wait_for(state="detached")
    hit(entry)
    assert field.evaluate("f=>f.selectionStart") == 3
    hit(".pen-head [data-back]")
    loc(".pen-pad").wait_for(state="detached")
    page.reload()
    assert ev("state.penNotes") == saved, (saved, ev("state.penNotes"))
    restore = "hydrate" if j else "sanitizeState"
    assert ev(restore + "({}).penNotes") == {"text":"","ink":""}
    assert ev(restore + "({penNotes:{text:'abc',ink:'3x1xx'}}).penNotes.ink") == "301"
    if j:
        ev("""() => {
          document.querySelector('#btnBootEnter').click();
          document.querySelector('#btnSave').click();
          const code = document.querySelector('#exportBox').value;
          state.penNotes = PenNotes.read();
          document.querySelector('#importBox').value = code;
          document.querySelector('#btnImportSave').click();
        }""")
    else:
        ev("()=>{renderSaveWindow(); document.querySelector('#btn-export-save').click()}")
        page.wait_for_function("document.querySelector('#save-feedback').textContent.includes('已生成')")
        ev("()=>{state.penNotes = PenNotes.read(); document.querySelector('#btn-import-save').click()}")
        page.wait_for_function("document.querySelector('#save-feedback').textContent.includes('已恢复')")
    assert ev("state.penNotes") == saved, (saved, ev("state.penNotes"))
    # Reopen a long draft after looking away, without a reload.
    ev("()=>{state.penNotes.text='记录\\n'.repeat(100);PenNotes.open(state.penNotes,()=>true)}")
    field.evaluate("f=>{f.setSelectionRange(100,100);f.scrollTop=440}")
    page.wait_for_timeout(60)
    hit(".pen-head [data-back]")
    loc(".pen-pad").wait_for(state="detached")
    ev("PenNotes.open(state.penNotes,()=>true)")
    assert field.evaluate("f=>f.scrollTop") == 440, field.evaluate("f=>f.scrollTop")
    assert not errors, errors
    page.close()
    print(game, width, "PASS")


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge")
        for game in ("jishi",):
            for width in (390, 1366, 320):
                check(browser, game, width)
        browser.close()
