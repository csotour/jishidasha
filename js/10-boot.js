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
  function isEditableEl(el) {
    if (!el) return false;
    if (el.isContentEditable) return true;
    const tag = (el.tagName || "").toUpperCase();
    if (tag === "TEXTAREA" || tag === "SELECT") return !el.disabled && !el.readOnly;
    if (tag === "INPUT") {
      const t = (el.type || "text").toLowerCase();
      if (["checkbox", "radio", "button", "submit", "reset", "range"].includes(t)) return false;
      return !el.disabled && !el.readOnly;
    }
    return false;
  }

  let lastPaneNarrow = window.matchMedia("(max-width: 960px)").matches;
  let lastPaneWidth = window.innerWidth;
  let paneResizeTimer = null;
  window.addEventListener("resize", () => {
    const narrow = window.matchMedia("(max-width: 960px)").matches;
    const editing = isEditableEl(document.activeElement);
    if (editing && narrow === lastPaneNarrow) return;
    if (narrow === lastPaneNarrow && Math.abs(window.innerWidth - lastPaneWidth) < 8) return;
    lastPaneNarrow = narrow;
    lastPaneWidth = window.innerWidth;
    if (paneResizeTimer) clearTimeout(paneResizeTimer);
    paneResizeTimer = setTimeout(() => {
      if (isEditableEl(document.activeElement) && window.matchMedia("(max-width: 960px)").matches === lastPaneNarrow) return;
      renderPanes();
    }, 140);
  });

  // Mobile soft-keyboard ergonomics: release sticky bottom bar & keep focused input scrolled into view
  (function initMobileInputAssist() {
    let blurTimer = null;
    let scrollTimer = null;
    const ensureFocusedVisible = () => {
      if (!window.matchMedia || !window.matchMedia("(max-width: 960px)").matches) return;
      const ae = document.activeElement;
      if (!isEditableEl(ae)) return;
      if (scrollTimer) clearTimeout(scrollTimer);
      scrollTimer = setTimeout(() => {
        if (document.activeElement === ae && typeof ae.scrollIntoView === "function") {
          try {
            const sp = ae.scrollIntoView({ block: "center", behavior: "auto" });
            if (sp && typeof sp.catch === "function") sp.catch(() => {});
          } catch (e) {}
        }
      }, 160);
    };
    const onFocusEnter = (e) => {
      if (!isEditableEl(e.target)) return;
      if (blurTimer) { clearTimeout(blurTimer); blurTimer = null; }
      document.body.classList.add("kbd-open");
      ensureFocusedVisible();
    };
    const onFocusLeave = () => {
      if (blurTimer) clearTimeout(blurTimer);
      blurTimer = setTimeout(() => {
        if (!isEditableEl(document.activeElement)) {
          document.body.classList.remove("kbd-open");
        }
      }, 120);
    };
    document.addEventListener("focusin", onFocusEnter);
    document.addEventListener("focus", onFocusEnter, true);
    document.addEventListener("focusout", onFocusLeave);
    document.addEventListener("blur", onFocusLeave, true);
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", ensureFocusedVisible);
    }
  })();

  renderAll();
