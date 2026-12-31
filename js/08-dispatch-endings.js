"use strict";

  /* ACT 4: 06:00 Final Dispatch & Dual-Track Ending Validator — zero-teaching timebase calibration & blind wire citation gates */
  const TIMELINE_RECORDS = [
    { id: "c1", src: "ELEV_C_PLC.log", clock: "设备本地", raw: "21:25:10 ｜ 14F→?? ｜ 20.50R ｜ +154kg", kst: "21:36" },
    { id: "c2", src: "18F_CALL_LOG_1121.fax", clock: "KT 局端", raw: "21:44:15 ｜ OUT 0391-521-XXXX ｜ 01m 12s ｜ TRK-02", kst: "21:44" },
    { id: "c3", src: "18F-SEC-PRN01（随 18F 审计机）", clock: "设备本地", raw: "21:43:12 ｜ A4 1页 600dpi ｜ SPOOL_SUBMIT", kst: "21:54" },
    { id: "c4", src: "ACCESS_EAST.log", clock: "设备本地", raw: "21:45:00 ｜ EAST-17F-LIGHTHOUSE ｜ JS-0109 ｜ DOOR_UNLOCK", kst: "21:56" },
    { id: "c5", src: "18F_CALL_LOG_1121.fax", clock: "KT 局端", raw: "22:18:05 ｜ IN 东翼保安室分机 ｜ 00m 34s（持续至 22:18:39）", kst: "22:18" },
    { id: "c6", src: "ELEV_C_PLC.log", clock: "设备本地", raw: "22:07:30 ｜ 19F→B1 ｜ -1.90R ｜ +76kg ｜ RETURN", kst: "22:18" }
  ];
  const WIRE_SLOTS = [
    { id: "equity", sec: "§1", title: "18F 离岸暗股与政治庇护", ans: "raw_equity" },
    { id: "murder17f", sec: "§2", title: "17F 窗外吊篮卸载与回升", ans: "raw_pwr" },
    { id: "lockdownB2", sec: "§3", title: "02:30 假封锁冒签与 B2 营救", ans: "raw_session" }
  ];
  const WIRE_CANDIDATES = [
    { id: "sum_ledger", text: "7749 主表 12 笔记录中，购地及施工 7.50 亿、庇护／暗股本金 4.50 亿，合计 12.00 亿。" },
    { id: "raw_equity", text: "登记股东、实缴本金及 1988—1996 累计分红：徐明泽 60%（2.70 亿 / 18.84 亿）、赵奉吉 25%（1.125 亿 / 7.85 亿）、具泰成 15%（0.675 亿 / 4.71 亿）；赵、具仅按季领取分红，不签署经营文件。" },
    { id: "news_94", text: "94 年见报后，徐明泽被董事会对外宣布暂停签字权、留职配合调查，三个月后复职，办公室仍在 18 楼。" },
    { id: "acc_17f", text: "21:45:00 ｜ EAST-17F-LIGHTHOUSE ｜ JS-0109 车成勋 ｜ DOOR_UNLOCK ｜ 21:51:18 ｜ 18F-PWR-RELAY 磁锁断电复位。" },
    { id: "raw_pwr", text: "22:15:00 ｜ 380V 馈线 1.9A LOAD_DROP ｜ 22:15:10 ｜ 368V 14.6A WINCH_UP_80S（55.90→62.60m）。" },
    { id: "note_draft", text: "夜班草稿：十四楼问话后行踪不明。吊篮钥匙由谁领用、归还，待查出工单。" },
    { id: "mag_b2", text: "23:12:40 ｜ B2_ARCHIVE_MAGLOCK ｜ JS-0217-B 刷开 B2 旧冷库档案区；保安备注：暂扣工卡，待晨会统一处理。" },
    { id: "raw_session", text: "02:38:44 ｜ 18F_SAFE_ACCESS 徐明泽开启总务备用卡柜，取用暂扣的 JS-0217-B ｜ 02:41:00 ｜ 18F-AUDIT-STANDALONE 广播 LOCKDOWN。" }
  ];
  let dispatchAbandonPending = false;

  function focusCorrection(field) {
    if (!field) return;
    const pane = field.closest(".pane-body");
    pane?.querySelector(".local-err")?.remove();
    const note = (field.closest("[data-check]") || pane)?.querySelector("[data-tl-error], [data-wire-error], [id^=sealErr]:not(:empty), [data-b2-error]");
    if (note) {
      const row = field.closest(".tl-row, .claim-field, .prompt-line, [data-wire-row]");
      if (row && Math.abs(note.getBoundingClientRect().top - field.getBoundingClientRect().top) > pane.clientHeight / 3) {
        const tip = document.createElement("div");
        tip.className = "local-err";
        tip.textContent = note.textContent;
        row.after(tip);
        field.addEventListener("input", () => tip.remove(), {once:true});
      }
    }
    field.focus({preventScroll:true});
    field.scrollIntoView({block:"center"});
    field.setAttribute("aria-invalid", "true");
    field.addEventListener("input", () => field.removeAttribute("aria-invalid"), {once:true});
  }

  function renderDispatch(el) {
    const u = state.unlocked;
    if (!u.act3Sealed) {
      el.innerHTML = `<div class="vt-screen"><div class="vt-banner"><button type="button" class="vt-btn" data-case-index>查已阅原件</button>
          <span>DISPATCH_0600.tty [未解锁]</span></div><div style="color:#e2b04a; line-height:1.8;">06:00 终审台维持写保护。\\06_ACT3_GHOST 核验与第三幕记录尚未封存。</div></div>`;
      return;
    }
    const citeById = (wid) => WIRE_CANDIDATES.find((c) => c.id === wid);
    const pickerOpen = state._pickerOpen || "";
    const showFullGates = state.dispatchScope === "full";
    function refreshDispatchRequirements() {
      const missing = [];
      if (!u.timelineVerified) missing.push("【时序与分工核验】");
      if (!u.wireVerified) missing.push("【外电稿原始凭证引用核验】");
      state.dispatchErr = missing.length
        ? `外电发稿拦截：全链公开前须先通过上方 ${missing.join(" 与 ")}，否则稿件会因证据链不完整被外电分社退回。`
        : "";
    }
    const canCopy = () => !state.strictMode && !u.timelineVerified && u.act1Sealed && u.eastSynced && u.mounted12M && hasAct1SealKeys(state);
    el.innerHTML = `
      <div class="vt-screen">
        <div class="vt-banner">
          <button type="button" class="vt-btn" data-case-index>查已阅原件</button>
          <span>DISPATCH_0600.tty（查封最后期限：06:00 KST）</span>
          <span style="color:#e06458;">最后期限：06:00 KST</span>
        </div>

        <div style="color:#c5d6e2; font-size:12px; margin-bottom:12px; line-height:1.75;">
          06:00 具泰成签发的报社查封令即将生效，18F 已锁定本机拨号线路。请在断线前同时确定报道口径与营救指令：
        </div>

        <div style="color:#e2b04a; font-size:11.5px; margin-bottom:6px;">[线① · 报道公开口径] (7749 资金去向: ${u.act2Verified ? "已查清" : "待核对"} ｜ 当前口径: ${state.dispatchScope === "full" ? "全链公开" : state.dispatchScope === "seo_only" ? "保守发稿" : "未选择"})</div>
        <button type="button" class="opt-line ${state.dispatchScope === "full" ? "on" : ""}" data-scope="full">
          [${state.dispatchScope === "full" ? "X" : " "}] 全链公开：实名指控徐明泽 + 具泰成(15%暗股压案) + 赵奉吉(25%暗股政治庇护)
        </button>
        <button type="button" class="opt-line ${state.dispatchScope === "seo_only" ? "on" : ""}" data-scope="seo_only">
          [${state.dispatchScope === "seo_only" ? "X" : " "}] 保守发稿：仅指控前台执行人徐明泽，暂扣 18F 政法分红总表以换取报社缓封
        </button>

        ${showFullGates ? `
          <section class="check-section" data-check="time">
            ${u.timelineVerified ? `<button type="button" class="vt-btn review-check" data-review="timeReviewOpen" aria-expanded="${state.timeReviewOpen}">① 时基与分工　已校准封存　${state.timeReviewOpen ? "收起 ▴" : "复核 ▾"}</button>` : ""}
            <div ${u.timelineVerified && !state.timeReviewOpen ? "hidden" : ""}>
            <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:6px; border-bottom:1px solid #1f3d29; padding-bottom:6px; margin-bottom:8px;">
              <strong style="color:#e2b04a;">① 原始记录时基校准（NIGHT_SHIFT.wrk）</strong>
              <span style="font-size:11px; color:${u.timelineVerified ? "#6be088" : "#8cb599"};">${u.timelineVerified ? "✓ 已校准封存" : "待校准"}</span>
            </div>
            <div style="font-size:11.5px; color:#9ec7aa; margin-bottom:8px; line-height:1.65;">
              外电技术核校要求：分别核验下列 6 条记录的时钟源，需要时折算为 KT 标准时（KST，可直接输入四位数字），再找出同一秒必须在两处现场操作的证据。
            </div>
            <div class="tl-tools">
              ${canCopy() ? '<button type="button" class="vt-btn" data-role="copy-calibrated">带入 KT 原时、货梯与门禁校时（仅空栏）</button>' : ""}
              <details ${state.appendixOpen ? "open" : ""}><summary>翻看 18F 通联单附页</summary>${STATIC_DOCS.g_18f_wire.body.slice(1).join("")}</details>
            </div>
            <div style="font-size:11px; color:#5d7d68; margin-bottom:4px;">设备日志 ｜ 时钟源 ｜ 原始表显摘录</div>
            ${TIMELINE_RECORDS.map((r, idx) => `
              <div class="prompt-line tl-row" style="margin-bottom:5px; padding:4px 8px;">
                <span class="tl-src" style="min-width:150px; color:#7ca388; font-size:11px;">${idx + 1}. ${esc(r.src)}</span>
                <span class="tl-clock" style="min-width:68px; color:#e2b04a; font-size:11px;">${esc(r.clock)}</span>
                <span class="tl-raw" style="flex:1; min-width:170px; color:#d5efe0; font-size:11.5px;">${esc(r.raw)}</span>
                <input type="text" data-tl-kst="${r.id}" aria-label="第 ${idx+1} 行 ${esc(r.src)} 标准时" inputmode="numeric" value="${esc(state.timelineKst[r.id] || "")}" placeholder="HH:MM" maxlength="8" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="next" ${u.timelineVerified ? "disabled" : ""} style="flex:0 0 82px; min-width:82px; text-align:center; border:1px solid #2b5438; padding:2px 4px;">
              </div>
            `).join("")}
            <div class="proof-block">
              ${claimField("callProof", "哪一项能确定发令人的位置？", [
                ["trunk","18F 分机接入保安来电"],["voice","1801 桌机未转接，男声下令"],
                ["caller","保安室值班员通报吊篮"],["end","通话在 22:18:39 结束"]
              ], u.timelineVerified)}
              ${claimField("liftProof", "发令的同一秒，另一处在做什么？", [
                ["key","B1 值班员接回副控钥匙"],["power","值班员向理事通报吊篮"],
                ["hold","货梯轿内持续按住下行键"],["winch","19F 操作员切断吊篮电源"]
              ], u.timelineVerified)}
              ${u.timelineVerified ? "两处同时有人，至少两人参与。" : ""}
            </div>
            ${state.timelineErr ? `<div data-tl-error role="alert" style="color:#e06458; font-size:11.5px; margin-top:6px;">${esc(state.timelineErr)}</div>` : ""}
            <div style="text-align:right; margin-top:6px;">
              <button type="button" class="vt-btn ok" data-role="verify-timeline" ${u.timelineVerified ? "disabled" : ""}>${u.timelineVerified ? "时基与分工已封存" : "[核验时基与分工]"}</button>
            </div>
            </div>
          </section>

          <section class="check-section" data-check="wire">
            ${u.wireVerified ? `<button type="button" class="vt-btn review-check" data-review="wireReviewOpen" aria-expanded="${state.wireReviewOpen}">② 外电凭证　三段已签发　${state.wireReviewOpen ? "收起 ▴" : "复核 ▾"}</button>` : ""}
            <div ${u.wireVerified && !state.wireReviewOpen ? "hidden" : ""}>
            <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:6px; border-bottom:1px solid #1f3d29; padding-bottom:6px; margin-bottom:8px;">
              <strong style="color:#e2b04a;">② 外电稿凭证片段配发（WIRE_CITATIONS.wrk）</strong>
              <span style="font-size:11px; color:${u.wireVerified ? "#6be088" : "#8cb599"};">${u.wireVerified ? "✓ 已签发" : "待配发"}</span>
            </div>
            <div style="font-size:11.5px; color:#9ec7aa; margin-bottom:8px; line-height:1.65;">
              外电驻韩分社来函：三项实名指控各须附 1 段可独立复核的原始记录文本（从编辑部汇编的 8 段原文及摘要中配发，每段限用一次）。
            </div>
            ${WIRE_SLOTS.map((w) => {
              const cur = citeById(state.wireCitations[w.id]);
              const open = pickerOpen === "wc:" + w.id;
              return `<div data-wire-row style="margin-bottom:6px;">
                <div style="display:flex; align-items:flex-start; gap:6px; flex-wrap:wrap;">
                  <span style="min-width:140px; color:#e2b04a; font-size:11.5px;">${w.sec} ${esc(w.title)}</span>
                  <span style="flex:1; min-width:180px; font-size:11.5px; color:${cur ? "#d5efe0" : "#5d7d68"};">${cur ? esc(cur.text) : "［未附文本片段］"}</span>
                  <button type="button" class="vt-btn" data-wc-pick="${w.id}">${open ? "收起 ▴" : "配发文本 ▾"}</button>
                </div>
                ${open ? `<div style="margin:4px 0 6px 140px; border-left:1px dashed #2b5438; padding-left:8px;">
                  ${WIRE_CANDIDATES.map((c) => `<button type="button" class="opt-line ${state.wireCitations[w.id] === c.id ? "on" : ""}" data-wc-set="${w.id}:${c.id}" style="padding:5px 8px; font-size:11px; margin-bottom:4px; white-space:normal;">
                    [${state.wireCitations[w.id] === c.id ? "X" : " "}] ${esc(c.text)}
                  </button>`).join("")}
                </div>` : ""}
              </div>`;
            }).join("")}
            ${state.wireErr ? `<div data-wire-error role="alert" style="color:#e06458; font-size:11.5px; margin-top:6px;">${esc(state.wireErr)}</div>` : ""}
            <div style="text-align:right; margin-top:6px;">
              <button type="button" class="vt-btn ok" data-role="verify-wire" ${u.wireVerified ? "disabled" : ""}>${u.wireVerified ? "外电片段已签发" : "[核验配发文本]"}</button>
            </div>
            </div>
          </section>
        ` : ""}

        <div style="color:#e2b04a; font-size:11.5px; margin:14px 0 6px;">[线② · 同步营救与外电] (B2 营救报文: ${u.b2Solved ? "崔恩贞 / B2-204 / 204248 就绪" : "尚未在 B2 控制台解出"})</div>
        <button type="button" class="opt-line ${state.dispatchFire && u.b2Solved ? "on" : ""}" data-toggle="fire" ${u.b2Solved ? "" : "disabled"}>
          [${state.dispatchFire && u.b2Solved ? "X" : " "}] 同步向东海消防署发送 B2-204 坐标与本地旁路口令 204248，立即破拆冷库
        </button>
        <button type="button" class="opt-line ${state.dispatchWire ? "on" : ""}" data-toggle="wire">
          [${state.dispatchWire ? "X" : " "}] 同步向汉城总社及外电驻韩分社抄送 12M 与 18F 原始影印件（防本地压稿）
        </button>

        ${state.dispatchErr ? `<div style="color:#e06458; font-size:12px; margin-top:8px;">${esc(state.dispatchErr)}</div>` : ""}

        <div class="dispatch-receipt" aria-live="polite">
          04:30　值班登记 ｜ B2 最后温感 −11°C（02:36） ｜ 02:50 传真回路脉冲 ｜ 门磁未报开启<br>
          报道　${state.dispatchScope === "full" ? "全链公开" : state.dispatchScope === "seo_only" ? "保守发稿" : "未选口径"}　／　时序 ${u.timelineVerified ? "已核" : "未核"}　／　原件 ${u.wireVerified ? "已核" : "未核"}<br>
          待发收件栏　消防署：${state.dispatchFire ? "已附门号及口令" : "空白"}　／　外电：${state.dispatchWire ? "已列入抄送" : "空白"}
        </div>

        <div class="end-badges">
          <span class="end-badge ${state.achievedEndings.A ? "got" : ""}">${state.achievedEndings.A ? "结局 A《替罪羊》 ✓" : "结局 A《未归档》"}</span>
          <span class="end-badge ${state.achievedEndings.B ? "got" : ""}">${state.achievedEndings.B ? "结局 B《烧毁12M》 ✓" : "结局 B《未归档》"}</span>
          <span class="end-badge ${state.achievedEndings.C ? "got" : ""}">${state.achievedEndings.C ? "结局 C《海面天亮》 ✓" : "结局 C《未归档》"}</span>
        </div>
        <div class="ascii-action dispatch-sign">
          <span>${state.dispatchScope === "full" ? "全链公开" : state.dispatchScope ? "保守发稿" : "口径未定"}　原件${u.wireVerified ? "已核" : "未核"}　外电${state.dispatchWire ? "待发" : "未选"}　消防${state.dispatchFire ? "待发" : "未选"}</span>
          <button type="button" class="vt-btn warn" data-role="exec-dispatch">[F12 签发查封前指令]</button>
        </div>
      </div>
    `;

    const appendix = el.querySelector(".tl-tools details");
    appendix?.addEventListener("toggle", () => {
      if (!appendix.isConnected) return;
      state.appendixOpen = appendix.open; saveStateDebounced();
    });
    el.querySelectorAll("[data-review]").forEach(button => button.addEventListener("click", () => {
      const key = button.dataset.review;
      state[key] = !state[key];
      button.nextElementSibling.hidden = !state[key];
      button.setAttribute("aria-expanded", String(state[key]));
      button.textContent = button.textContent.split("　").slice(0,2).join("　") + (state[key] ? "　收起 ▴" : "　复核 ▾");
      saveState();
    }));
    el.querySelectorAll("[data-scope]").forEach((b) => b.addEventListener("click", () => {
      dispatchAbandonPending = false;
      tone("click"); state.dispatchScope = b.getAttribute("data-scope"); state.dispatchErr = ""; state.ending = null; state.endingLines = null;
      saveState(); renderAll();
    }));
    el.querySelectorAll("[data-toggle]").forEach((b) => b.addEventListener("click", () => {
      dispatchAbandonPending = false;
      tone("click");
      if (b.getAttribute("data-toggle") === "fire") state.dispatchFire = !state.dispatchFire;
      else state.dispatchWire = !state.dispatchWire;
      state.dispatchErr = ""; state.ending = null; state.endingLines = null; saveState(); renderAll();
    }));

    bindClaims(el);
    const timeFields = Array.from(el.querySelectorAll("[data-tl-kst], [data-claim]"));
    const verifyTime = el.querySelector('[data-role="verify-timeline"]');
    const nextTime = (start) => {
      const ordered = timeFields.slice(start).concat(timeFields.slice(0, start));
      (ordered.find(field => !field.value.trim()) || verifyTime)?.focus();
    };
    el.querySelector('[data-role="copy-calibrated"]')?.addEventListener("click", () => {
      if (!canCopy()) return;
      // Keep KT in standard time and copy only evidence already on the desk.
      const lift = flag => shiftTime(ELEV_ROWS.find(row => row.flag === flag).slow, 11).slice(0, 5);
      const swipe = normWide(state.seal1SwipeTime).replace(/\D/g, "").slice(0, 4);
      const records = { c1: lift("UNREG_STOP"), c4: swipe.slice(0, 2) + ":" + swipe.slice(2), c6: lift("RETURN") };
      TIMELINE_RECORDS.filter(r => r.clock === "KT 局端").forEach(r => { records[r.id] = r.raw.slice(0, 5); });
      let copied = 0;
      for (const field of timeFields) {
        const value = records[field.dataset.tlKst];
        if (!value || field.value.trim()) continue;
        field.value = value;
        field.dispatchEvent(new Event("input", { bubbles: true }));
        copied++;
      }
      saveState();
      nextTime(0);
      setStatus(copied ? "抄入 " + copied + " 条。核验前仍可改写。" : "相应栏已有记录，保留原稿。");
    });
    timeFields.forEach((field, i) => {
      field.addEventListener("input", () => el.querySelector("[data-tl-error]")?.remove());
      field.addEventListener("keydown", e => {
        if (e.key !== "Enter" || e.isComposing) return;
        e.preventDefault();
        nextTime(i + 1);
      });
    });

    // Calibrate independently before comparing simultaneous on-site duties.
    el.querySelectorAll("[data-tl-kst]").forEach((inp) => inp.addEventListener("input", () => {
      state.timelineKst = { ...state.timelineKst, [inp.getAttribute("data-tl-kst")]: inp.value };
      state.unlocked.timelineVerified = false; state.timelineErr = "";
      saveStateDebounced();
    }));
    if (verifyTime && !u.timelineVerified) {
      verifyTime.addEventListener("click", () => {
        const keepAppendix = el.querySelector(".tl-tools details")?.open;
        state.appendixOpen = !!keepAppendix;
        const refreshTimes = () => {
          renderDispatch(el);
          if (keepAppendix) el.querySelector(".tl-tools details").open = true;
        };
        const filled = {};
        TIMELINE_RECORDS.forEach((r) => { filled[r.id] = timelineMinute(state.timelineKst[r.id]); });
        const empty = TIMELINE_RECORDS.find((r) => !filled[r.id]);
        let correction = empty;
        if (empty) {
          state.timelineErr = `ERR: 第 ${TIMELINE_RECORDS.indexOf(empty) + 1} 行（${empty.src}）KST 时刻未填写或格式无效（填 HHMM 或 HH:MM，带秒时须为 00–59）。`;
        } else {
          const bad = TIMELINE_RECORDS.find((r) => filled[r.id] !== r.kst);
          if (bad) {
            correction = bad;
            state.timelineKst = { ...state.timelineKst, ...filled };
            state.timelineErr = `ERR: 第 ${TIMELINE_RECORDS.indexOf(bad) + 1} 行（${bad.src}）的 KST 时刻与独立时标（21:42 碎表停摆 / 22:15 吊篮卸载）或同设备运行方向冲突，请复核该行标注的时钟源。`;
          } else if (!presenceOk(state)) {
            state.timelineKst = { ...state.timelineKst, ...filled };
            state.timelineErr = "ERR: 请对照 18F 通联单附页中的桌机录音和机电班交接簿，再核对货梯返程时刻。";
          } else {
            state.timelineKst = { ...state.timelineKst, ...filled };
            state.timelineCrew = "2";
            state.timeReviewOpen = false;
            state.unlocked.timelineVerified = true; state.timelineErr = "";
            if (showFullGates && state.dispatchWire && state.dispatchErr) refreshDispatchRequirements();
            if ((state.timelineAttempts || 0) === 0) recordPart2Note("timeline_first");
            tone("stamp"); saveState(); refreshTimes();
            el.querySelector('[data-check="time"]').scrollIntoView({block:"start"});
            setStatus("原始记录时基校准与执行者人数核验通过。", "ok");
            return;
          }
        }
        state.timelineAttempts = (state.timelineAttempts || 0) + 1;
        tone("err"); saveState(); refreshTimes();
        focusCorrection(el.querySelector(correction ? `[data-tl-kst="${correction.id}"]` :
          (state.callProof !== REVIEW_KEYS.callProof ? '[data-claim="callProof"]' : '[data-claim="liftProof"]')));
        setStatus("时基校准未通过。", "err");
      });
    }

    // Keep the sources blind during wire citation matching.
    el.querySelectorAll("[data-wc-pick]").forEach((b) => b.addEventListener("click", () => {
      tone("click");
      const key = "wc:" + b.getAttribute("data-wc-pick");
      if (appendix) state.appendixOpen = appendix.open;
      state._pickerOpen = state._pickerOpen === key ? "" : key;
      saveState(); renderDispatch(el);
      el.querySelector(`[data-wc-pick="${b.dataset.wcPick}"]`)?.scrollIntoView({block:"nearest"});
    }));
    el.querySelectorAll("[data-wc-set]").forEach((b) => b.addEventListener("click", () => {
      tone("click");
      const [sid, cid] = b.getAttribute("data-wc-set").split(":");
      state.wireCitations = { ...state.wireCitations, [sid]: cid };
      state.unlocked.wireVerified = false; state.wireReviewOpen = false; dispatchAbandonPending = false;
      state.wireErr = ""; state._pickerOpen = "";
      saveState(); renderDispatch(el);
      el.querySelector(`[data-wc-pick="${sid}"]`)?.scrollIntoView({block:"center"});
    }));
    const vwc = el.querySelector('[data-role="verify-wire"]');
    if (vwc && !u.wireVerified) {
      vwc.addEventListener("click", () => {
        let correction;
        const empty = WIRE_SLOTS.find((w) => !state.wireCitations[w.id]);
        if (empty) {
          correction = empty;
          state.wireErr = `ERR: ${empty.sec} 尚未配发文本片段，外电分社不予签发。`;
        } else {
          const used = WIRE_SLOTS.map((w) => state.wireCitations[w.id]);
          if (new Set(used).size !== used.length) {
            correction = WIRE_SLOTS[used.findIndex((id,i) => used.indexOf(id) !== i)];
            state.wireErr = "ERR: 同一段文本被重复配发至多个章节，外电分社不予签发。";
          } else {
            const bad = WIRE_SLOTS.find((w) => state.wireCitations[w.id] !== w.ans);
            if (bad) {
              correction = bad;
              const why = {
                equity: "缺少逐名股东的持股比例、实缴金额与签章权限记录",
                murder17f: "缺少 22:15 前后 380V 馈线载荷消失与吊篮回升的连续物理参数",
                lockdownB2: "缺少 02:38 取卡人与 02:41 广播指令的连续操作时序"
              }[bad.id];
              state.wireErr = `ERR: 外电分社退稿 —— ${bad.sec} 所附文本${why}，无法独立复核，请重新配发。`;
            } else {
              state.unlocked.wireVerified = true; state.wireErr = "";
              if (showFullGates && state.dispatchWire && state.dispatchErr) refreshDispatchRequirements();
              state.wireReviewOpen = false; state._pickerOpen = "";
              if ((state.wireAttempts || 0) === 0) recordPart2Note("wire_first");
              tone("stamp"); saveState(); renderDispatch(el);
              el.querySelector('[data-check="wire"]').scrollIntoView({block:"start"});
              setStatus(u.timelineVerified ? "时序与外电凭证已核验，可全链公开发稿。" : "外电凭证已核验。全链公开前还需核验时序与分工。", "ok");
              return;
            }
          }
        }
        state.wireAttempts = (state.wireAttempts || 0) + 1;
        state._pickerOpen = "";
        tone("err"); saveState(); renderDispatch(el);
        focusCorrection(el.querySelector(`[data-wc-pick="${correction.id}"]`));
        setStatus("外电片段配发未通过。", "err");
      });
    }

    el.querySelector('[data-role="exec-dispatch"]').addEventListener("click", () => {
      if (!state.dispatchScope) {
        state.dispatchErr = "终审驳回：还没定【线① 报道口径】，先选好怎么发稿。";
        tone("err"); renderAll();
        setStatus("终审拦回：还没选报道口径。", "err");
        return;
      }
      if (state.dispatchScope === "full" && state.dispatchWire && (!u.timelineVerified || !u.wireVerified)) {
        refreshDispatchRequirements();
        tone("err"); renderAll();
        setStatus("外电发稿拦截：时序或凭证引用尚未核验通过。", "err");
        return;
      }
      const { l1, l2, ending } = dispatchResult(state);
      if (l1 && !l2 && state.unlocked.b2Solved && !dispatchAbandonPending) {
        dispatchAbandonPending = true;
        state.dispatchErr = "二次确认：B2 营救报文已经就绪，但你没有发送消防破拆指令。若只发稿，消防署收不到门号和口令，老姜与崔恩贞可能因失温遇难。请勾选消防署，或再次签发确认放弃营救。";
        tone("err"); saveState(); renderAll();
        setStatus("终审暂停：请确认是否放弃已经就绪的 B2 营救。", "err");
        return;
      }
      dispatchAbandonPending = false;
      if (!l1 && !l2) {
        state.dispatchErr = (state.dispatchScope === "full" && state.unlocked.act2Verified && !state.dispatchWire)
          ? "终审驳回：只在本地发稿会被 06:00 查封令压死，请把【外电抄送】勾上，或先办妥 B2 营救。"
          : "终审驳回：发稿和 B2 营救两条线都没落定，先回去办妥至少一条。";
        tone("err"); renderAll();
        setStatus("终审驳回：两条线都没落定，或全链公开漏了外电抄送。", "err");
        return;
      }
      state.dispatchErr = "";
      state.ending = ending;
      state.endingLines = { l1, l2 };
      state.achievedEndings[state.ending] = true;
      if (state.ending === "C") {
        if ((state.hintsUsed || 0) === 0) recordPart2Note("no_hint_c");
        if (state.strictMode && !state.usedAssistInRun) recordPart2Note("strict_c");
      }
      if (state.achievedEndings.A && state.achievedEndings.B && state.achievedEndings.C) recordPart2Note("all_endings");
      state.paneA = "endingView";
      tone("stamp"); saveState(); renderAll();
      playCutscene("act4_dispatch");
      setStatus(`查封前指令已执行，进入结局 ${state.ending}。`, "ok");
    });
  }


  function buildEndingCardPNG(eKey, meta) {
    const c = document.createElement("canvas");
    c.width = 960; c.height = 580;
    const ctx = c.getContext("2d");

    ctx.fillStyle = "#e8e3d5";
    ctx.fillRect(0, 0, 960, 580);

    ctx.strokeStyle = "#1b2833";
    ctx.lineWidth = 4;
    ctx.strokeRect(18, 18, 924, 544);
    ctx.lineWidth = 1;
    ctx.strokeRect(26, 26, 908, 528);

    ctx.fillStyle = "#13222e";
    ctx.fillRect(26, 26, 908, 52);
    ctx.fillStyle = "#d8e4ee";
    ctx.font = "bold 16px monospace";
    ctx.fillText("东海日报 · 1997 特别归档结案卡", 46, 58);
    ctx.fillStyle = "#88b6d6";
    ctx.font = "14px monospace";
    ctx.fillText("JISE-NET v3.2  |  案号：JISE-971122", 630, 58);

    ctx.fillStyle = "#1b1c1e";
    ctx.font = "bold 34px serif";
    ctx.fillText(meta.title, 48, 138);
    ctx.fillStyle = "#4b5259";
    ctx.font = "15px monospace";
    ctx.fillText(meta.tag, 48, 168);

    ctx.save();
    ctx.translate(775, 136);
    ctx.rotate(-0.12);
    ctx.strokeStyle = "#9e2323";
    ctx.lineWidth = 3;
    ctx.strokeRect(-115, -28, 230, 56);
    ctx.lineWidth = 1;
    ctx.strokeRect(-110, -23, 220, 46);
    ctx.fillStyle = "#9e2323";
    ctx.font = "bold 20px serif";
    ctx.textAlign = "center";
    ctx.fillText(meta.stamp, 0, 7);
    ctx.restore();

    ctx.strokeStyle = "#9c9687";
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(48, 190); ctx.lineTo(912, 190); ctx.stroke();

    const { l1, l2 } = state.endingLines || dispatchResult(state);
    const rows = [
      ["第一幕 · 17F 物理复核", "东翼时钟基准校准 ✓ ｜ 隐藏设备井挂载 ✓ ｜ 380V 吊篮异常摘录 ✓"],
      ["第二幕 · 7749 资金去向", "12 笔往来账目已核对 ✓ ｜ 18F 加密分区解封 ✓"],
      ["第三幕 · 内网与 B2 营救", state.unlocked.b2Solved ? "封锁令溯源核验 ✓ ｜ 寄件人身份确认 ✓ ｜ B2 离线旁路解算 ✓" : "未完成 B2 冷库本地消防旁路解算"],
      ["第四幕 · 06:00 双线终审", `线① 顶层公开与外电：${l1 ? "✓ 达标" : "✗ 未达标"}   ｜   线② B2 消防破拆：${l2 ? "✓ 达标" : "✗ 未达标"}`],
      ["核查记录统计", `核查口径：${state.strictMode ? "严格核查" : "标准核查"} ｜ 摘录 ${state.clips.length} 条 ｜ ` + (eKey === "C" ? "全链已归档" : "分支已归档")]
    ];
    let y = 232;
    rows.forEach(([k, v]) => {
      ctx.fillStyle = "#5c4d32";
      ctx.font = "bold 14px monospace";
      ctx.fillText(k, 48, y);
      ctx.fillStyle = "#1d2226";
      ctx.font = "15px sans-serif";
      ctx.fillText(v, 255, y);
      y += 42;
    });

    ctx.strokeStyle = "#9c9687";
    ctx.beginPath(); ctx.moveTo(48, 502); ctx.lineTo(912, 502); ctx.stroke();
    ctx.fillStyle = "#4c545c";
    ctx.font = "13px monospace";
    ctx.fillText("东海日报社夜间核查归档  |  1997-11-22", 48, 530);
    ctx.fillText(`结案 ${eKey}  |  1997-11-22 06:00 KST`, 580, 530);

    return c.toDataURL("image/png");
  }

  function renderEnding(el) {
    const e = state.ending;
    const map = {
      A: {
        tag: "结局 A · 假设分支（线①✗ / 线②✓）",
        title: "《替罪羊的坠落》",
        stamp: "已发稿 · 缓封",
        body: [
          "1997 年 11 月 22 日 05:48，东海消防破拆队凭你同步传去的本地旁路口令 <code>204248</code> 强行撬开 B2-204 旧冷库厚钢门，将已出现重度失温症状的老姜与崔恩贞（郑秀妍）一同抬出送往东海市立医院。",
          "由于你在 06:00 前选择了保守发稿（或未能通过外电同步突破本地查封），早报仅实名指控了前台执行人徐明泽，扣下了 <code>18F_EQUITY_15PCT.raw</code> 暗股总表。东海地检署顺势收网将徐明泽收押，对外宣称“查获企业高管侵占与杀人恶性个案”。",
          "三天后，东海看守所对外通报徐明泽于单人羁押室内“突发心梗抢救无效身亡”，检方随后对徐明泽作出不起诉处分。次月，济世实业借 IMF 金融重组之机剥离债务、换壳更名，赵奉吉与具泰成未再被立案。老姜出院后没再回报社，托人捎来一张字条，说搬去釜山投奔亲戚，此后再无音讯。本案尚未最终定稿。"
        ]
      },
      B: {
        tag: "结局 B · 假设分支（线①✓ / 线②✗）",
        title: "《烧毁的 12M》",
        stamp: "头条见报 · 12M 焚毁",
        body: [
          "1997 年 11 月 22 日 05:58，距查封令生效还有两分钟，《东海日报》号外与汉城总社、外电驻韩分社同步发出 12.00 亿资金去向和 18F 暗股分红总表。当天上午，国会议员赵奉吉被迫宣布退出国会调查委员会，东海地检署次长具泰成被法务部停职立案。",
          "但你没能在断线前把 <code>B2-204</code> 坐标与本地消防旁路口令送达消防署。凌晨 05:52，18F 留守人员在撤离前点燃 12M 胶卷焚毁炉灭证，同时拉断 B2 地下层电源并插死外侧机械锁闩。",
          "天亮后，消防员扑灭 12M 浓烟再逐层排查、破开冰封变形的 B2-204 厚钢门时，冷库早已跌破临界低温，只余半截扯断的松下传真测试线和那只旧铁茶罐。老姜与崔恩贞均因重度失温遇难。本案尚未最终定稿。"
        ]
      },
      C: {
        tag: "结案 C · 1997-11-22 06:00（线①✓ / 线②✓）",
        title: "《海面天亮》",
        stamp: "核查归档 · 1997",
        body: [
          "<img class='ev-photo' src='assets/images/ev_dawn_harbor_web.jpg' alt='1997年11月22日东海港破晓海面'>",
          "1997 年 11 月 22 日 05:44，东海消防破拆队按你传去的 <code>B2-204 / 204248</code> 冲开零下十一度的地下冷库，将手脚冻僵、怀里仍护着笔记本的老姜与裹着深蓝外套的崔恩贞（郑秀妍）一同抬出地面。老姜摊开本子晾水，扉页那张九四年的剪报粘在了封皮上。他拿指甲挑了一下，又放下了。06:40，她带着 <code>CE-8305</code> 旧茶罐赶到东海日报外电传真机前，与你第一次正式见面。",
          "05:58，赶在具泰成签发的查封令生效前两分钟，17F 坠亡复核、7749 十二亿资金流向与 18F 暗股总表同步经汉城总社与外电发出。同一时刻，18F 留守者点燃 12M 胶卷焚毁炉企图灭证，被赶到的特警当场控制。清晨六点，东海日报社夜班印刷机重新开动，第一批早报被搬上了街头报刊亭。七点，特搜组在济世大厦地下车库截获正准备离境的徐明泽；具泰成同日被停职拘传，国会议员赵奉吉在汉城宣布辞去公职，接受特别检察。随行安保组长亦被列为车成勋遇害案共犯，另案侦查。<code>CE-8305</code> 旧茶罐与罐底油纸已作为车成勋案与金融犯罪的原始凭证移送检方入卷。",
          "【11 月 25 日追记】撤销免检批示后，复检报告确认车成勋死于颈部受压，坠落所致损伤形成于死后。安保组长供认在 12M 动手，随后运走遗体。碎表只能标记现场冲突，死亡的确切分钟无法判定。",
          "【公诉范围与时效补记】1997 年检方提起公诉的范围<strong>仅包括车成勋遇害案及现行金融犯罪</strong>。1987 年龙山五海工艺三十二人命案因证据分属不同时期，被检方分案搁置，未一并起诉。按韩国《刑诉法》，普通公诉时效十五年自 1987.08.28 起算，届满日为 <strong>2002 年 8 月 27 日 24:00</strong>。",
          "<div class='pencil-note'><strong>【12M 井道残灰中拾获的焦边残页（1982.08.27）】</strong><br><img class='ev-photo' src='assets/images/ev_1982_land_deed_web.jpg' alt='12M残灰中拾获的1982焦边档案残页' style='margin:8px 0;'>消防员在 12M 焚毁炉底筛出一角未烧透的厚公文纸，右上角残留半枚褪色方印，抬头仅余半行宋体：<code>1982 年龙山沿海 00 号土地划拨令</code>。最底端经办人栏被火烧去姓氏，只剩一个墨印编号：<strong>00 号</strong>，旁侧以朱红手写批注三个小字：<strong>点灯人</strong>。</div>"
        ]
      }
    };
    const d = map[e] || map.C;
    const archNotes = loadEndingArchive().notes;
    if (state.ledgerFirstTry) archNotes.ledger_first = true;
    const achList = PART2_AUDIT_NOTES.map((n) => ({ ok: !!archNotes[n.id], name: n.title, desc: n.desc }));
    const achHtml = `
      <div style="margin-top:14px; padding:10px 12px; border:1px solid #b5afa0; background:#f3efe3;">
        <div style="font-size:12px; font-weight:700; color:#3d372b; margin-bottom:8px;">【本次核查附记 · ${state.strictMode ? "严格核查" : "标准核查"}】</div>
        <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(180px,1fr)); gap:6px;">
          ${achList.map((a) => `<div style="padding:6px 8px; border:1px solid ${a.ok ? "#2d6b43" : "#c5bfb0"}; background:${a.ok ? "#e7f3ea" : "#ebe7dc"}; font-size:11.5px; color:${a.ok ? "#1a4a2c" : "#7c7669"};">
            <strong>${a.ok ? "[已录]" : "[未录]"} ${esc(a.name)}</strong><div style="font-size:10.5px; margin-top:2px;">${esc(a.desc)}</div>
          </div>`).join("")}
        </div>
      </div>
    `;
    const chronicleHtml = `
      <details style="margin-top:12px; border:1px solid #aba698; background:#f7f4ec; padding:8px 12px;">
        <summary style="cursor:pointer; font-weight:700; font-size:12.5px; color:#2b261e;">【展开 · 1982–1997 涉案时间线核对表】</summary>
        <div class="mono-block" style="margin-top:8px; font-size:11.5px; line-height:1.7;">1982.08.27  龙山沿海 00 号土地划拨令签发（经办落款残印：00 号点灯人）。
1983.05     龙山五海慈爱院挂牌；崔恩熙（OH-003）与妹妹崔恩贞留存旧铁茶罐 CE-8305。
1985.11–86  五海 7749 匿名户分流 7.50 亿，经壳公司支付济世大厦购地及施工款（暗藏 12M 井道）。
1986.05.19  《东海日报》报道副市长赵奉吉前一日视察龙山厂。吴美善证实徐明泽陪同。
1987 年初   济世大厦竣工启用。
1987.02–07  7749 再分流 4.50 亿转为 LIGHTHOUSE-HK 离岸暗股（徐 60% / 赵 25% / 具 15%）。
1987.08.24  崔恩熙深夜拓下蓝复写底联托人带给崔恩贞；当夜吴美善翻墙逃出。
1987.08.28  龙山五海阁楼三十二人遇难；时任东海地检署检察官具泰成压下尸检复核。
1990.04.12  崔恩贞经家庭法院核准随母改名郑秀妍，1993 年考入济世实业 12F 潜伏。
1994.06.14  《灯塔之下》见报；次日老姜失联；06.16 具泰成中止侦查并于 06.20 另收 0.48 亿封口款。
1997.11.21  IMF 求援之夜：12M 碎表停在 21:42，21:56 车成勋工牌刷开 17F，22:15 窗外吊篮卸载；郑秀妍硬拔 RAID 1 寄出纸箱。
1997.11.22  ${e === "C" ? "05:44 消防破拆 B2，05:58 全链报道发出。1987 命案被分案搁置，15 年公诉时效于 2002.08.27 24:00 届满。" : e === "A" ? "05:48 消防破拆 B2，早报只刊出徐明泽一线。" : "05:52 冷库断电，05:58 全链报道发出，营救报文未发。"}</div>
      </details>
    `;
    el.innerHTML = `
      <article class="sheet">
        <div class="sheet-hdr">
          <span>${esc(d.tag)}</span>
          <span class="red-stamp">${esc(d.stamp)}</span>
        </div>
        <h1>${esc(d.title)}</h1>
        <div class="end-badges" style="margin-bottom:14px;">
          <span class="end-badge ${state.achievedEndings.A ? "got" : ""}">${state.achievedEndings.A ? "结局 A《替罪羊》 ✓" : "结局 A《未归档》"}</span>
          <span class="end-badge ${state.achievedEndings.B ? "got" : ""}">${state.achievedEndings.B ? "结局 B《烧毁12M》 ✓" : "结局 B《未归档》"}</span>
          <span class="end-badge ${state.achievedEndings.C ? "got" : ""}">${state.achievedEndings.C ? "结局 C《海面天亮》 ✓" : "结局 C《未归档》"}</span>
        </div>
        ${d.body.map((b) => (b.startsWith("<div") || b.startsWith("<img") ? b : `<p>${b}</p>`)).join("")}
        ${achHtml}
        ${chronicleHtml}
        <div style="margin-top:14px; padding:9px 12px; border-top:1px dashed #8f8268; border-bottom:1px dashed #8f8268; font-size:12px; line-height:1.75; color:#3d372b; background:#f5f1e6;">
          <strong>〔 东海档案 · 全卷索引 〕</strong><br>
          Ⅰ《五海旧案》（1994）｜ Ⅱ《济世大厦》（1997）｜ Ⅲ《归海零点》（2002）<br>
          <span style="color:#5a5346;">调阅同系列其余卷宗：请在当前平台检索作者名「Bobby」，或直接搜索作品名「五海旧案」「归海零点」。</span>
        </div>
        <div style="margin-top:18px; padding-top:10px; border-top:1px solid #aba698; display:flex; gap:8px; flex-wrap:wrap;">
          <button type="button" class="vt-btn" data-role="back-dispatch">[返回 06:00 终审台重选分支]</button>
          <button type="button" class="vt-btn ok" data-role="open-save-end">[导出结案记录串]</button>
          <button type="button" class="vt-btn amb" data-role="export-png">[生成 1997 结案卡 PNG]</button>
        </div>
        <div data-role="png-preview" style="margin-top:12px;"></div>
        <div style="margin-top:16px; padding-top:10px; border-top:1px dashed #aba698; display:flex; justify-content:space-between; flex-wrap:wrap; gap:6px; font-size:11.5px; color:#6b6254;">
          <span>《济世大厦》 · 东海档案 Ⅱ</span><span>策划与制作：Bobby</span>
        </div>
      </article>
    `;
    el.querySelector('[data-role="back-dispatch"]').addEventListener("click", () => openDoc("dispatch"));
    el.querySelector('[data-role="open-save-end"]').addEventListener("click", () => {
      document.getElementById("btnSave").click();
    });
    el.querySelector('[data-role="export-png"]').addEventListener("click", () => {
      const url = buildEndingCardPNG(e || "C", d);
      const box = el.querySelector('[data-role="png-preview"]');
      box.innerHTML = `
        <div style="font-size:12px; color:#2b261e; background:#efe9d8; border:1px dashed #8a7e63; padding:8px 10px; margin-bottom:8px; line-height:1.6;">
          <strong>结案归档卡已生成：</strong><br>
          电脑端已尝试自动下载 PNG；<strong>微信或手机浏览器若未自动下载，请直接长按下方图片保存到相册</strong>。
        </div>
        <img src="${url}" alt="1997 结案卡" style="max-width:100%; height:auto; border:1px solid #6b6557; display:block;">
      `;
      try {
        const a = document.createElement("a");
        a.href = url;
        a.download = `jise_tower_1997_ending_${e || "C"}.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
      } catch (err) {}
      tone("stamp");
      setStatus("1997 结案档案卡已生成。", "ok");
    });
  }

  function renderCast(el) {
    el.innerHTML = `
      <article class="sheet">
        <div class="sheet-hdr">
          <span>东海日报剪报室旧档 ｜ 卷号 87-0829</span>
          <span>1994 归档</span>
        </div>
        <h1>1994 东海档案序章与关联人名卡</h1>
        <div class="mono-block">【1994 年 6 月旧案备忘（承接《灯塔之下》报道）】
1994.06.14：《灯塔之下》见报，涉及 7749 账户、8804 派车单与免责密约；当日下午检方对济世大厦 18F 执行搜查查封。
1994.06.15 01:42—清晨：老姜来电留话“天亮以后别一个人出门”，天亮后于东海港渡轮码头附近失联；你被调入地下资料室。
1994.06.16：东海地检署次长具泰成以卷宗来源违规为由正式签发中止侦查令，五海案转入长期挂案库。</div>
        ${CLIPPING_PROFILES.map((c) => `
          <div class="clipping-item">
            <img src="${c.img}" alt="${esc(c.name)}">
            <div>
              <h3>${esc(c.name)}</h3>
              <div class="meta">${esc(c.meta)}</div>
              <p>${esc(c.text)}</p>
            </div>
          </div>
        `).join("")}
        <div class="clipping-item" style="border-bottom:none;">
          <div>
            <h3>文成哲（留存索引 · 无近照）</h3>
            <div class="meta">原五海工号 OH-019 ｜ 采购助理 ｜ 釜山住院在册幸存者</div>
            <p>1987 年 8 月 24 日案发前因病赴釜山住院，未进入阁楼夹层，系另一名在册存活人员。本案暂不展开，仅保留其住院前移交的采购外勤登记簿与印章底档索引，留待后续旧案重启调阅。</p>
          </div>
        </div>
      </article>
    `;
  }

  function getPinMeta(docId) {
    if (!docId || docId === "board" || docId === "dossier" || docId === "find" || docId === "endingView") return null;
    const d = STATIC_DOCS[docId];
    if (d) {
      return { docId, title: d.title, src: getPath(docId).split("\\").pop(), note: "" };
    }
    const extra = {
      js07: { title: "东翼门禁原始流水 (ACCESS_EAST)", src: "ACCESS_EAST.log" },
      js09: { title: "1986 东翼建筑剖面图", src: "JS-1986-ARC-07.dwg" },
      js10: { title: "货梯 C 控制器与编码器日志", src: "ELEV_C_PLC.log" },
      js11: { title: "19F 380V 吊篮控制电流", src: "PWR_380V_RF.csv" },
      js12: { title: "12M 井道缓存与 21:42 碎表", src: "CAM_12M_DUMP.raw" },
      cctv17: { title: "17F 22:14 监控截帧", src: "CAM_17F_2214.cam" },
      ledger: { title: "7749 十二亿资金流水", src: "LEDGER_7749_8587.csv" },
      g06: { title: "B2 冷库周期脉冲", src: "B2_LOOP_PULSE.raw" },
      b2tty: { title: "B2 消防旁路控制台", src: "B2_RESCUE_CONSOLE.tty" },
      dispatch: { title: "06:00 终审发稿台", src: "DISPATCH_0600.tty" },
      cast: { title: "1994-1997 人物名录", src: "NAMES.idx" }
    };
    if (extra[docId]) return { docId, ...extra[docId], note: "" };
    return null;
  }

  function boardHasRoom(forLinks = false) {
    const current = forLinks ? state.boardLinks : state.boardCards;
    const limit = forLinks ? NOTE_LIMITS.links : NOTE_LIMITS.cards;
    if (current.length < limit) return true;
    const unit = forLinks ? "条连线" : "张卡片";
    setStatus(`已达到 ${limit} ${unit}上限，请先整理线索板。旧记录会保留。`, "err");
    tone("err");
    return false;
  }

  // Preserve an existing over-limit entry until the player chooses to shorten it.
  function bindNote(field, original, limit, write) {
    field.value = original;
    field.maxLength = Math.max(limit, original.length);
    const count = document.createElement("small");
    count.className = "note-count";
    field.after(count);
    const update = () => {
      count.textContent = field.value.length > limit ? `旧稿已保留 · ${field.value.length} 字` : `${field.value.length} / ${limit}`;
    };
    update();
    if (field.disabled) return;
    const warn = () => {
      count.textContent = `超出 ${limit} 字，未写入`;
      setStatus(`这条笔记最多 ${limit} 字。请精简后再写入。`, "err");
    };
    field.addEventListener("paste", event => {
      const text = event.clipboardData?.getData("text/plain")?.replace(/\r\n?/g, "\n");
      if (text && field.value.length - (field.selectionEnd - field.selectionStart) + text.length > field.maxLength) {
        event.preventDefault();
        warn();
      }
    });
    field.addEventListener("input", () => {
      if (field.value.length > field.maxLength) {
        field.value = original;
        warn();
        return;
      }
      original = field.value;
      update();
      write(original);
      saveState();
    });
  }

  function pinToBoard(docId) {
    const meta = getPinMeta(docId);
    if (!meta) { setStatus("这个页面没有可钉入线索板的原始卷宗。", "err"); tone("err"); return; }
    if (state.boardCards.some((c) => c.docId === docId)) {
      state.paneA = "board"; saveState(); renderAll();
      setStatus(`「${meta.title}」已在 F4 线索板上。`);
      return;
    }
    if (!boardHasRoom()) return;
    const idx = state.boardCards.length;
    state.boardCards.push({
      id: "bc_" + Date.now().toString(36) + "_" + idx,
      docId: meta.docId,
      title: meta.title,
      src: meta.src,
      note: "",
      status: "open",
      ...freeBoardSlot(state.boardCards)
    });
    tone("stamp"); saveState(); renderAll();
    setStatus(`已将「${meta.title}」钉入 [F4 线索板]。`, "ok");
  }

  function renderBoard(el) {
    const cards = state.boardCards;
    const links = state.boardLinks;
    const byId = new Map(cards.map(c => [c.id, c]));
    const height = cards.reduce((h, c) => Math.max(h, c.y + BOARD_ROW), 720);
    const oldStage = el.querySelector("#boardStage");
    const scrollX = oldStage?.scrollLeft || 0, scrollY = oldStage?.scrollTop || 0;
    const openCnt = cards.filter((c) => c.status === "open").length;
    const confCnt = cards.filter((c) => c.status === "conflict").length;
    const verCnt = cards.filter((c) => c.status === "verified").length;
    const linkStart = state.boardLinkDraft;

    const svgLinePaths = [];
    const svgLinkTags = [];
    links.forEach((l) => {
      const a = byId.get(l.from);
      const b = byId.get(l.to);
      if (!a || !b) return;
      const x1 = a.x + 107, y1 = a.y + 52, x2 = b.x + 107, y2 = b.y + 52;
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
      const stroke = l.kind === "conflict" ? "#e05a47" : "#4da6ff";
      const rw = Math.max(72, l.label.length * 11 + 14);
      const isEditing = state.boardEditLinkId === l.id;
      svgLinePaths.push(`<line data-line-id="${esc(l.id)}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${isEditing ? "3.2" : "2.2"}" stroke-dasharray="${l.kind === "conflict" ? "6,4" : "none"}" />`);
      svgLinkTags.push(`<g data-link-id="${esc(l.id)}">
        <rect x="${mx - rw / 2}" y="${my - 10}" width="${rw}" height="18" fill="${isEditing ? "#000080" : "#18201b"}" stroke="${stroke}" stroke-width="1" />
        <text x="${mx}" y="${my + 3}" fill="#f7f2e4" font-size="10" font-family="monospace" text-anchor="middle" pointer-events="none">${esc(l.label)}</text>
      </g>`);
    });
    const cardShort = (id) => {
      const c = byId.get(id);
      const t = c ? c.title : "?";
      return t.length > 10 ? t.slice(0, 10) + "…" : t;
    };

    const cardsHtml = cards.map((c) => {
      const stLabel = c.status === "conflict" ? "[矛盾]" : c.status === "verified" ? "[已印证]" : "[待查]";
      const isSel = linkStart === c.id;
      return `<div class="b-card ${esc(c.status)} ${isSel ? "sel" : ""}" data-cid="${esc(c.id)}" style="left:${c.x}px; top:${c.y}px;">
        <div class="b-hdr" data-drag="${esc(c.id)}">
          <span>${esc(stLabel)}</span>
          <span style="opacity:.85;">${c.docId ? "原件" : "自建"}</span>
        </div>
        <div class="b-body">
          ${c.docId
            ? `<div class="b-title">${esc(archiveLabel(c.docId) || c.title)}</div>`
            : `<input type="text" class="b-title-input" data-ctitle="${esc(c.id)}" value="${esc(c.title)}" maxlength="40" placeholder="命名这个待查疑点…" />`}
          <div class="b-src">${esc(c.src)}</div>
          <textarea class="b-note" data-cnote="${esc(c.id)}" placeholder="写下你自己的推理备注或未解疑问……">${esc(c.note)}</textarea>
          <div class="b-foot">
            <button type="button" class="b-pill" data-cstatus="${esc(c.id)}">状态:${esc(stLabel)}</button>
            <div style="display:flex; gap:3px;">
              ${c.docId ? `<button type="button" class="b-mini" data-copen="${esc(c.docId)}">原件</button>` : ""}
              <button type="button" class="b-mini" data-cdel="${esc(c.id)}">删</button>
            </div>
          </div>
        </div>
      </div>`;
    }).join("");

    el.innerHTML = `
      <div class="board-wrap">
        <div class="board-bar">
          <button type="button" class="fkey" id="btnAddOpenCard">[+ 新建待查疑点]</button>
          <button type="button" class="fkey ${state.boardMode === "drag" ? "active" : ""}" id="btnModeDrag">[拖拽排布]</button>
          <button type="button" class="fkey ${state.boardMode === "link_support" ? "active" : ""}" id="btnModeSup">[连线:印证(蓝)]</button>
          <button type="button" class="fkey ${state.boardMode === "link_conflict" ? "active" : ""}" id="btnModeCon">[连线:矛盾(红)]</button>
          <button type="button" class="fkey" id="btnExportBoard">[导出已印证至手记]</button>
          <span style="margin-left:auto;">卡片:${cards.length}/${NOTE_LIMITS.cards} (待查:${openCnt} 矛盾:${confCnt} 印证:${verCnt}) ｜ 连线:${links.length}/${NOTE_LIMITS.links}</span>
        </div>
        ${(() => {
          const editL = state.boardEditLinkId ? links.find((x) => x.id === state.boardEditLinkId) : null;
          if (!editL) return "";
          return `<div class="board-bar" id="boardLinkEditBar" style="background:#d4d0c8;">
            <span>编辑连线标签:</span>
            <input type="text" id="boardLinkLabelInput" maxlength="24" value="${esc(editL.label)}" style="width:170px; font-family:var(--mono); font-size:11px; padding:2px 5px; background:#fff; border:1px inset #808080; color:#000;" />
            <button type="button" class="fkey" id="btnSaveLinkLabel">[保存标签]</button>
            <button type="button" class="fkey" id="btnToggleLinkKind">[切换:${editL.kind === "conflict" ? "矛盾(红)" : "印证(蓝)"}]</button>
            <button type="button" class="fkey" id="btnDeleteLink">[删除此连线]</button>
            <button type="button" class="fkey" id="btnCancelLinkEdit">[取消]</button>
          </div>`;
        })()}
        <div class="board-stage" id="boardStage">
          ${cards.length === 0 ? `<div style="padding:26px; color:#d8d2c2; font-family:var(--mono); font-size:12px; line-height:1.9;">
            <div>[EVIDENCE_BOARD.wrk — 空白线索板] 尚未钉入卷宗，可按以下步骤操作：</div>
            <div>1) 打开任意真实卷宗或控制台，点击窗格右上角 <strong>[+ 钉入线索板]</strong>；</div>
            <div>2) 点击上方 <strong>[+ 新建待查疑点]</strong> 记下疑点（如「19F 天台无刷卡人是怎么出去的？」）；</div>
            <div>3) 自由拖拽卡片位置，切换 [连线:印证/矛盾] 点击两张卡片自行建立关系（点击连线标签或下方批注条可编辑/删除）。</div>
          </div>` : ""}
          <div class="board-canvas" id="boardCanvas" style="height:${height}px">
            <svg class="board-svg board-svg-lines" viewBox="0 0 1120 ${height}">${svgLinePaths.join("")}</svg>
            ${cardsHtml}
            <svg class="board-svg board-svg-tags" viewBox="0 0 1120 ${height}">${svgLinkTags.join("")}</svg>
          </div>
        </div>
        ${links.length ? `<div class="board-bar board-link-strip" aria-label="连线批注清单">
          <span style="flex-shrink:0;">连线批注:</span>
          ${links.map((l) => `<button type="button" class="fkey" data-link-jump="${esc(l.id)}" style="${state.boardEditLinkId === l.id ? "background:#000080;color:#fff;" : ""}">${esc(cardShort(l.from))} ↔ ${esc(cardShort(l.to))}［${esc(l.label)}］</button>`).join("")}
        </div>` : ""}
      </div>
    `;

    el.querySelector("#boardStage").scrollTo(scrollX, scrollY);
    el.querySelectorAll("[data-link-jump]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.boardEditLinkId = btn.dataset.linkJump;
        tone("click"); renderAll();
        setStatus("可在线索板工具栏修改该连线的关系文字或删除连线。");
      });
    });

    el.querySelector("#btnAddOpenCard").addEventListener("click", () => {
      if (!boardHasRoom()) return;
      const idx = state.boardCards.length;
      state.boardCards.push({
        id: "bc_q_" + Date.now().toString(36) + "_" + idx,
        docId: "",
        title: `待查疑点 #${idx + 1}`,
        src: "手记自建 · 待查",
        note: "",
        status: "open",
        ...freeBoardSlot(state.boardCards)
      });
      tone("click"); saveState(); renderAll();
      el.querySelector(".b-card:last-of-type")?.scrollIntoView({ block: "nearest", inline: "nearest" });
    });
    el.querySelector("#btnModeDrag").addEventListener("click", () => { state.boardMode = "drag"; state.boardLinkDraft = null; tone("click"); renderAll(); });
    el.querySelector("#btnModeSup").addEventListener("click", () => { state.boardMode = "link_support"; state.boardLinkDraft = null; tone("click"); renderAll(); });
    el.querySelector("#btnModeCon").addEventListener("click", () => { state.boardMode = "link_conflict"; state.boardLinkDraft = null; tone("click"); renderAll(); });
    el.querySelector("#btnExportBoard").addEventListener("click", () => {
      if (state.unlocked.act3Sealed) {
        setStatus("三幕手记已封存，线索板的备注仍可修改。", "err"); tone("err"); return;
      }
      const picked = state.boardCards
        .filter((c) => (c.status === "verified" || c.status === "conflict") && (c.note || "").trim().length > 0)
        .map((c) => `[${c.status === "verified" ? "已印证" : "矛盾"}] ${c.title} — ${c.note.trim().replace(/\s+/g, " ")}`);
      if (!picked.length) { setStatus("请先为标为「已印证」或「矛盾」的卡片亲手写下批注，再导出至手记。", "err"); tone("err"); return; }
      const joined = picked.join("；");
      const targetKey = !state.unlocked.act1Sealed ? "conclusionText" : !state.unlocked.act2Sealed ? "conclusionAct2" : "conclusionAct3";
      const existing = state[targetKey] || "";
      const nextText = existing ? `${existing}\n${joined}` : joined;
      if (nextText.length > NOTE_LIMITS.chapter) {
        setStatus(`追加后超过 ${NOTE_LIMITS.chapter} 字，未写入。请精简线索板备注或手记。`, "err"); tone("err"); return;
      }
      state[targetKey] = nextText;
      tone("ok"); saveState(); openDoc("dossier");
      setStatus("已将 F4 线索板结论追加到当前幕手记（未解决项请保留在 F4 继续核查）。", "ok");
    });

    el.querySelectorAll("[data-ctitle]").forEach((inp) => {
      inp.addEventListener("input", () => {
        const c = state.boardCards.find((x) => x.id === inp.dataset.ctitle);
        if (c) { c.title = inp.value.slice(0, 40) || "未命名待查项"; saveState(); }
      });
      inp.addEventListener("click", (ev) => ev.stopPropagation());
    });

    el.querySelectorAll("[data-cnote]").forEach((ta) => {
      const c = byId.get(ta.dataset.cnote);
      if (c) bindNote(ta, c.note, NOTE_LIMITS.cardText, value => { c.note = value; });
    });
    el.querySelectorAll("[data-cstatus]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const c = state.boardCards.find((x) => x.id === btn.dataset.cstatus);
        if (!c) return;
        c.status = c.status === "open" ? "conflict" : c.status === "conflict" ? "verified" : "open";
        tone("click"); saveState(); renderAll();
      });
    });
    el.querySelectorAll("[data-copen]").forEach((btn) => {
      btn.addEventListener("click", () => openDoc(btn.dataset.copen));
    });
    el.querySelectorAll("[data-cdel]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const cid = btn.dataset.cdel;
        state.boardCards = state.boardCards.filter((x) => x.id !== cid);
        state.boardLinks = state.boardLinks.filter((l) => l.from !== cid && l.to !== cid);
        if (state.boardLinkDraft === cid) state.boardLinkDraft = null;
        tone("click"); saveState(); renderAll();
      });
    });
    el.querySelectorAll("[data-link-id]").forEach((g) => {
      g.addEventListener("click", () => {
        state.boardEditLinkId = g.dataset.linkId;
        tone("click"); renderAll();
        setStatus("可在线索板工具栏修改该连线的关系文字或删除连线。");
      });
    });
    const saveLinkBtn = el.querySelector("#btnSaveLinkLabel");
    if (saveLinkBtn) {
      const inp = el.querySelector("#boardLinkLabelInput");
      const commit = () => {
        const l = state.boardLinks.find((x) => x.id === state.boardEditLinkId);
        if (l && inp) {
          l.label = (inp.value || "").trim().slice(0, 24) || "关联";
          state.boardEditLinkId = null;
          tone("ok"); saveState(); renderAll();
          setStatus("已更新连线关系标签。", "ok");
        }
      };
      saveLinkBtn.addEventListener("click", commit);
      inp?.addEventListener("keydown", (ev) => {
        if (ev.isComposing || ev.keyCode === 229) return;
        if (ev.key === "Enter") { ev.preventDefault(); commit(); }
      });
      el.querySelector("#btnToggleLinkKind")?.addEventListener("click", () => {
        const l = state.boardLinks.find((x) => x.id === state.boardEditLinkId);
        if (l) { l.kind = l.kind === "conflict" ? "support" : "conflict"; tone("click"); saveState(); renderAll(); }
      });
      el.querySelector("#btnDeleteLink")?.addEventListener("click", () => {
        state.boardLinks = state.boardLinks.filter((l) => l.id !== state.boardEditLinkId);
        state.boardEditLinkId = null;
        tone("click"); saveState(); renderAll();
        setStatus("已移除该条自建连线。");
      });
      el.querySelector("#btnCancelLinkEdit")?.addEventListener("click", () => {
        state.boardEditLinkId = null; tone("click"); renderAll();
      });
    }

    el.querySelectorAll(".b-card").forEach((cardEl) => {
      cardEl.addEventListener("click", (ev) => {
        if (ev.target.closest("button, textarea, input")) return;
        if (state.boardMode === "drag") return;
        const cid = cardEl.dataset.cid;
        if (!state.boardLinkDraft) {
          state.boardLinkDraft = cid;
          tone("click"); renderAll();
          setStatus("已选中起点卡片，请再点击另一张卡片完成连线。");
        } else if (state.boardLinkDraft === cid) {
          state.boardLinkDraft = null; renderAll();
        } else {
          const kind = state.boardMode === "link_conflict" ? "conflict" : "support";
          const exists = state.boardLinks.some((l) => (l.from === state.boardLinkDraft && l.to === cid) || (l.from === cid && l.to === state.boardLinkDraft));
          if (!exists && boardHasRoom(true)) {
            state.boardLinks.push({
              id: "bl_" + Date.now().toString(36),
              from: state.boardLinkDraft,
              to: cid,
              kind,
              label: kind === "conflict" ? "时间/口供矛盾" : "证据互证"
            });
            tone("stamp");
          }
          state.boardLinkDraft = null;
          saveState(); renderAll();
        }
      });
    });

    // Pointer drag for cards
    el.querySelectorAll("[data-drag]").forEach((hdr) => {
      hdr.addEventListener("pointerdown", (e) => {
        if (state.boardMode !== "drag") return;
        const cid = hdr.dataset.drag;
        const card = state.boardCards.find((x) => x.id === cid);
        const cardEl = hdr.closest(".b-card");
        if (!card || !cardEl) return;
        e.preventDefault();
        const startX = e.clientX, startY = e.clientY;
        const origX = card.x, origY = card.y;
        const stageScale = () => {
          const canvas = document.getElementById("boardCanvas");
          return canvas ? (canvas.getBoundingClientRect().width / 1120) || 1 : 1;
        };
        const scale = stageScale();
        const onMove = (mv) => {
          card.x = Math.max(8, Math.min(880, Math.round(origX + (mv.clientX - startX) / scale)));
          card.y = Math.max(8, Math.min(height - cardEl.offsetHeight - 8, Math.round(origY + (mv.clientY - startY) / scale)));
          cardEl.style.left = card.x + "px";
          cardEl.style.top = card.y + "px";
          el.querySelectorAll("[data-link-id]").forEach((g) => {
            const l = links.find((x) => x.id === g.dataset.linkId);
            if (!l || (l.from !== cid && l.to !== cid)) return;
            const a = cards.find((c) => c.id === l.from), b = cards.find((c) => c.id === l.to);
            if (!a || !b) return;
            const x1 = a.x + 107, y1 = a.y + 52, x2 = b.x + 107, y2 = b.y + 52;
            const line = el.querySelector(`[data-line-id="${l.id}"]`), rect = g.querySelector("rect"), txt = g.querySelector("text");
            if (line) { line.setAttribute("x1", x1); line.setAttribute("y1", y1); line.setAttribute("x2", x2); line.setAttribute("y2", y2); }
            if (rect) { rect.setAttribute("x", (x1 + x2) / 2 - Number(rect.getAttribute("width")) / 2); rect.setAttribute("y", (y1 + y2) / 2 - 10); }
            if (txt) { txt.setAttribute("x", (x1 + x2) / 2); txt.setAttribute("y", (y1 + y2) / 2 + 3); }
          });
        };
        let finished = false;
        const onUp = (ev) => {
          if (finished) return;
          finished = true;
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          window.removeEventListener("pointercancel", onUp);
          if (ev && ev.type === "pointercancel") return;
          saveState(); renderAll();
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
        window.addEventListener("pointercancel", onUp);
      });
    });
  }

  // Only the selected claims travel with a draft. Their source pages stay available.
  function claimField(key, label, options, locked) {
    return `<label class="claim-field">${label}
      <select data-claim="${key}" ${locked ? "disabled" : ""}>
        <option value="">待核对</option>
        ${options.map(([v, text]) => `<option value="${v}" ${state[key] === v ? "selected" : ""}>${text}</option>`).join("")}
      </select>
    </label>`;
  }
  function bindClaims(el) {
    el.querySelectorAll("[data-claim]").forEach(input => input.addEventListener("input", () => {
      if (input.disabled) return;
      const key = input.dataset.claim;
      state[key] = input.value;
      if (key === "pressOrder" || key === "shareRight" || key === "signatory") {
        const err = key === "pressOrder" ? "sealErr1" : "sealErr2";
        state[err] = "";
        el.querySelector("#" + err).textContent = "";
      } else {
        state.timelineCrew = "";
        state.timelineErr = "";
        el.querySelector("[data-tl-error]")?.remove();
      }
      saveState();
    }));
  }

  function renderDossier(el) {
    const u = state.unlocked;
    const pwrClipped = hasKeyPwrClip();
    const readyAct1 = u.eastSynced && u.mounted12M && pwrClipped;

    el.innerHTML = `
      <div class="txt-buf">
        <div class="txt-buf-hdr">
          <span>编辑：DRAFT_1121.TXT</span>
          <span>${state.ending ? `[已结案 ${state.ending}]` : u.act2Sealed ? "[第三/四幕已开启]" : u.act1Sealed ? "[第二幕已开启]" : "[第一幕进行中]"}</span>
        </div>

        <button type="button" class="vt-btn" data-case-index>查卷 · 最近 / 收藏 / 原件</button>
        <button type="button" class="vt-btn" data-pen-notes>随手记 · 跨幕续写</button>
        ${u.act1Sealed ? '<details class="sealed-review"><summary>✓ 第一幕已封存 · 展开手记</summary>' : ""}
        <div class="txt-sec">-- 第一幕：17F 坠亡疑点 --</div>
        <div class="txt-line ${u.eastSynced ? "done" : ""}">${u.eastSynced ? "车成勋的卡在 17F 刷过。门禁表显 21:45，校准后是 21:56。谁拿着卡？" : "警方说车成勋 21:45 进了 17 楼。东翼的钟准吗？得找一笔刷卡，看看别处记的是几点。"}</div>
        ${!u.eastSynced ? sourceLinks([["js07","东翼门禁流水"],["js08","KT 话单与传真"]]) :
           !u.mounted12M ? `<div class="txt-line">总务部说两层之间再没别的地方。货梯中途停在哪儿？</div>${sourceLinks([["js02","总务部说明"],["js09","东翼剖面图"],["js10","货梯 C"]])}` :
           `<div class="txt-line ${pwrClipped ? "done" : ""}">窗台上没留下鞋印。窗外的设备当晚动过吗？</div>${sourceLinks([["js12","井道缓存"],["js_scene","现场勘验"],["js11","380V 吊篮电流"]])}`}
        <textarea class="buf-edit" id="conclusionBox" placeholder="可选：写下你对今晚 17F 坠亡的判断；留空不影响封存……" ${u.act1Sealed ? "disabled" : ""}>${esc(state.conclusionText)}</textarea>
        <div class="seal-keys">
          <label>${u.mounted12M ? "12M 碎表停摆时刻（KST）" : "纸条上表停的时刻（KST）"}<input type="text" id="seal1DeathTime" value="${esc(state.seal1DeathTime)}" placeholder="HH:MM (如 23:10)" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="next" ${u.act1Sealed ? "disabled" : ""}></label>
          <label>校准后 17F 刷卡标准时<input type="text" id="seal1SwipeTime" value="${esc(state.seal1SwipeTime)}" placeholder="HH:MM (如 23:20)" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done" ${u.act1Sealed ? "disabled" : ""}></label>
        </div>
        ${u.eastSynced ? `<div class="proof-block">
          ${claimField("pressOrder", "18F 打印任务提交与 17F 刷卡，哪件事在先？", [
            ["door108","先刷卡，相隔 1 分 48 秒"], ["print708","先提交，相隔 12 分 48 秒"],
            ["print108","先提交，相隔 1 分 48 秒"], ["door708","先刷卡，相隔 9 分 12 秒"]
          ], u.act1Sealed)}
          ${u.act1Sealed ? "" : sourceLinks([["js_note","遗书与打印队列"],["js07","门禁原表"]])}
        </div>` : ""}
        <div id="sealErr1" role="alert" style="color:#e06458; font-size:12px; line-height:1.65; margin-top:6px;">${esc(state.sealErr1)}</div>
        <div class="ascii-action" style="margin-top:6px;">
          <span>${u.act1Sealed ? "第一幕已封存；\\04_ACT2_LEDGER 已挂载。" :
            !u.eastSynced ? "先核准东翼时钟。" : !u.mounted12M ? "核对货梯记录，调出停靠处的缓存。" :
            readyAct1 ? "物证已附。核对停表、门禁和打印顺序后封存。" :
            "还缺电流原件。在 PWR_380V_RF.csv 选中能说明载重变化的行，点「摘录此采样点为物证」。划词笔记另存。"}</span>
          ${u.act1Sealed ? `<span style="color:#6be088;">[已封存]</span>` : `<button type="button" class="vt-btn warn" id="btnSeal1" ${readyAct1 ? "" : "disabled"}>[F9 封存第一幕]</button>`}
        </div>

        ${u.act1Sealed ? `
          </details>
          ${u.act2Sealed ? '<details class="sealed-review"><summary>✓ 第二幕已封存 · 展开手记</summary>' : ""}
          <div class="txt-sec" ${!u.act2Sealed ? "data-current" : ""}>-- 第二幕：7749 资金与 18F 暗股 --</div>
          <div class="txt-line ${u.act2Verified ? "done" : ""}">1985 年 11 月到 1987 年 7 月，五海的 12 亿里，多少用来买地盖楼，多少经顾问转走？</div>
          ${u.act2Verified ? "" : sourceLinks([["ledger","回到 7749 主表"]])}
          <textarea class="buf-edit" id="conclusionAct2Box" placeholder="可选：写下你对资金来源与政治庇护关系的判断；留空不影响封存……" ${u.act2Sealed ? "disabled" : ""}>${esc(state.conclusionAct2)}</textarea>
          <div class="seal-keys">
            <label>查明的资金总额（亿）<input type="text" id="seal2Amount" value="${esc(state.seal2Amount)}" placeholder="如 0.00" inputmode="decimal" autocomplete="off" ${u.act2Sealed ? "disabled" : ""}></label>
            <label>离岸持股平台<input type="text" id="seal2Platform" value="${esc(state.seal2Platform)}" placeholder="离岸公司注册名" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" ${u.act2Sealed ? "disabled" : ""}></label>
          </div>
          ${u.act2Verified ? `<div class="proof-block">
          <div>12.00 亿中，7.50 亿用于购地及施工，4.50 亿转为暗股本金。1988–1996 年累计分红 31.40 亿，另计。</div>
          <div>车成勋的 38 张存根都没署名。末页夹着 11 月 19 日的便签。</div>
          <div>“九年了，我不能再替他们烧第二回。”</div>
          ${u.act2Sealed ? "" : sourceLinks([["att07","备忘与存根"],["js_kang_log","1994 暗访手记"],["eq18f","股东签章页"]])}
          <label class="claim-field">1994 年中止侦查令的签发人
            <input data-claim="signatory" value="${esc(state.signatory)}" maxlength="18" autocomplete="off" ${u.act2Sealed ? "disabled" : ""}></label>
          ${claimField("shareRight", "股东名册给了此人什么权益？", [
            ["sign60","60%　经营签字权"], ["div25","25%　只领分红"], ["sign15","15%　经营签字权"],
            ["div15","15%　只领分红"], ["sign25","25%　经营签字权"]
          ], u.act2Sealed)}
        </div>` : ""}
        <div id="sealErr2" role="alert" style="color:#e06458; font-size:12px; line-height:1.65; margin-top:6px;">${esc(state.sealErr2)}</div>
          <div class="ascii-action" style="margin-top:6px;">
            <span>${u.act2Sealed ? "第二幕已封存；18F 触发紧急权限封锁，\\06_ACT3_GHOST 已挂载（封存第三幕后开放 \\07_ACT4_DISPATCH）。" : (u.act2Verified ? "核账结果已带入。请核实签发人与股东的关系。" : "先在主表核对全部 12 笔记录。「正常业务」也要标明，只有「不另计入」可留空。F8 核验通过后，总额和公司名会自动填入空栏。")}</span>
            ${u.act2Sealed ? `<span style="color:#6be088;">[已封存]</span>` : `<button type="button" class="vt-btn warn" id="btnSeal2" ${u.act2Verified ? "" : "disabled"}>[F10 封存第二幕]</button>`}
          </div>
        ` : ""}

        ${u.act2Sealed ? `
          </details>
          <div class="txt-sec" data-current>-- 第三幕：KEEPER_0 真身与 B2 求救 --</div>
          <div class="txt-line ${u.b2Solved ? "done" : ""}">? 02:30 封锁令真伪、KEEPER_0 真实身份、B2 脉冲坐标与本地消防旁路口令。</div>
          <textarea class="buf-edit" id="conclusionAct3Box" placeholder="可选：写下你对 KEEPER_0 身份与被困坐标的判断；留空不影响封存……" ${u.act3Sealed ? "disabled" : ""}>${esc(state.conclusionAct3)}</textarea>
          <div class="seal-keys">
            <label>寄件人本名或现名<input type="text" id="seal3Sender" value="${esc(state.seal3Sender)}" placeholder="姓名" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="next" ${u.act3Sealed ? "disabled" : ""}></label>
            <label>被困门牌<input type="text" id="seal3Door" value="${esc(state.seal3Door)}" placeholder="如 B2-XXX 或 XXX" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" enterkeyhint="done" ${u.act3Sealed ? "disabled" : ""}></label>
          </div>
          <div id="sealErr3" role="alert" style="color:#e06458; font-size:12px; line-height:1.65; margin-top:6px;">${esc(state.sealErr3)}</div>
          <div class="ascii-action" style="margin-top:6px;">
            <span>${u.act3Sealed ? "第三幕已封存；请前往 \\07_ACT4_DISPATCH\\DISPATCH_0600.tty 完成 06:00 终审。" : (u.b2Solved ? "姓名和门牌已从 B2 控制台带入。确认后封存，消防报文仍须终审签发。" : "先在 B2_RESCUE_CONSOLE.tty 核验 02:30 封锁令、确认 KEEPER_0 身份，并译出 B2 脉冲门号与 6 位离线消防旁路口令。")}</span>
            ${u.act3Sealed ? `<span style="color:#6be088;">[已封存]</span>` : `<button type="button" class="vt-btn warn" id="btnSeal3" ${u.b2Solved ? "" : "disabled"}>[F11 封存第三幕]</button>`}
          </div>
        ` : ""}

        <div class="txt-sec">-- 已摘录的原始行 (${state.clips.length}) --</div>
        ${state.clips.length === 0
          ? `<div class="txt-line" style="color:#6d8599;">(空 — 在日志或账表中选中行点摘录，或划选文章段落)</div>`
          : state.clips.map((c, i) => {
              const lockedClip = u.act1Sealed && (c.id === "pwr_4" || c.id === "pwr_5");
              return `
              <div class="buf-clip">
                <span>[${esc(c.src)}] ${esc(c.text)}</span>
                ${lockedClip ? `<span style="color:#6be088; font-size:11px; flex-shrink:0;">[已封存]</span>` : `<button type="button" class="fkey" data-del-clip="${i}">[删]</button>`}
              </div>
            `;
            }).join("")}
      </div>
    `;

    el.querySelectorAll("[data-del-clip]").forEach((b) => b.addEventListener("click", () => {
      const idx = parseInt(b.getAttribute("data-del-clip"), 10);
      const target = state.clips[idx];
      if (state.unlocked.act1Sealed && target && (target.id === "pwr_4" || target.id === "pwr_5")) {
        setStatus("该采样行已随第一幕封存，不可删除。", "err");
        return;
      }
      state.clips.splice(idx, 1);
      saveState(); renderAll();
    }));

    const showSealError = (key, msg) => {
      state[key] = msg;
      saveState();
      const node = el.querySelector("#" + key);
      if (node) node.textContent = msg;
      const targets = {
        sealErr1: ["#seal1DeathTime","#seal1SwipeTime","[data-claim=pressOrder]"],
        sealErr2: ["#seal2Amount","#seal2Platform","[data-claim=signatory]","[data-claim=shareRight]"],
        sealErr3: ["#seal3Sender","#seal3Door"]
      };
      const fields = targets[key].map(selector => el.querySelector(selector)).filter(Boolean);
      const missing = fields.find(input => !input.value.trim());
      const valid = {...validSealFields(state), pressOrder: pressOk(state),
        signatory: state.signatory.replace(/\s/g, "") === REVIEW_KEYS.signatory,
        shareRight: state.shareRight === REVIEW_KEYS.shareRight};
      focusCorrection(missing || fields.find(field => !valid[field.id || field.dataset.claim]));
      tone("err"); setStatus("封存未执行，请查看当前手记内的核对提示。", "err");
    };
    for (const [id, key, error] of [
      ["conclusionBox", "conclusionText", "sealErr1"],
      ["conclusionAct2Box", "conclusionAct2", "sealErr2"],
      ["conclusionAct3Box", "conclusionAct3", "sealErr3"]
    ]) {
      const field = el.querySelector("#" + id);
      if (field) bindNote(field, state[key], NOTE_LIMITS.chapter, value => {
        state[key] = value;
        state[error] = "";
        el.querySelector("#" + error).textContent = "";
      });
    }
    const bindSealInput = (id, key, btnId, readyFn, errKey) => {
      const inp = el.querySelector("#" + id);
      if (!inp) return;
      // Let the first keystroke replace a carried value. A second click still places the caret.
      if (inp.value && id !== "seal1DeathTime") {
        inp.addEventListener("focus", () => inp.select(), { once: true });
      }
      inp.addEventListener("input", () => {
        state[key] = inp.value.slice(0, 64);
        state[errKey] = "";
        const err = el.querySelector("#" + errKey);
        if (err) err.textContent = "";
        const btn = el.querySelector("#" + btnId);
        if (btn) btn.disabled = !readyFn();
        saveState();
      });
    };
    bindClaims(el);
    bindSealInput("seal1DeathTime", "seal1DeathTime", "btnSeal1", () => readyAct1, "sealErr1");
    bindSealInput("seal1SwipeTime", "seal1SwipeTime", "btnSeal1", () => readyAct1, "sealErr1");
    bindSealInput("seal2Amount", "seal2Amount", "btnSeal2", () => !!u.act2Verified, "sealErr2");
    bindSealInput("seal2Platform", "seal2Platform", "btnSeal2", () => !!u.act2Verified, "sealErr2");
    bindSealInput("seal3Sender", "seal3Sender", "btnSeal3", () => !!u.b2Solved, "sealErr3");
    bindSealInput("seal3Door", "seal3Door", "btnSeal3", () => !!u.b2Solved, "sealErr3");

    const s1 = el.querySelector("#btnSeal1");
    if (s1 && !u.act1Sealed) {
      s1.addEventListener("click", () => {
        if (!hasAct1SealKeys(state)) {
          showSealError("sealErr1", "封存未执行：两项时刻尚未同时核准。请复核 12M 碎表停摆记录与校准后的 17F 门禁流水；可输入 HH:MM 或 HHMM。"); return;
        }
        if (!pressOk(state)) {
          showSealError("sealErr1", "退稿　打印机跟哪一台钟走？把提交与开门对到同一时基，保留秒数。"); return;
        }
        state.sealErr1 = "";
        state.unlocked.act1Sealed = true;
        state.paneA = "ledger"; state.paneB = "att02"; state.splitOpen = true;
        state.seen.ledger = state.seen.att02 = true;
        rememberDocument("att02"); rememberDocument("ledger");
        tone("stamp"); saveState(); renderAll();
        playCutscene("act1_seal");
        setStatus("第一幕已封存；已挂载 \\04_ACT2_LEDGER（12M 保证金残页与 7749 主表）。", "ok");
      });
    }

    const s2 = el.querySelector("#btnSeal2");
    if (s2 && !u.act2Sealed) {
      s2.addEventListener("click", () => {
        if (!hasAct2SealKeys(state)) {
          showSealError("sealErr2", "未能封存。请对照 7749 主表已查明的总额和 18F 股东名册上的离岸公司名称。"); return;
        }
        if (!interestOk(state)) {
          showSealError("sealErr2", "退稿　总额不能证明谁从压案中获益。把中止令签发人与名册逐名比对，留意分红和签字权的区别。"); return;
        }
        state.sealErr2 = "";
        state.unlocked.act2Sealed = true;
        state.paneA = "g01"; state.paneB = "g02"; state.splitOpen = true;
        state.seen.g01 = true; state.seen.g02 = true;
        rememberDocument("g02"); rememberDocument("g01");
        document.body.classList.add("jitter");
        setTimeout(() => document.body.classList.remove("jitter"), 240);
        tone("err"); saveState(); renderAll();
        document.getElementById("hijackModal").classList.add("open");
        noteOverlayOpen("hijackModal");
        playRealSfx("hijack");
        setStatus("警告：18F 独立终端发出 02:30:00 权限封锁广播！已挂载 \\06_ACT3_GHOST。", "err");
      });
    }

    const s3 = el.querySelector("#btnSeal3");
    if (s3 && !u.act3Sealed) {
      s3.addEventListener("click", () => {
        if (!hasAct3SealKeys(state)) {
          showSealError("sealErr3", "封存未执行：寄件人与被困门牌尚未同时核准。请复核更名抄件、蓝复写底联与脉冲第二组；门牌可写完整楼层门号或三位数字。"); return;
        }
        state.sealErr3 = "";
        state.unlocked.act3Sealed = true;
        state.paneA = "dispatch"; state.seen.dispatch = true;
        tone("stamp"); saveState(); renderAll();
        setStatus("第三幕已封存；已切入 \\07_ACT4_DISPATCH\\DISPATCH_0600.tty。", "ok");
      });
    }
  }

  function expandSearchTerms(raw) {
    const up = normWide(raw);
    if (state.strictMode) return [up];
    const terms = new Set([up]);
    if (up.length >= 2) {
      P2_CONCEPT_SYNONYMS.forEach((grp) => {
        if (grp.some((w) => { const u = normWide(w); return up.includes(u) || u.includes(up); })) {
          grp.forEach((w) => terms.add(normWide(w)));
        }
      });
    }
    return [...terms];
  }

  function runFind(q) {
    const raw = normWide(q).trim();
    if (!raw) return;
    const lowRaw = raw.toLowerCase();
    if (["bobby", "作者", "制作人", "维护日志"].includes(lowRaw) && !state.maintFound) {
      state.maintFound = true;
      saveState();
      setStatus("命中 1 份 JISE-NET 终端维护日志（管理员：Bobby）。", "ok");
    }
    const terms = expandSearchTerms(raw);
    if (!state.strictMode && terms.length > 1) { state.usedAssistInRun = true; saveState(); }
    const matchAny = (txt) => {
      const u = normWide(txt);
      return terms.some((t) => u.includes(t));
    };
    const avail = getAvailableIds();
    const hits = [];
    let maintPushed = false;
    if (avail.has("maint_log") && (["bobby", "作者", "制作人", "维护日志"].includes(lowRaw) || matchAny(STATIC_DOCS.maint_log.title + " " + STATIC_DOCS.maint_log.body.join(" ")))) {
      hits.push({ id: "maint_log", path: getPath("maint_log"), snippet: "JISE-NET 终端维护日志（管理员：Bobby）· 隐藏交互与旧档索引" });
      maintPushed = true;
    }

    Object.entries(STATIC_DOCS).forEach(([id, d]) => {
      if (!avail.has(id) || (id === "maint_log" && maintPushed)) return;
      const plain = (d.title + " " + documentParagraphs(d).join(" ")).replace(/<[^>]+>/g, "");
      if (matchAny(archiveLabel(id) + " " + id + " " + d.path + " " + plain)) hits.push({ id, path: d.path, snippet: plain.slice(0, 96) + "…" });
    });
    if (avail.has("js07") && matchAny(JSON.stringify(ACCESS_ROWS) + " 东翼门禁流水 慢表 时差 校准 21:45")) hits.push({ id: "js07", path: getPath("js07"), snippet: "命中东翼门禁流水记录。" });
    if (avail.has("js10") && matchAny(JSON.stringify(ELEV_ROWS) + " 货梯 PLC 20.50 维保卡" + (state.unlocked.mounted12M ? " 12M" : ""))) hits.push({ id: "js10", path: getPath("js10"), snippet: "命中货梯 C 控制器日志。" });
    if (avail.has("js11") && matchAny(JSON.stringify(PWR_ROWS) + " 380V 吊篮 擦窗 副控箱 电流 窗台")) hits.push({ id: "js11", path: getPath("js11"), snippet: "命中 380V 吊篮电流记录。" });
    if (avail.has("js12") && matchAny("12M 井道缓存 碎表 21:42:00 ARC-12M-DIV 拖曳血痕")) hits.push({ id: "js12", path: getPath("js12"), snippet: "命中 12M 井道缓存与 21:42 碎表记录。" });
    if (avail.has("cctv17") && matchAny(JSON.stringify(CCTV_FRAMES) + " 17F 监控 吊篮 窗台")) hits.push({ id: "cctv17", path: getPath("cctv17"), snippet: "命中 17F 东侧外景 CCTV 抽帧（人影与吊篮）。" });
    if (avail.has("js09") && matchAny(JSON.stringify(BP_LAYERS) + " 剖面图 夹层 设备井 12M 13F")) hits.push({ id: "js09", path: getPath("js09"), snippet: "命中东翼建筑剖面与楼层净高注记。" });
    const ledgerSearchText = LEDGER_ROWS.map((r) => `${r.id} ${r.dt} ${r.amt.toFixed(2)} ${r.ref} ${r.desc} ${r.via}`).join(" ") + " 7749 12亿 疏浚 保函 信用证 顾问";
    if (avail.has("ledger") && matchAny(ledgerSearchText)) hits.push({ id: "ledger", path: getPath("ledger"), snippet: "命中 7749 资金主表（12 条摘要）。" });
    if (avail.has("g06") && matchAny("B2 冷库 脉冲 摩斯 短接 测试回路 02:50 -11")) hits.push({ id: "g06", path: getPath("g06"), snippet: "命中 B2 传真测试回路周期脉冲记录。" });
    if (CLIPPING_PROFILES.some((c) => matchAny(c.name + " " + c.meta + " " + c.text)) || matchAny("OH-019 文成哲 釜山住院 1994.06.14 1994.06.16 采购外勤 灯塔之下")) hits.push({ id: "cast", path: getPath("cast"), snippet: "命中 1994 东海旧案序章与关联人名卡。" });

    state.findQuery = raw; state.findHits = hits; state.paneA = "find";
    mobilePaneTab = "a";
    const dp = document.getElementById("dirPane");
    if (dp && dp.classList.contains("open")) {
      dp.classList.remove("open");
      if (typeof noteOverlayClose === "function") noteOverlayClose("dirPane");
    }
    const fi = document.getElementById("findInput");
    if (fi && document.activeElement === fi) fi.blur();
    tone("click"); renderAll();
    setStatus(`grep "${raw}": ${hits.length} 条命中` + (terms.length > 1 ? `（已扩展同义概念）` : ""));
  }

  function renderFind(el) {
    const hits = state.findHits || [];
    el.innerHTML = `
      <div class="vt-screen">
        <div class="vt-banner">
          <span>检索："${esc(state.findQuery)}"</span>
          <span>共 ${hits.length} 条命中</span>
        </div>
        ${hits.length === 0
          ? `<p>已挂载卷宗中未找到 “${esc(state.findQuery)}”。</p>`
          : hits.map((h) => `
              <div class="ascii-row" style="white-space:normal; padding:7px 6px;" data-go="${h.id}">
                <div style="color:#6be088;">${esc(archiveLabel(h.id))} · ${esc(h.path)}</div>
                <div style="color:#9ab0c2; font-size:12px;">${esc(h.snippet)}</div>
              </div>
            `).join("")}
      </div>
    `;
    el.querySelectorAll("[data-go]").forEach((d) => d.addEventListener("click", () => openDoc(d.getAttribute("data-go"))));
  }
