"use strict";

  /* =========================================================
     SHELL RENDER & WIRING
     ========================================================= */
  function renderTree() {
    const box = document.getElementById("treeBox");
    const archiveOpen = box.querySelector(".old-files")?.open || REFERENCE_IDS.includes(state.paneA)
      || (state.splitOpen && REFERENCE_IDS.includes(state.paneB));
    box.innerHTML = getCatalog().map((g, index) => `
      ${g.archive ? `<details class="old-files" ${archiveOpen ? "open" : ""}><summary class="dir-hdr">1994 旧档　2 件</summary>` :
        `<div class="dir-hdr">${esc(g.dir)}　${DIR_LABELS[index]}</div>`}
      ${g.items.map((it, itemIndex) => {
        const act = state.paneA === it.id;
        const pin = state.splitOpen && state.paneB === it.id;
        const unread = !state.seen[it.id] && !act && !pin;
        const group = g.dir === "\\04_ACT2_LEDGER" ? ledgerAttachmentGroup(it.id) : "";
        const showGroup = group && (!itemIndex || ledgerAttachmentGroup(g.items[itemIndex - 1].id) !== group);
        return `
          ${showGroup ? `<div class="dir-group" data-ledger-group="${esc(group)}">${esc(group)}</div>` : ""}
          <button type="button" class="dir-file ${act ? "active" : ""} ${pin ? "pinned" : ""} ${unread ? "unread" : ""}" data-doc="${it.id}">
            <span>${unread && (index >= 4 && !g.archive || NIGHT_NOTICES.includes(it.id) ||
              ["js09","js10","js11","js12","js06","js_kang_log","cctv17"].includes(it.id)) ? '<small class="new-file" aria-label="新文件"></small>' : ""}${esc(it.name)}</span>
            <span class="ext">${/^att\d+$/.test(it.id) ? esc(it.id) + " " : ""}${esc(it.ext)}</span>
          </button>
        `;
      }).join("")}
      ${g.archive ? "</details>" : ""}
    `).join("");

    box.querySelectorAll("[data-doc]").forEach((b) => b.addEventListener("click", () => openDoc(b.getAttribute("data-doc"))));
    document.getElementById("clipCount").textContent = String(state.clips.length);
    renderRecentFiles();
  }
  function renderRecentFiles() {
    const recentBox = document.getElementById("recentFiles");
    const recentList = document.getElementById("recentList");
    const recent = recentDocumentIds();
    const catalog = getCatalog().flatMap(g => g.items);
    recentBox.hidden = !recent.length;
    document.getElementById("recentCount").textContent = String(recent.length);
    recentList.innerHTML = recent.map(id => {
      const it = catalog.find(item => item.id === id);
      const pin = state.splitOpen && state.paneB === id;
      return `<button type="button" class="dir-file ${pin ? "pinned" : ""}" data-recent-doc="${id}" title="${esc(getPath(id))}"><span>${esc(it.name)}</span><span class="ext">${/^att\d+$/.test(id) ? esc(id) + " " : ""}${esc(it.ext)}</span></button>`;
    }).join("");
    recentList.querySelectorAll("[data-recent-doc]").forEach(b => b.addEventListener("click", () => openDoc(b.dataset.recentDoc)));
  }

  // Keep the two live panes independent, and remember each document when it leaves a pane.
  const deskPanes = ["paneABody", "paneBBody"].map(id => document.getElementById(id));
  let owner = null;
  function readingKey(id) {
    const u = state.unlocked;
    const stage = id === "dossier" ? (u.act2Sealed ? 3 : u.act1Sealed ? 2 : u.mounted12M ? "1c" : u.eastSynced ? "1b" : 1) :
      id === "endingView" ? state.ending : "";
    return "doc_" + id + stage;
  }
  function rememberPane(el) {
    if (owner !== state || !el.clientHeight || !el.dataset.book || el._restorePending) return;
    const top = Math.round(el.scrollTop);
    if (top < 0 || state.reading[el.dataset.book] === top) return false;
    state.reading[el.dataset.book] = top;
    return true;
  }
  function restorePane(el) {
    if (!el.clientHeight || !el.dataset.book) return;
    const key = el.dataset.book;
    const top = el._restorePending ?? state.reading[key];
    if (top == null) return;
    el.scrollTop = top;
    delete el._restorePending;
    if (el.scrollTop + 1 < top) {
      const waiting = [...el.querySelectorAll("img")].filter(img => !img.complete);
      if (waiting.length) {
        el._restorePending = top;
        for (const img of waiting) {
          const resume = () => {
            if (el.contains(img) && el.dataset.book === key && el._restorePending != null) restorePane(el);
          };
          img.addEventListener("load", resume, {once:true});
          img.addEventListener("error", resume, {once:true});
        }
      }
    }
  }
  for (const pane of deskPanes) {
    pane.addEventListener("scroll", () => {
      if (rememberPane(pane)) saveStateDebounced();
    }, { passive:true });
    for (const type of ["wheel","touchstart","pointerdown"]) {
      pane.addEventListener(type, () => { delete pane._restorePending; }, {passive:true});
    }
  }
  function paintDocument(el, id) {
    const key = readingKey(id);
    const same = el.dataset.book === key;
    const last = same && el.clientHeight ? el.scrollTop : state.reading[key];
    el.dataset.book = key;
    delete el._restorePending;
    renderContent(el, id);
    if (last != null) {
      el._restorePending = last;
      restorePane(el);
    }
  }
  function showMobilePane(tab) {
    deskPanes.forEach(rememberPane);
    mobilePaneTab = tab;
    rememberDocument(tab === "a" ? state.paneA : state.paneB);
    renderRecentFiles();
    saveStateDebounced();
    document.getElementById("stagePanes").classList.toggle("mobile-show-b", tab === "b");
    document.getElementById("mptTabA").classList.toggle("on", tab === "a");
    document.getElementById("mptTabB").classList.toggle("on", tab === "b");
    restorePane(deskPanes[tab === "a" ? 0 : 1]);
  }

  function renderPanes() {
    if (owner !== state) {
      owner = state;
      for (const pane of deskPanes) {
        delete pane.dataset.book;
        delete pane.dataset.currentDoc;
        delete pane._restorePending;
      }
      navHist.splice(0, navHist.length, state.paneA); navPos = 0;
      mobilePaneTab = "a";
      dispatchAbandonPending = false;
    } else deskPanes.forEach(rememberPane);
    const avail = getAvailableIds();
    if (!avail.has(state.paneA)) state.paneA = "js04";
    if (state.paneB && !avail.has(state.paneB)) state.paneB = null;

    document.getElementById("paneAPath").textContent = archiveLabel(state.paneA) + " · " + getPath(state.paneA);
    if (navHist[navPos] !== state.paneA) recordNavigation(state.paneA);

    const pb = document.getElementById("paneB");
    const isNarrow = !!(window.matchMedia && window.matchMedia("(max-width: 960px)").matches);
    const hasB = !!(state.splitOpen && state.paneB);
    const showB = hasB && !isNarrow;
    pb.classList.toggle("hidden", !showB);
    if (hasB) document.getElementById("paneBPath").textContent = archiveLabel(state.paneB) + " · " + getPath(state.paneB);
    // Mobile (<=960px) dual-pane tabs: keep both panes mounted, switch visibility without losing scroll/inputs
    const tabsEl = document.getElementById("mobilePaneTabs");
    const stageEl = document.getElementById("stagePanes");
    if (!hasB) mobilePaneTab = "a";
    if (tabsEl && stageEl) {
      tabsEl.hidden = !hasB;
      stageEl.classList.toggle("mobile-show-b", hasB && mobilePaneTab === "b");
      const shortName = (id) => {
        const it = getCatalog().flatMap((g) => g.items).find((x) => x.id === id);
        return String((it && it.name) || id || "").slice(0, 9);
      };
      const ta = document.getElementById("mptTabA");
      const tb = document.getElementById("mptTabB");
      if (ta) { ta.textContent = "主栏 · " + shortName(state.paneA); ta.classList.toggle("on", mobilePaneTab === "a"); }
      if (tb) { tb.textContent = "对照 · " + shortName(state.paneB); tb.classList.toggle("on", mobilePaneTab === "b"); }
    }
    paintDocument(deskPanes[0], state.paneA);
    if (hasB) paintDocument(deskPanes[1], state.paneB);
    const pinRightBtn = document.getElementById("btnPinRight");
    if (pinRightBtn) pinRightBtn.textContent = isNarrow ? "[放到对照栏]" : "[放到右栏]";

    const tbClk = document.getElementById("tbClock");
    tbClk.textContent = state.unlocked.eastSynced ? "东翼:+11m" : "东翼:原始";
    tbClk.className = "tui-sig" + (state.unlocked.eastSynced ? " ok" : "");

    document.getElementById("tbLedger").style.display = state.unlocked.act2Verified ? "inline" : "none";
    const tbTemp = document.getElementById("tbTemp");
    if (state.unlocked.act2Sealed) { tbTemp.style.display = "inline"; tbTemp.textContent = "| B2:-11℃"; }
    else if (state.seen.g08) { tbTemp.style.display = "inline"; tbTemp.textContent = "| B2:-4℃"; }
    else { tbTemp.style.display = "none"; tbTemp.textContent = ""; }
    document.getElementById("tbTrace").style.display = state.unlocked.mounted12M ? "inline" : "none";

    const ft = state.ending ? "1997-11-22 06:00 KST"
      : state.unlocked.b2Solved ? "1997-11-22 04:30 KST"
      : state.unlocked.act2Sealed ? "1997-11-22 02:50 KST"
      : state.unlocked.act2Verified ? "1997-11-22 02:26 KST"
      : state.unlocked.act1Sealed ? "1997-11-22 01:15 KST"
      : state.unlocked.mounted12M ? STATIC_DOCS.js06.metaR
      : "1997-11-21 23:45 KST";
    document.getElementById("footTime").textContent = ft;

    const split = document.getElementById("btnSplit");
    split.textContent = state.paneA === "js07" && !state.unlocked.eastSynced ? "[分屏]" : "[F2 分屏]";
    document.getElementById("btnSplit").classList.toggle("on", !!state.splitOpen);
    document.getElementById("btnSound").textContent = state.soundOn ? "[音:开]" : "[音:关]";
    document.getElementById("btnHum").textContent = (state.humOn && state.soundOn) ? "[低鸣:开]" : "[低鸣:关]";
    document.getElementById("btnFont").classList.toggle("on", !!state.largeFont);
    document.body.classList.toggle("large-font", !!state.largeFont);
    const btnEye = document.getElementById("btnEye");
    if (btnEye) {
      btnEye.classList.toggle("on", !!state.eyeCare);
      btnEye.textContent = state.eyeCare ? "[护眼:开]" : "[护眼]";
    }
    document.body.classList.toggle("eye-care", !!state.eyeCare);
    const btnStrict = document.getElementById("btnStrict");
    if (btnStrict) {
      btnStrict.classList.toggle("on", !!state.strictMode);
      btnStrict.textContent = state.strictMode ? "[核查:严格]" : "[核查:标准]";
      btnStrict.setAttribute("aria-pressed", String(state.strictMode));
    }
    document.getElementById("btnCRT").textContent = state.crtOn ? "[扫描:开]" : "[扫描:关]";
    document.body.classList.toggle("crt", !!state.crtOn);
    document.getElementById("bootOverlay").classList.toggle("hidden", !!state.bootSeen);
    updateNavButtons();
    syncHum();
  }

  function renderAll() { renderTree(); renderPanes(); }

  // Source references in receipts use the ordinary navigation stack.
  document.getElementById("stagePanes").addEventListener("click", e => {
    const link = e.target.closest("[data-source-doc]");
    if (!link || !getAvailableIds().has(link.dataset.sourceDoc)) return;
    openDoc(link.dataset.sourceDoc);
    if (link.dataset.sourceDoc === "js_note" && state.unlocked.eastSynced) {
      const pane = deskPanes[0];
      const target = pane.querySelector("[data-print-queue]");
      if (!target) return;
      delete pane._restorePending;
      const locate = () => {
        if (!target.isConnected) return;
        pane.scrollTop += target.getBoundingClientRect().top - pane.getBoundingClientRect().top - 16;
      };
      locate();
      const photo = pane.querySelector("img");
      if (photo && !photo.complete) photo.addEventListener("load", locate, {once:true});
    }
  });

  document.getElementById("findForm").addEventListener("submit", (e) => {
    e.preventDefault(); runFind(document.getElementById("findInput").value);
  });
  document.getElementById("btnMobDir").addEventListener("click", () => {
    const dp = document.getElementById("dirPane");
    dp.classList.toggle("open");
    if (dp.classList.contains("open")) noteOverlayOpen("dirPane"); else noteOverlayClose("dirPane");
  });
  document.getElementById("btnSplit").addEventListener("click", () => {
    tone("click"); state.splitOpen = !state.splitOpen;
    if (state.splitOpen && !state.paneB) state.paneB = state.paneA === "js01" ? "js04" : "js01";
    saveState(); renderPanes();
  });
  const NON_PIN_RIGHT_DOCS = new Set(["dossier", "board", "dispatch", "find", "endingView"]);
  document.getElementById("btnPinRight").addEventListener("click", () => {
    if (NON_PIN_RIGHT_DOCS.has(state.paneA)) {
      tone("err"); setStatus("当前工作台仅支持在主栏操作，请选择原始卷宗或日志放到对照栏。", "err");
      return;
    }
    tone("click"); state.paneB = state.paneA; state.splitOpen = true;
    const narrow = !!(window.matchMedia && window.matchMedia("(max-width: 960px)").matches);
    mobilePaneTab = narrow ? "b" : "a";
    saveState(); renderAll();
    setStatus(narrow ? "已放到「对照」页签，点顶部「主栏」页签即可切回。" : "已放到右栏对照。");
  });
  const swapPanes = () => {
    if (!state.paneB) return;
    if (NON_PIN_RIGHT_DOCS.has(state.paneA)) {
      tone("err"); setStatus("当前工作台仅支持在主栏显示，请先切至卷宗后再互换。", "err");
      return;
    }
    tone("click"); const t = state.paneA; state.paneA = state.paneB; state.paneB = t; rememberDocument(state.paneA);
    saveState(); renderAll();
  };
  document.getElementById("btnSwap").addEventListener("click", swapPanes);
  document.getElementById("mptSwap")?.addEventListener("click", swapPanes);
  document.getElementById("mptTabA")?.addEventListener("click", () => { tone("click"); showMobilePane("a"); });
  document.getElementById("mptTabB")?.addEventListener("click", () => { tone("click"); showMobilePane("b"); });
  document.getElementById("btnCloseB").addEventListener("click", () => {
    tone("click"); mobilePaneTab = "a"; state.splitOpen = false; saveState(); renderPanes();
  });
  document.getElementById("btnNavBack").addEventListener("click", () => navGo(-1));
  document.getElementById("btnNavFwd").addEventListener("click", () => navGo(1));
  document.getElementById("btnBoard").addEventListener("click", () => openDoc("board"));
  document.getElementById("btnPinBoard").addEventListener("click", () => pinToBoard(state.paneA));
  document.getElementById("btnCutClose").addEventListener("click", () => { tone("click"); closeCutscene(); });
  document.getElementById("btnNote").addEventListener("click", () => openDoc("dossier"));
  document.getElementById("btnFootNote").addEventListener("click", () => openDoc("dossier"));
  document.getElementById("btnSound").addEventListener("click", () => {
    state.soundOn = !state.soundOn; saveState(); renderPanes();
    setStatus(state.soundOn ? "蜂鸣音已开。" : "已静音。");
  });
  document.getElementById("btnCRT").addEventListener("click", () => {
    tone("click"); state.crtOn = !state.crtOn; saveState(); renderPanes();
  });


  // Boot overlay
  document.getElementById("btnBootEnter").addEventListener("click", () => {
    state.bootSeen = true;
    playHandshake();
    saveState();
    renderAll();
    setStatus("已接入 JISE-NET v3.2（RAID 1 只读镜像挂载完成）。", "ok");
  });

  // Font & Ambient Hum
  document.getElementById("btnFont").addEventListener("click", () => {
    tone("click"); state.largeFont = !state.largeFont; saveState(); renderPanes();
  });
  document.getElementById("btnEye")?.addEventListener("click", () => {
    tone("click"); state.eyeCare = !state.eyeCare; saveState(); renderPanes();
    setStatus(state.eyeCare ? "已开启暖色护眼模式。" : "已切回标准终端配色。");
  });
  function renderAuditMode() {
    document.getElementById("auditMode").textContent = state.strictMode ? "当前为严格核查" : "当前为标准核查";
    document.getElementById("btnAuditMode").textContent = state.strictMode ? "切回标准" : "切换到严格";
    document.getElementById("auditEligibility").textContent = state.usedAssistInRun
      ? "本轮已用过辅助或中途切换过模式，不能新增全程严格留档。"
      : state.unlocked.eastSynced
        ? "校时后切换模式，本轮将无法新增全程严格留档。"
        : "如需全程严格留档，请在校时前开启严格核查并保持到发稿。";
  }
  function toggleStrictMode() {
    tone("click");
    if (state.unlocked.eastSynced) state.usedAssistInRun = true;
    state.strictMode = !state.strictMode;
    state.ledgerErr = "";
    saveState(); renderPanes(); renderAuditMode();
    const midNote = state.strictMode && state.usedAssistInRun ? "（本轮已中途推进或用过辅助，不计入全程严格归档留档）" : "";
    setStatus(state.strictMode ? `严格核查已关闭同义词联想、第 3 级答案提示和终审时间自动带入。${midNote}` : "已切回标准核查口径。");
  }
  document.getElementById("btnStrict").addEventListener("click", toggleStrictMode);
  document.getElementById("btnAuditMode").addEventListener("click", toggleStrictMode);
  document.getElementById("revealFlash")?.addEventListener("click", function () {
    clearTimeout(this._t); this.classList.remove("show"); noteOverlayClose("revealFlash");
  });
  document.getElementById("btnHum").addEventListener("click", () => {
    if (!state.soundOn) { setStatus("当前已全局静音，请先开启 [音:开]。"); return; }
    state.humOn = !state.humOn; saveState(); renderPanes();
    setStatus(state.humOn ? "机房环境音已开启。" : "机房环境音已关闭。");
  });

  // Hijack modal close
  document.getElementById("btnHijackClose").addEventListener("click", () => {
    tone("click"); document.getElementById("hijackModal").classList.remove("open"); noteOverlayClose("hijackModal");
  });

  // Progressive 3-Level Hint System
  function getHintStageList() {
    const u = state.unlocked;
    return [
      { key: "clock", label: "校时", visible: true, done: !!u.eastSynced },
      { key: "shaft", label: "夹层", visible: !!u.eastSynced, done: !!u.mounted12M },
      { key: "act1", label: "吊篮", visible: !!u.mounted12M, done: !!u.act1Sealed },
      { key: "ledger", label: "账本", visible: !!u.act1Sealed, done: !!u.act2Verified },
      { key: "equity", label: "暗股", visible: !!u.act2Verified, done: !!u.act2Sealed },
      { key: "ghost", label: "封锁/B2", visible: !!u.act2Sealed, done: !!u.b2Solved },
      { key: "seal3", label: "三幕封存", visible: !!u.b2Solved, done: !!u.act3Sealed },
      { key: "dispatch", label: "06:00终审", visible: !!u.act3Sealed, done: !!state.ending }
    ].filter((s) => s.visible);
  }
  function getDefaultHintStageKey() {
    const stages = getHintStageList();
    const current = stages.find((s) => !s.done) || stages[stages.length - 1];
    return current ? current.key : "clock";
  }
  let hintStageKey = "";
  let hintLvl = 0;
  function getHintPack(key) {
    const stage = key || getDefaultHintStageKey();
    if (stage === "clock") return {
      title: "第一幕 · 校准东翼时钟",
      steps: [
        "话单能告诉你哪只钟准。要算东翼差了几分钟，还得找一次有人记得时间的刷卡，再用另一次复核。",
        "对照 \\02_WITNESS\\PARK_SUNGIL.txt 的口述与 \\03_RAW_LOGS\\ACCESS_EAST.log 里朴成日两次刷东翼侧门的原始表显。",
        "东翼门禁比标准时慢约 11 分钟（保安口述约 20:01 签班，东翼流水为 19:50:12）。在东翼门禁流水将偏移量拨到 +11m，点「写入基准」或按 F2。"
      ]
    };
    if (stage === "shaft") return {
      title: "第一幕 · 定位隐藏夹层",
      steps: [
        "总务部说十二楼往上直达十四楼。拿剖面图里普通楼层的层高，跟这两层之间的高差比一比。",
        "对照 \\03_RAW_LOGS\\JS-1986-ARC-07.dwg 的楼层标高/圈数与 \\03_RAW_LOGS\\ELEV_C_PLC.log 的未登记停靠行，并检索牛皮纸箱里的 JS-0412 卡号。",
        "中间无按钮设备井编号为 12M（20.50R / 41.00m）。货梯 C 表显 21:25:10 的未登记停靠与这里相符。在 PLC-CMD> 输入 JS-0412 12M 即可。若先输圈数或标高，停靠层位填 12M。"
      ]
    };
    if (stage === "act1") return {
      title: "第一幕 · 核验吊篮并封存",
      steps: [
        "19F 上天台的铁门整晚无人刷卡，17F 外墙却有新鲜吊篮胶轮擦痕；12M 碎表停在 21:42，之后却还有死者工牌刷开 17F 的记录。",
        "在左侧目录打开 \\03_RAW_LOGS\\PWR_380V_RF.csv（380V 吊篮电流），对照校准后的 ACCESS_EAST.log 与 CAM_12M_DUMP.raw，并参看 KIM_YONGHO.txt 的 19F 墙内副控箱说明。注意：须在电流表格里点选行并用下方按钮摘录，划词复制只是笔记、不算物证。",
        "碎表停在 21:42，17F 刷卡记录校准后是 21:56（慢表 21:45）。门禁只记卡号，谁拿着卡还要查。请在左侧目录打开 \\03_RAW_LOGS\\PWR_380V_RF.csv（380V 吊篮电流），点选表格中 22:15:00 LOAD_DROP（或 22:15:10 回升）那一行，点表格下方「摘录此采样点为物证」（划词复制不算物证）；再回 [F5 手记] 核对 21:42 与 21:56。打印队列提交于标准时 21:54:12，比刷卡早 1 分 48 秒。选好顺序，按 [F9 封存第一幕]（自由判断可选）。"
      ]
    };
    if (stage === "ledger") return {
      title: "第二幕 · 追查 7749 的十二亿",
      steps: [
        "只追 1985 年 11 月到 1987 年 7 月从 7749 转出的 12 亿。账上写着“工程款”，收钱的真是港务局吗？点「对照」查收款人，遇到生词可点「查词」。",
        "先用凭证号查港务局回函、招标与海关水单。再对照购地与土建付款单的日期、金额和并账说明，看看有没有单独付过。工商底档和跨期进出对账能帮你追到下一家。最后翻车成勋的调账记录和离岸催缴电传，分清付款和催款。",
        "这 12 亿里，付给购地及施工方的钱标「建楼资金」，经顾问转进分红池的钱标「庇护资金」。" + LEDGER_RULE + "回主表按 F8 核验。"
      ]
    };
    if (stage === "equity") return {
      title: "第二幕 · 封存暗股结论",
      steps: [
        "12 亿的去向已经查清。当年签字叫停调查的人，在 18F 的名册上能分到钱吗？他有权替公司签字吗？",
        `对照 \\05_18F_SHADOW\\18F_EQUITY_15PCT.raw 的持股比例与签署权限，以及 ${ledgerAttachmentLabel("att05")}、${ledgerAttachmentLabel("att07")} 中的顾问通道和调账备忘。`,
        "在 [F5 手记] 核对 12.00 与 LIGHTHOUSE-HK，选中止侦查令签发人具泰成、15% 按季分红无经营签字权，点击 [F10 封存第二幕]（自由判断可选）。"
      ]
    };
    if (stage === "ghost") return {
      title: "第三幕 · 封锁溯源与 B2 营救",
      steps: [
        "02:30 封锁广播署名 KEEPER_0，但 12F 工位早已离线；B2 冷库门当夜被刷开后卡被暂扣，凌晨又有人从 18F 卡柜取走了它。外线断开后，B2 传真回路仍在发周期脉冲。",
        "对照 g01（广播本地表显）与 g02（会话/备用卡柜流水），以及 g04（蓝复写底联）、g05（更名抄件）和 g06/g07/g08（脉冲、摩斯表、旁路算法）。",
        "慢表 02:30 即标准时 02:41，取备用卡的是徐明泽；寄件人是崔恩贞（郑秀妍）。脉冲译出 8282 / 204，按 11月22日、-11°C 算得 204248，填入 B2 控制台。"
      ]
    };
    if (stage === "seal3") return {
      title: "第三幕 · 封存核验结论",
      steps: [
        "B2 营救参数已转进手记，消防署尚未收到报文。核对门牌和姓名后封存第三幕。",
        "回查 g05 的更名登记与 g06 的脉冲门号，核对你写在第三幕结论里的姓名与门牌是否一致。",
        "在 [F5 手记] 核对从控制台带入的寄件人与门牌，点击 [F11 封存第三幕]（自由判断可选，也可从 F4 导出亲手批注）。"
      ]
    };
    return {
      title: "第四幕 · 06:00 双线终审",
      steps: [
        "先定报道口径。全链稿要靠外电送出，冷库破拆要给消防署发报。两路至少办妥一路，按 F12 前分开核对。",
        "全链公开前还须完成终审台内的时基校准与凭证配发：按每行标注分别核查时钟源，KT 局端记录已经是 KST，不再加偏移；设备本地记录再结合 \\02_WITNESS\\PARK_SUNGIL.txt 与 \\03_RAW_LOGS\\KT_FAX_17F.fax 核准固定时差。终审台可翻阅 18F 通联单附页。逐人核对当晚的行踪和时间；配发文本时只认文本内可独立复核的原始字段，不认概括转述。",
        "第 1、3、4、6 行（设备本地）慢 11 分钟，第 2、5 行（KT 局端）保持原时刻，六行依次填 21:36、21:44、21:54、21:56、22:18、22:18。22:18:30 一人在 18F 桌机下令抽掉出工单，组长正乘货梯从 19F 返 B1，22:19 交回副控钥匙，选 1801 桌机发令和轿内持续按键，两处必须有人；外电三段依次配发“逐名股东持股比例与分红权限段”“22:15 380V 载荷消失与吊篮回升段”“02:38 徐明泽取卡至 02:41 广播段”。"
      ]
    };
  }
  function renderHint() {
    const stages = getHintStageList();
    if (!stages.some((s) => s.key === hintStageKey)) hintStageKey = getDefaultHintStageKey();
    const pk = getHintPack(hintStageKey);
    const maxLvl = state.strictMode ? Math.min(1, pk.steps.length - 1) : pk.steps.length - 1;
    const idx = Math.min(hintLvl, maxLvl);
    const tabs = document.getElementById("hintStageTabs");
    tabs.innerHTML = stages.map((s) => `<button type="button" class="vt-btn" data-hint-stage="${esc(s.key)}" role="tab" aria-selected="${s.key === hintStageKey}" style="${s.key === hintStageKey ? "background:#000080;color:#fff;" : ""}">${esc(s.label)}${s.done ? " ✓" : ""}</button>`).join("");
    tabs.querySelectorAll("[data-hint-stage]").forEach((btn) => {
      btn.addEventListener("click", () => {
        hintStageKey = btn.getAttribute("data-hint-stage");
        hintLvl = 0;
        tone("click");
        renderHint();
      });
    });
    document.getElementById("hintTitle").textContent = pk.title;
    document.getElementById("hintStage").textContent = `提示 ${idx + 1} / ${maxLvl + 1}${state.strictMode ? "（严格核查）" : ""}`;
    document.getElementById("hintBody").textContent = pk.steps[idx] + (state.strictMode && idx === maxLvl ? "\n\n〔严格核查口径：已锁定第 3 级答案提示，请依据 1–2 级方向自行推导。〕" : "");
    document.getElementById("btnHintNext").disabled = idx >= maxLvl;
  }
  const ledgerTerms = document.getElementById("ledgerTermsModal");
  const termsBody = ledgerTerms.querySelector(".ledger-terms");
  const termsClose = document.getElementById("btnTermsClose");
  let termsOrigin = null;
  document.getElementById("stagePanes").addEventListener("click", e => {
    const button = e.target.closest("[data-ledger-terms]");
    if (!button) return;
    termsOrigin = button;
    ledgerTerms.classList.add("open");
    noteOverlayOpen(ledgerTerms.id);
    termsBody.scrollTop = 0;
    termsBody.focus({preventScroll:true});
  });
  termsClose.addEventListener("click", () => closeOverlayEl(ledgerTerms));
  ledgerTerms.addEventListener("click", e => {
    if (e.target === ledgerTerms) closeOverlayEl(ledgerTerms);
  });
  ledgerTerms.addEventListener("keydown", e => {
    if (e.key !== "Tab") return;
    e.preventDefault();
    (document.activeElement === termsBody ? termsClose : termsBody).focus({preventScroll:true});
  });

  const auditModalEl = document.getElementById("auditModal");
  const closeAudit = () => { if (auditModalEl) { auditModalEl.classList.remove("open"); noteOverlayClose("auditModal"); } };
  document.getElementById("btnAudit")?.addEventListener("click", () => {
    tone("click"); renderAuditMode(); renderPart2Audit(); auditModalEl.classList.add("open"); noteOverlayOpen("auditModal");
  });
  document.getElementById("btnAuditClose")?.addEventListener("click", closeAudit);
  auditModalEl?.addEventListener("click", (e) => { if (e.target === auditModalEl) closeAudit(); });

  document.getElementById("btnHint").addEventListener("click", () => {
    tone("click"); hintStageKey = getDefaultHintStageKey(); hintLvl = 0; state.hintsUsed = (state.hintsUsed || 0) + 1; saveState(); renderHint();
    document.getElementById("hintModal").classList.add("open");
    noteOverlayOpen("hintModal");
  });
  document.getElementById("btnHintNext").addEventListener("click", () => {
    tone("click"); hintLvl++;
    if (!state.strictMode && hintLvl >= 2) { state.usedAssistInRun = true; saveState(); }
    renderHint();
  });
  document.getElementById("btnHintClose").addEventListener("click", () => {
    document.getElementById("hintModal").classList.remove("open"); noteOverlayClose("hintModal");
  });

  // Image Zoom Lightbox (event delegation on panes + darkroom contrast/invert)
  const zoomModal = document.getElementById("imgZoomModal");
  const zoomImg = document.getElementById("zoomImg");
  function setZoomMode(mode) {
    if (!zoomImg) return;
    zoomImg.classList.remove("z-contrast", "z-invert");
    if (mode === "contrast") zoomImg.classList.add("z-contrast");
    else if (mode === "invert") zoomImg.classList.add("z-invert");
    zoomModal.querySelectorAll("[data-zmode]").forEach((b) => {
      b.classList.toggle("ok", b.getAttribute("data-zmode") === mode);
    });
  }
  zoomModal.querySelectorAll("[data-zmode]").forEach((b) => {
    b.addEventListener("click", () => { tone("click"); setZoomMode(b.getAttribute("data-zmode")); });
  });
  document.addEventListener("click", (e) => {
    const img = e.target.closest(".ev-photo, .ev-id-row img, .clipping-item img, [data-role='png-preview'] img");
    if (!img) return;
    zoomImg.src = img.src;
    document.getElementById("zoomCap").textContent = img.alt || "档案图片放大检视";
    setZoomMode("raw");
    zoomModal.classList.add("open");
    noteOverlayOpen("imgZoomModal");
    tone("click");
  });
  document.getElementById("btnZoomClose").addEventListener("click", () => { zoomModal.classList.remove("open"); noteOverlayClose("imgZoomModal"); });
  zoomModal.addEventListener("click", (e) => { if (e.target === zoomModal) { zoomModal.classList.remove("open"); noteOverlayClose("imgZoomModal"); } });

  /* ── Topmost-only overlay stack (Esc / [×] / Enter) ── */
  const OVERLAY_SELECTOR = ".modal-bg, .boot-overlay, .reveal-flash, .dir-pane";
  const overlayStack = [];
  function isOverlayVisible(el) {
    if (!el) return false;
    if (el.id === "revealFlash") return el.classList.contains("show");
    if (el.id === "bootOverlay") return !el.classList.contains("hidden");
    if (el.id === "dirPane") return el.classList.contains("open");
    return el.classList.contains("open");
  }
  function syncOverlayStack() {
    for (let i = overlayStack.length - 1; i >= 0; i--) {
      if (!isOverlayVisible(document.getElementById(overlayStack[i]))) overlayStack.splice(i, 1);
    }
    document.querySelectorAll(OVERLAY_SELECTOR).forEach((el) => {
      if (isOverlayVisible(el) && !overlayStack.includes(el.id)) overlayStack.push(el.id);
    });
    overlayStack.forEach((id, idx) => {
      const el = document.getElementById(id);
      if (el && el.classList.contains("modal-bg")) el.style.zIndex = String(940 + idx);
    });
  }
  function noteOverlayOpen(id) {
    const idx = overlayStack.indexOf(id);
    if (idx !== -1) overlayStack.splice(idx, 1);
    overlayStack.push(id);
    syncOverlayStack();
  }
  function noteOverlayClose(id) {
    const idx = overlayStack.indexOf(id);
    if (idx !== -1) overlayStack.splice(idx, 1);
    syncOverlayStack();
  }
  function getTopOverlay() {
    syncOverlayStack();
    for (let i = overlayStack.length - 1; i >= 0; i--) {
      const el = document.getElementById(overlayStack[i]);
      if (isOverlayVisible(el)) return el;
    }
    return null;
  }
  function blurIfInside(el) {
    const ae = document.activeElement;
    if (el && ae && el.contains(ae) && typeof ae.blur === "function") ae.blur();
  }
  function closeOverlayEl(el) {
    if (!el) return false;
    blurIfInside(el);
    if (el.id === "cutsceneModal") closeCutscene();
    else if (el.id === "revealFlash") { clearTimeout(el._t); el.classList.remove("show"); }
    else el.classList.remove("open");
    noteOverlayClose(el.id);
    if (el === ledgerTerms) {
      termsOrigin?.focus({preventScroll:true});
      termsOrigin = null;
    }
    return true;
  }
  document.querySelectorAll(".win-dlg-bar .dlg-x[data-close]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      tone("click");
      closeOverlayEl(document.getElementById(btn.getAttribute("data-close")));
    });
  });
  document.querySelectorAll(OVERLAY_SELECTOR).forEach((el) => {
    new MutationObserver(() => {
      if (isOverlayVisible(el)) noteOverlayOpen(el.id);
      else noteOverlayClose(el.id);
    }).observe(el, { attributes: true, attributeFilter: ["class"] });
  });

  document.addEventListener("keydown", (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (!state.bootSeen && !document.getElementById("bootOverlay").classList.contains("hidden")) {
      if (e.key === "Enter") { e.preventDefault(); document.getElementById("btnBootEnter").click(); }
      return;
    }
    if (e.key === "Escape") {
      const top = getTopOverlay();
      if (top) { e.preventDefault(); closeOverlayEl(top); }
      return;
    }
    if (e.key === "Enter" && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const top = getTopOverlay();
      if (top && top.id === "cutsceneModal") { e.preventDefault(); tone("click"); closeCutscene(); return; }
      if (top && top.id === "revealFlash") { e.preventDefault(); closeOverlayEl(top); return; }
    }
    const topNow = getTopOverlay();
    if (topNow && topNow.id === "revealFlash") {
      if (e.key === " " || e.key === "Spacebar") { e.preventDefault(); closeOverlayEl(topNow); }
      return;
    }
    if (e.altKey && !e.ctrlKey && !e.metaKey && !document.querySelector(".modal-bg.open")) {
      if (e.key === "ArrowLeft") { e.preventDefault(); navGo(-1); return; }
      if (e.key === "ArrowRight") { e.preventDefault(); navGo(1); return; }
    }
    const ae = document.activeElement;
    const tag = (ae && ae.tagName || "").toUpperCase();
    const inHiddenModal = ae && ae.closest && ae.closest(".modal-bg:not(.open)");
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || topNow) return;
    const typing = !inHiddenModal && (["INPUT", "TEXTAREA", "SELECT"].includes(tag) || ae?.isContentEditable);
    if (typing && !["F9", "F10", "F11"].includes(e.key)) return;
    if (e.repeat && /^F/.test(e.key)) return;
    if (document.querySelector(".modal-bg.open")) return;
    const u = state.unlocked;
    // Swapping a document to the other side should not strand its shortcuts.
    // Closed panes remain mounted to preserve drafts and must not receive keys.
    const visible = deskPanes.filter(pane => pane.clientHeight > 0);
    const focused = visible.find(pane => pane.contains(ae));
    const targetPane = selector => focused?.querySelector(selector) ? focused :
      visible.find(pane => pane.querySelector(selector));
    const activePane = targetPane("[data-set-tag]");
    const tags = activePane?.querySelectorAll("[data-set-tag]") || [];
    if (!typing && !u.act2Verified && tags.length && (/^[1-4]$/.test(e.key) || ["ArrowUp", "ArrowDown"].includes(e.key))) {
      e.preventDefault();
      if (/^[1-4]$/.test(e.key)) {
        if (!e.repeat) tags[Number(e.key) - 1].click();
      } else {
        const next = state.ledgerSelIdx + (e.key === "ArrowUp" ? -1 : 1);
        activePane.querySelector('[data-lidx="' + next + '"]')?.click();
      }
      return;
    }
    if (e.key === "F1") { e.preventDefault(); document.getElementById("btnHint").click(); }
    else if (e.key === "F2") {
      e.preventDefault();
      if (state.paneA === "js07" && !u.eastSynced) {
        const b = document.querySelector('[data-role="apply-clk"]');
        if (b) b.click();
      } else {
        document.getElementById("btnSplit")?.click();
      }
    }
    else if (e.key === "F4") { e.preventDefault(); openDoc("board"); }
    else if (e.key === "F5") { e.preventDefault(); openDoc("dossier"); }
    else if (e.key === "F8") {
      const control = '[data-role="verify-ledger"]:enabled, [data-role="b2-form"] button[type="submit"]:enabled';
      const b = targetPane(control)?.querySelector(control);
      if (b) { e.preventDefault(); b.click(); }
    } else if (e.key === "F9") { const b = document.getElementById("btnSeal1"); if (b && !b.disabled) { e.preventDefault(); b.click(); } }
    else if (e.key === "F10") { const b = document.getElementById("btnSeal2"); if (b && !b.disabled) { e.preventDefault(); b.click(); } }
    else if (e.key === "F11") { const b = document.getElementById("btnSeal3"); if (b && !b.disabled) { e.preventDefault(); b.click(); } }
    else if (e.key === "F12") { const b = document.querySelector('[data-role="exec-dispatch"]'); if (b) { e.preventDefault(); b.click(); } }
  });

  // Save / Load
  const saveModal = document.getElementById("saveModal");
  // Leave room for older long-form notebooks. Export and import share one limit.
  const MAX_RECORD_LENGTH = 2 * 1024 * 1024;
  const enc = (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o))));
  const dec = (s) => JSON.parse(decodeURIComponent(escape(atob(s.trim()))));
  document.getElementById("btnSave").addEventListener("click", () => {
    deskPanes.forEach(rememberPane);
    const record = enc(state);
    const tooLarge = record.length > MAX_RECORD_LENGTH;
    document.getElementById("exportBox").value = tooLarge ? "" : record;
    document.getElementById("btnCopySave").disabled = tooLarge;
    document.getElementById("importBox").value = "";
    document.getElementById("saveErr").textContent = tooLarge
      ? "内容超过记录串容量，未生成记录串。请精简摘录或笔记后再导出。" : "";
    saveModal.classList.add("open");
    noteOverlayOpen("saveModal");
  });
  document.getElementById("btnCloseSave").addEventListener("click", () => { blurIfInside(saveModal); saveModal.classList.remove("open"); noteOverlayClose("saveModal"); });
  document.getElementById("btnCopySave").addEventListener("click", () => {
    const b = document.getElementById("exportBox");
    const fallback = () => {
      try {
        b.focus(); b.select(); b.setSelectionRange(0, b.value.length);
        const ok = document.execCommand("copy");
        if (ok) setStatus("记录串已复制。");
        else setStatus("浏览器拦截自动复制，已全选记录串，请手动 Ctrl+C 复制。", "err");
      } catch (e2) { setStatus("复制受限，已选中记录串，请手动 Ctrl+C 复制。", "err"); }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(b.value).then(() => setStatus("记录串已复制。")).catch(fallback);
    } else fallback();
  });
  function applyImportedState(nextState) {
    if (!mayWriteSave()) throw new Error("write");
    const previous = state;
    const history = navHist.slice(), position = navPos, tab = mobilePaneTab;
    const pending = dispatchAbandonPending, hadDraft = !!_saveStateTimer;
    deskPanes.forEach(rememberPane);
    state = nextState;
    try {
      // Keep the dialog open until both panes render and the guarded write succeeds.
      renderAll();
      if (!saveState()) throw new Error("write");
    } catch (error) {
      state = previous;
      renderAll();
      navHist.splice(0, navHist.length, ...history);
      navPos = position;
      updateNavButtons();
      dispatchAbandonPending = pending;
      if (tab === "b") showMobilePane(tab);
      if (hadDraft) saveStateDebounced();
      throw error;
    }
    if (state.ending && state.ledgerFirstTry) recordPart2Note("ledger_first");
  }
  document.getElementById("btnImportSave").addEventListener("click", () => {
    try {
      const raw = document.getElementById("importBox").value.replace(/\s+/g, "");
      if (!raw || raw.length > MAX_RECORD_LENGTH) throw new Error("len");
      const parsed = dec(raw);
      if (!parsed || typeof parsed !== "object") throw new Error("bad");
      if (hasForeignPartMarkers(parsed)) throw new Error("cross_part");
      if (!parsed.unlocked || typeof parsed.unlocked !== "object") throw new Error("bad");
      const isPart2 = ("eastSynced" in parsed.unlocked) || ("mounted12M" in parsed.unlocked) || ("act1Sealed" in parsed.unlocked) || ("act2Sealed" in parsed.unlocked) || ("b2Solved" in parsed.unlocked);
      if (!isPart2) throw new Error("bad");
      const localArch = loadEndingArchive();
      const nextState = hydrate(parsed, { importing: true });
      nextState.bootSeen = true;
      nextState.achievedEndings = {
        A: !!(localArch.A || nextState.ending === "A"),
        B: !!(localArch.B || nextState.ending === "B"),
        C: !!(localArch.C || nextState.ending === "C")
      };
      applyImportedState(nextState);
    } catch (e) {
      tone("err");
      const messages = {
        len: "记录串过长或为空，已拒绝读取。",
        cross_part: "各部作品存档独立，此处仅支持本部《济世大厦》存档码。",
        index: "记录串中的选中行或画面编号无效，已保留当前进度。",
        write: localSaveIssue === "conflict" ? "其他页面已更新。请在最新页面读取记录串。" : "本机无法写入，未导入记录。当前进度已保留。"
      };
      document.getElementById("saveErr").textContent = messages[e?.message] || "记录串无法识别，已保留当前进度。";
      return;
    }
    blurIfInside(saveModal);
    saveModal.classList.remove("open"); noteOverlayClose("saveModal");
    tone("ok"); setStatus("记录已恢复。", "ok");
  });

  // Pause ambient hum / Morse pulse / cutscene video when tab is backgrounded (anti-disturbance)
  let mobilePaneTab = "a";
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      flushPendingSave();
      stopAllAudio();
      document.querySelectorAll("video").forEach((v) => { try { if (!v.paused) v.pause(); } catch (e) {} });
    } else if (state.soundOn && state.humOn) {
      syncHum();
    }
  });

  // Reset
  const resetModal = document.getElementById("resetModal");
  document.getElementById("btnReset").addEventListener("click", () => { resetModal.classList.add("open"); noteOverlayOpen("resetModal"); });
  document.getElementById("btnResetNo").addEventListener("click", () => { resetModal.classList.remove("open"); noteOverlayClose("resetModal"); });
  document.getElementById("btnResetYes").addEventListener("click", () => {
    if (!mayWriteSave()) { document.getElementById("btnResetNo").click(); return; }
    cancelPendingSave(); stopAllAudio(); closeCutscene();
    const preserved = persistEndingArchive(state.achievedEndings);
    state = JSON.parse(JSON.stringify(DEFAULT_STATE));
    state.bootSeen = true;
    state.achievedEndings = preserved;
    saveState();
    resetModal.classList.remove("open"); noteOverlayClose("resetModal"); renderAll();
    if (!localSaveIssue) setStatus("已退回 23:45 初始挂载（已收集的永久结局印章仍保留）。");
  });
  document.getElementById("btnResetFull")?.addEventListener("click", () => {
    if (!mayWriteSave()) { document.getElementById("btnResetNo").click(); return; }
    cancelPendingSave(); stopAllAudio(); closeCutscene();
    state = JSON.parse(JSON.stringify(DEFAULT_STATE));
    state.bootSeen = true;
    if (saveState()) {
      try { localStorage.removeItem(ENDING_ARCHIVE_KEY); } catch (e) { showSaveIssue("storage"); }
    }
    resetModal.classList.remove("open"); noteOverlayClose("resetModal"); renderAll();
    if (!localSaveIssue) setStatus("已彻底清空全部进度与永久结局印章。");
  });

  // Text selection (mouse + touch)
  (function initSel() {
    const bar = document.getElementById("selBar");
    let txt = "", origin = "", selTimer = null, lastAct = 0;
    function hide() { bar.classList.remove("show"); }
    function updateSel(e) {
      if (document.querySelector(".modal-bg.open, .reveal-flash.show")) { hide(); return; }
      const ae = document.activeElement;
      if (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) { hide(); return; }
      if (e && e.target && e.target.closest && (e.target.closest("#selBar") || e.target.closest("input,textarea,button"))) return;
      const sel = window.getSelection();
      const anchorEl = sel && sel.anchorNode ? sel.anchorNode.parentElement : null;
      const inPane = (e && e.target && e.target.closest && e.target.closest(".pane-body")) || (anchorEl && anchorEl.closest(".pane-body"));
      if (!inPane) { hide(); return; }
      setTimeout(() => {
        if (document.querySelector(".modal-bg.open, .reveal-flash.show")) { hide(); return; }
        const s = window.getSelection();
        const t = s ? s.toString().replace(/\s+/g, " ").trim() : "";
        if (!t || t.length > 52 || !s.rangeCount) { hide(); return; }
        // Skip re-layout when the same selection is already shown (avoids flicker with browser native menu)
        if (bar.classList.contains("show") && t === txt) return;
        const r = s.getRangeAt(0).getBoundingClientRect();
        if (!r || (!r.width && !r.height)) { hide(); return; }
        origin = inPane.dataset.currentDoc || state.paneA;
        txt = t; bar.classList.add("show");
        bar.style.left = Math.max(8, Math.min(window.innerWidth - 170, r.left)) + "px";
        bar.style.top = (r.top > 110 ? r.top - 36 : r.bottom + 10) + "px";
      }, 10);
    }
    document.addEventListener("mouseup", updateSel);
    document.addEventListener("touchend", (e) => setTimeout(() => updateSel(e), 60), { passive: true });
    document.addEventListener("selectionchange", (e) => { if (selTimer) clearTimeout(selTimer); selTimer = setTimeout(() => updateSel(e), 140); });
    document.addEventListener("scroll", hide, { capture: true, passive: true });
    document.addEventListener("mousedown", (e) => { if (!e.target.closest("#selBar")) hide(); });
    // Yield to native right-click menu and copy action
    document.addEventListener("contextmenu", hide, { passive: true });
    document.addEventListener("copy", hide, { passive: true });
    const act = (fn) => (e) => {
      if (e) e.preventDefault();
      const now = Date.now(); if (now - lastAct < 120) return; lastAct = now; fn();
    };
    const doClip = () => { hide(); if (!txt) return; addClip("sel_" + Date.now(), (origin || state.paneA).toUpperCase(), txt); };
    const doFind = () => { hide(); if (!txt) return; document.getElementById("findInput").value = txt; runFind(txt); };
    ["pointerdown", "click"].forEach((ev) => {
      document.getElementById("btnSelClip").addEventListener(ev, act(doClip));
      document.getElementById("btnSelFind").addEventListener(ev, act(doFind));
    });
  })();
