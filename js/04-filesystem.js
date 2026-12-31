"use strict";

  /* =========================================================
     FILESYSTEM TREE (ALL 4 ACTS)
     ========================================================= */
  const LEDGER_ATTACHMENTS = [
    { id: "att01", name: "港务局回函与12M水单残页", ext: ".raw" },
    { id: "att03", name: "港务招标与海关水单", ext: ".fax" },
    { id: "att02", name: "购地与土建付款单（85–86）", ext: ".doc" },
    { id: "att05", name: "壳公司工商底档", ext: ".doc" },
    { id: "att04", name: "7749 跨期进出对账", ext: ".log" },
    { id: "att07", name: "车成勋调账与汇款单", ext: ".txt" },
    { id: "att08", name: "离岸暗股催缴电传", ext: ".fax" },
    { id: "att06", name: "吴美善转交旧剪报", ext: ".idx" },
    { id: "att_oh_int", name: "吴美善茶馆口述笔录", ext: ".txt" }
  ];
  const LEDGER_ATTACHMENT_GROUPS = [
    { label: "查业务真伪", ids: ["att01", "att03"] },
    { label: "查资金去向", ids: ["att02", "att05"] },
    { label: "查跨期并账与后续往来", ids: ["att04", "att07", "att08"] },
    { label: "人物与旧案旁证", ids: ["att06", "att_oh_int"] }
  ];
  function ledgerAttachmentGroup(id) {
    return LEDGER_ATTACHMENT_GROUPS.find(group => group.ids.includes(id))?.label || "";
  }

  function ledgerAttachmentLabel(id) {
    const item = LEDGER_ATTACHMENTS.find(item => item.id === id);
    // Only numbered attachments have a public code in the directory.
    return /^att\d+$/.test(id) ? item.name + "（" + id + "）" : item.name;
  }

  // The personal enclosure is indexed and readable together with the balanced ledger.
  function documentParagraphs(doc) {
    return state.unlocked.act2Verified && doc.afterLedger ? doc.body.concat(doc.afterLedger) : doc.body;
  }

  const NIGHT_NOTICES = ["js_press", "js02", "js_memo"];
  const REFERENCE_IDS = ["cast", "kang94"];
  const DIR_LABELS = ["收件", "案卷", "口述", "日志", "账本", "暗股", "夜班", "发稿"];
  function getCatalog() {
    const dirs = [
      {
        dir: "\\00_INBOX",
        items: [
          { id: "js04", name: "牛皮纸箱便签", ext: ".txt" },
          { id: "cast", name: "1994 东海档案人名卡", ext: ".idx" },
          { id: "dossier", name: "记者手记草稿", ext: ".txt" },
          { id: "kang94", name: "老姜 1994 最后磁带整理稿", ext: ".txt" },
          ...(state.maintFound ? [{ id: "maint_log", name: "JISE-NET 终端维护日志", ext: ".log" }] : [])
        ]
      },
      {
        dir: "\\01_OFFICIAL",
        items: [
          { id: "js01", name: "东海署初查简报", ext: ".doc" },
          { id: "js_note", name: "17F桌面打印遗书", ext: ".fax" },
          { id: "js_scene", name: "17F现场勘验详表", ext: ".doc" },
          { id: "js_press", name: "济世法务致署公函", ext: ".fax" },
          { id: "js02", name: "济世总务部说明", ext: ".doc" },
          { id: "js03", name: "21日晚间电传", ext: ".fax" },
          { id: "js_memo", name: "东翼冬季物业简报", ext: ".doc" }
        ]
      },
      {
        dir: "\\02_WITNESS",
        items: [
          { id: "js05", name: "保安班长朴成日", ext: ".txt" },
          ...(state.unlocked.mounted12M ? [
            { id: "js06", name: "维保工头金永浩", ext: ".txt" },
            { id: "js_kang_log", name: "老姜三年半暗访手记残页", ext: ".txt" }
          ] : [])
        ]
      },
      {
        dir: "\\03_RAW_LOGS",
        items: [
          { id: "js07", name: "东翼门禁流水", ext: ".log" },
          { id: "js08", name: "KT 话单与传真", ext: ".fax" },
          ...(state.unlocked.eastSynced ? [
            { id: "js09", name: "1986 东翼剖面图", ext: ".dwg" },
            { id: "js10", name: "货梯 C 控制器", ext: ".plc" }
          ] : []),
          ...(state.unlocked.mounted12M ? [
            { id: "js11", name: "380V 吊篮电流", ext: ".csv" },
            { id: "js12", name: "12M 井道缓存", ext: ".raw" },
            { id: "cctv17", name: "17F东侧外景抽帧", ext: ".cam" }
          ] : [])
        ]
      }
    ];

    if (state.unlocked.act1Sealed) {
      dirs.push({
        dir: "\\04_ACT2_LEDGER",
        items: [
          { id: "ledger", name: "7749 资金主表(12条)", ext: ".csv" },
          ...LEDGER_ATTACHMENTS
        ]
      });
    }

    if (state.unlocked.act2Verified) {
      dirs.push({
        dir: "\\05_18F_SHADOW",
        items: [
          { id: "eq18f", name: "18F 暗股分红总表", ext: ".raw" },
          { id: "alert18f", name: "18F 端口回溯告警", ext: ".log" }
        ]
      });
    }

    if (state.unlocked.act2Sealed) {
      dirs.push({
        dir: "\\06_ACT3_GHOST",
        items: [
          { id: "g01", name: "02:30 权限封锁令", ext: ".log" },
          { id: "g02", name: "夜班交换机端口表", ext: ".log" },
          { id: "g_18f_wire", name: "18F理事室当夜内线", ext: ".fax" },
          { id: "g03", name: "22:55 跑腿寄件存根", ext: ".fax" },
          { id: "g04", name: "1987 蓝色复写底联", ext: ".raw" },
          { id: "g05", name: "1990 户籍更名与茶罐", ext: ".doc" },
          { id: "g_diary", name: "12F财务科工作簿残页", ext: ".txt" },
          { id: "g06", name: "B2 传真测试回路脉冲", ext: ".raw" },
          { id: "g07", name: "97 传呼暗语与摩斯表", ext: ".txt" },
          { id: "g08", name: "B2 温感与消防旁路法", ext: ".doc" },
          { id: "b2tty", name: "B2 营救核验控制台", ext: ".tty" }
        ]
      });
      if (state.unlocked.act3Sealed) {
        dirs.push({
          dir: "\\07_ACT4_DISPATCH",
          items: [
            { id: "dispatch", name: "06:00 终审与发稿台", ext: ".tty" },
            ...(state.ending ? [{ id: "endingView", name: `结案电传（结局 ${state.ending}）`, ext: ".end" }] : [])
          ]
        });
      }
    }
    // Keep a restored v3.8 document visible even before the new index is built.
    const archive = dirs[0].items.filter(it => REFERENCE_IDS.includes(it.id));
    dirs[0].items = dirs[0].items.filter(it => !REFERENCE_IDS.includes(it.id));
    if (!state.unlocked.eastSynced) {
      dirs[1].items = dirs[1].items.filter(it => !NIGHT_NOTICES.includes(it.id) ||
        state.seen[it.id] || [state.paneA, state.paneB].includes(it.id));
    }
    dirs.push({dir: "\\00_ARCHIVE", archive: true, items: archive});
    return dirs;
  }

  function getAvailableIds() {
    const s = new Set(["find", "board"]);
    getCatalog().forEach((g) => g.items.forEach((it) => s.add(it.id)));
    return s;
  }

  function getPath(id) {
    if (STATIC_DOCS[id]) return STATIC_DOCS[id].path;
    const map = {
      js07: "\\\\JISE-RAID1\\03_RAW_LOGS\\ACCESS_EAST.log",
      js09: "\\\\JISE-RAID1\\03_RAW_LOGS\\JS-1986-ARC-07.dwg",
      js10: "\\\\JISE-RAID1\\03_RAW_LOGS\\ELEV_C_PLC.log",
      js11: "\\\\JISE-RAID1\\03_RAW_LOGS\\PWR_380V_RF.csv",
      js12: "\\\\JISE-RAID1\\03_RAW_LOGS\\CAM_12M_DUMP.raw",
      cctv17: "\\\\JISE-RAID1\\03_RAW_LOGS\\CAM_17F_2214.cam",
      ledger: "\\\\JISE-RAID1\\04_ACT2_LEDGER\\LEDGER_7749_8587.csv",
      g06: "\\\\JISE-RAID1\\06_ACT3_GHOST\\B2_LOOP_PULSE.raw",
      b2tty: "\\\\JISE-RAID1\\06_ACT3_GHOST\\B2_RESCUE_CONSOLE.tty",
      dispatch: "\\\\JISE-NET\\07_ACT4_DISPATCH\\DISPATCH_0600.tty",
      endingView: "\\\\DONGHAE-DAILY\\WIRE\\FINAL_19971122.end",
      cast: "\\\\ARCHIVE\\1994_DONGHAE\\NAMES.idx",
      board: "\\\\LOCAL\\EVIDENCE_BOARD.wrk",
      dossier: "\\\\LOCAL\\DRAFT_1121.TXT",
      find: "\\\\JISE-NET\\GREP_OUT"
    };
    return map[id] || "\\\\JISE-RAID1\\UNKNOWN";
  }

  function recordNavigation(id) {
    navHist.splice(navPos + 1);
    navHist.push(id);
    if (navHist.length > 40) navHist.shift();
    navPos = navHist.length - 1;
  }
  const RECENT_EXCLUDED_IDS = new Set(["dossier", "board", "find", "dispatch", "endingView"]);
  function rememberDocument(id) {
    if (!id || RECENT_EXCLUDED_IDS.has(id) || !state.seen[id]) return;
    // One extra slot keeps eight previous documents when the open pane is omitted.
    state.recentDocs = [id, ...state.recentDocs.filter(x => x !== id)].slice(0, 9);
  }
  function recentDocumentIds() {
    const available = getAvailableIds();
    return state.recentDocs.filter(id => id !== state.paneA && !RECENT_EXCLUDED_IDS.has(id)
      && state.seen[id] && available.has(id)).slice(0, 8);
  }
  function openDoc(id) {
    if (!getAvailableIds().has(id)) return;
    tone("click");
    mobilePaneTab = "a";
    state.paneA = id;
    state.seen[id] = true;
    rememberDocument(id);
    if (id === "kang94") recordPart2Note("kang94_read");
    document.getElementById("dirPane").classList.remove("open");
    noteOverlayClose("dirPane");
    saveState();
    renderAll();
  }

  function updateNavButtons() {
    const bBack = document.getElementById("btnNavBack");
    const bFwd = document.getElementById("btnNavFwd");
    if (bBack) bBack.disabled = navPos <= 0;
    if (bFwd) bFwd.disabled = navPos >= navHist.length - 1;
  }

  function navGo(delta) {
    const next = navPos + delta;
    if (next < 0 || next >= navHist.length) return;
    const target = navHist[next];
    if (!getAvailableIds().has(target)) return;
    navPos = next;
    openDoc(target);
  }

// The catalogue is the source of public names and unlocks. Never index the answer
// fields of a row, or attachments appended only after the ledger has balanced.
function archiveLabel(id) {
  return getCatalog().flatMap(g => g.items).find(it => it.id === id)?.name || "";
}

function archiveSnapshot(id) {
  const source = document.createElement("div");
  renderContent(source, id);
  // Copy the public rendering, not the game controls or their event listeners.
  const page = source.cloneNode(true);
  const canvas = page.querySelector("canvas");
  if (canvas) canvas.getContext("2d").drawImage(source.querySelector("canvas"), 0, 0);
  page.querySelectorAll("button,input,select,textarea,[hidden],audio,video").forEach(n => n.remove());
  page.querySelectorAll("*").forEach(n => {
    for (const a of Array.from(n.attributes)) {
      if (/^(id$|data-|on|tabindex|autofocus)/i.test(a.name)) n.removeAttribute(a.name);
    }
    n.classList.remove("doc-ref");
  });
  page.className = "ci-snapshot";
  return page;
}

function reviewJishi() {
  const records = [];
  for (const [index, group] of getCatalog().entries()) {
    const chapter = group.archive ? "1994 旧档" : index < 4 ? "第一幕" : index < 6 ? "第二幕" : "第三幕";
    for (const it of group.items) {
      if (!state.seen[it.id] || RECENT_EXCLUDED_IDS.has(it.id)) continue;
      const doc = STATIC_DOCS[it.id];
      const type = group.archive ? "旧档" : ledgerAttachmentGroup(it.id) ? "账本附件" :
        ({".raw":"原始记录",".fax":"传真",".csv":"账表与采样",".log":"日志",".dwg":"图纸",".cam":"监控",".plc":"日志"})[it.ext] ||
        (index === 2 ? "口述" : "文书");
      const file = getPath(it.id).split("\\").pop();
      const code = /^att\d+$/.test(it.id) ? it.id + " · " + file : file;
      let text;
      if (doc) {
        const body = document.createElement("div");
        body.innerHTML = documentParagraphs(doc).join(" ");
        text = [doc.title, doc.metaL, doc.metaR, body.textContent].join(" ");
      } else if (it.id === "ledger") {
        text = LEDGER_ROWS.map(r => [r.id,r.dt,r.amt.toFixed(2),r.ref,r.desc,r.via].join(" ")).join(" ");
      } else text = archiveSnapshot(it.id).textContent;
      records.push({ id:it.id, title:it.name, code, chapter, type, text });
    }
  }
  const u = state.unlocked;
  openEvidenceIndex({
    records, people:["车成勋","朴成日","金永浩","吴美善","老姜","徐明泽","具泰成","赵奉吉","文成哲","崔恩贞","李基哲","郑万秀","柳宰贤","韩在宇"],
    heading: u.act3Sealed ? "终审与发稿" : u.act2Sealed ? "第三幕 · 夜班" : u.act1Sealed ? "第二幕 · 账本" : "第一幕 · 17F",
    recent: () => state.recentDocs.slice(0,8), stars: state.starDocs, persist: saveState,
    review(page, record) {
      if (!getAvailableIds().has(record.id) || !state.seen[record.id]) return;
      page.append(archiveSnapshot(record.id));
      rememberDocument(record.id);
      saveState();
      renderRecentFiles();
    }
  });
}
document.addEventListener("click", e => {
  if (e.target.closest("[data-pen-notes]")) PenNotes.open(state.penNotes, saveState);
  if (e.target.closest("[data-case-index]")) reviewJishi();
});
