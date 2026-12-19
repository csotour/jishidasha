"use strict";

  // Unified Boot (bootOverlay handles 1994 prologue + 1997 dial-up)
  (function runBoot() {
    const sc = document.getElementById("bootScreen");
    if (sc) sc.classList.add("gone");
    document.getElementById("btnWinClose")?.addEventListener("click", () => {
      tone("err"); setStatus("东海地检署 06:00 查封倒计时未结束，只读取证会话不可强行中止。", "err");
    });
  })();

  window.addEventListener("resize", renderPanes);
  renderAll();
