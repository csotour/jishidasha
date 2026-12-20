"use strict";

  // Unified Boot (bootOverlay handles 1994 prologue + 1997 dial-up)
  (function runBoot() {
    const sc = document.getElementById("bootScreen");
    if (sc) sc.classList.add("gone");
    document.getElementById("btnWinClose")?.addEventListener("click", () => {
      tone("err"); setStatus("东海地检署 06:00 查封倒计时未结束，只读取证会话不可强行中止。", "err");
    });
  })();

  // Only re-render panes when width or the 960px split breakpoint actually changes.
  // Mobile soft-keyboard show/hide only changes viewport height; rebuilding innerHTML would destroy
  // the focused <input>/<textarea> and instantly dismiss the keyboard (player video bug).
  let lastPaneNarrow = window.matchMedia("(max-width: 960px)").matches;
  let lastPaneWidth = window.innerWidth;
  let paneResizeTimer = null;
  window.addEventListener("resize", () => {
    const narrow = window.matchMedia("(max-width: 960px)").matches;
    const ae = document.activeElement;
    const editing = !!(ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName));
    if (editing && narrow === lastPaneNarrow) return;
    if (narrow === lastPaneNarrow && window.innerWidth === lastPaneWidth) return;
    lastPaneNarrow = narrow;
    lastPaneWidth = window.innerWidth;
    if (paneResizeTimer) clearTimeout(paneResizeTimer);
    paneResizeTimer = setTimeout(() => renderPanes(), 120);
  });
  renderAll();
