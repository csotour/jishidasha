"use strict";

  const LEDGER_RULE = "与这 12 亿无关、有单独付款凭证的正当交易，标「正常业务」。已计入另一笔、只改了账、另一期的钱或只见催款，选「不另计入」，也可留空。";
  const LEDGER_TERMS_BUTTON = '<button type="button" class="vt-btn" data-ledger-terms aria-haspopup="dialog" aria-controls="ledgerTermsModal" title="翻看记者手记里的查账用语">查词</button>';

  // Only the whole ledger is checked against the solution. Never identify
  // a mismatched row, even when all twelve entries have been marked.
  function ledgerFeedback(total) {
    if (!Object.keys(state.ledgerTags).length) {
      return "ERR · 还没找到这 12 亿的去向。点「对照」，按凭证号查港务局回函和水单。";
    }
    if (Math.abs(total - 12) >= 0.001) {
      return "ERR · 合计与 12 亿不符。点「对照」查付款日期，看看有没有漏算或重复算的钱。";
    }
    const mismatches = LEDGER_ROWS.filter(r => (state.ledgerTags[r.id] || "NONE") !== r.truth);
    const excluded = tag => tag === "LEGIT" || tag === "NONE";
    if (!state.strictMode && mismatches.length && mismatches.every(r =>
      excluded(r.truth) && excluded(state.ledgerTags[r.id] || "NONE"))) {
      return "ERR · 建楼和庇护已对上。另有付款凭证的正当交易选「正常业务」。并账、核销、跨期或只见催款选「不另计入」。";
    }
    return "ERR · 合计相符，分类还没对上。再查钱最后到了谁手里，凭证能不能证明这笔交易。";
  }

  function renderLedger(el) {
    const verified = state.unlocked.act2Verified;
    const onRight = el.id === "paneBBody";
    const opposite = onRight ? "paneA" : "paneB";

    function sums() {
      let sumBuild = 0, sumBribe = 0, cntLegit = 0;
      LEDGER_ROWS.forEach((r) => {
        const t = state.ledgerTags[r.id];
        if (t === "BUILD") sumBuild += r.amt;
        else if (t === "BRIBE") sumBribe += r.amt;
        else if (t === "LEGIT") cntLegit += 1;
      });
      return {sumBuild, sumBribe, sumTotal: sumBuild + sumBribe, cntLegit};
    }
    function totals() {
      const {sumBuild, sumBribe, sumTotal, cntLegit} = sums();
      return `<span>建楼资金 <strong style="color:#84d6f5;">${sumBuild.toFixed(2)}亿</strong></span>
          <span>庇护资金 <strong style="color:#f0a875;">${sumBribe.toFixed(2)}亿</strong></span>
          <span>两项合计 <strong style="color:${Math.abs(sumTotal - 12) < 0.001 ? "#6be088" : "#e2b04a"};">${sumTotal.toFixed(2)}亿</strong></span>
          <span>正常业务 <strong>${cntLegit}笔</strong></span>`;
    }
    const tagLabel = (t) => (t === "BUILD" ? "[建楼]" : t === "BRIBE" ? "[庇护]" : t === "LEGIT" ? "[正常]" : "[ -- ]");

    el.innerHTML = `
      <div class="vt-screen ledger-screen">
        <div class="vt-banner ledger-scope">
          <strong>五海的 12 亿去了哪里？</strong>
          <span>1985.11 — 1987.07</span>
        </div>
        ${verified ? `<section class="terminal-slip" role="status">
          <strong>18F 暗股卷解封　／　来电分机已被查到</strong>
          <div>车成勋的调账备忘夹着 38 张汇款存根。每月十五日，龙山。汇款人一栏全空着。</div>
          <div>1988　“那年女儿刚出生，我不敢丢饭碗。”<br>1997　“九年了，我不能再替他们烧第二回。”</div>
          ${sourceLinks([["att07","备忘与存根"],["eq18f","股东签章页"],["alert18f","端口告警"],["dossier","对照手记"]])}
        </section>` : `<div class="ledger-note">车成勋手书　“每月十五那几张存根，别跟公司的账装在一起。”</div>`}
        <div class="vt-cmdbar ledger-totals">${totals()}</div>
        ${verified ? '<div class="ledger-guide">主表的 12 条记录已核对，标记已锁定。</div>' :
          `<div class="ledger-guide">点「对照」查钱最后到了谁手里。${LEDGER_RULE}<span class="ledger-help"> ↑ ↓ 换行，按 1–4 标记。</span></div>`}
        <div class="ascii-head ledger-heading"><span>日期 / 金额</span><span>往来单位 / 摘要</span><span>标记 / 凭证</span></div>
        ${LEDGER_ROWS.map((r, i) => `<div class="ascii-row ledger-row" data-lidx="${i}">
          <span>${esc(r.dt)}<strong>${r.amt.toFixed(2)} 亿</strong></span>
          <span>${esc(r.via)}<small>${esc(r.desc)}</small></span>
          <span><span class="row-mark"></span><small>${esc(r.ref)} · <span class="row-code">${esc(r.id)}</span></small></span>
        </div>`).join("")}
        <div class="ascii-action ledger-actions">
          <div class="ledger-feedback" role="alert" hidden></div>
          <div class="ledger-active" aria-live="polite"></div>
          <div class="compare-tip">${LEDGER_ATTACHMENTS.length} 份附件 · 上下滚动查看</div>
          <div class="ledger-tags">
            <button type="button" class="vt-btn" data-set-tag="BUILD" ${verified ? "disabled" : ""}><span>1</span> 建楼资金</button>
            <button type="button" class="vt-btn amb" data-set-tag="BRIBE" ${verified ? "disabled" : ""}><span>2</span> 庇护资金</button>
            <button type="button" class="vt-btn" data-set-tag="LEGIT" title="有真实业务，且有单独付款的凭证" ${verified ? "disabled" : ""}><span>3</span> 正常业务</button>
            <button type="button" class="vt-btn" data-set-tag="" title="已计入另一笔、只改了账、另一期的钱或只见催款" ${verified ? "disabled" : ""}><span>4</span> 不另计入</button>
          </div>
          <div class="ledger-nav">
            <button type="button" class="vt-btn" data-step="-1">上笔</button>
            <button type="button" class="vt-btn" data-step="1">下笔</button>
            <button type="button" class="vt-btn" data-compare-toggle aria-expanded="false">对照</button>
            ${LEDGER_TERMS_BUTTON}
            <button type="button" class="vt-btn" data-role="clip-ledger">摘录</button>
            <button type="button" class="vt-btn ok" data-role="verify-ledger" ${verified ? "disabled" : ""}>${verified ? "已核对" : "<span>F8 </span>核验"}</button>
          </div>
          <div class="compare-tray" hidden>
            ${LEDGER_ATTACHMENT_GROUPS.map(group => `<section class="compare-group" data-ledger-group="${esc(group.label)}">
              <div class="compare-group-title">${esc(group.label)}</div>
              <div class="compare-group-items">${group.ids.map(id => `<button type="button" class="vt-btn" aria-pressed="${state.splitOpen && state[opposite] === id}" data-cmp-att="${id}">⇄ ${esc(ledgerAttachmentLabel(id))}</button>`).join("")}</div>
            </section>`).join("")}
          </div>
        </div>
      </div>
    `;
    const tray = el.querySelector(".compare-tray");
    const actions = el.querySelector(".ledger-actions");
    const toggle = el.querySelector("[data-compare-toggle]");
    let inlineScroll = null;
    const setTray = open => {
      if (open === !tray.hidden) return;
      const height = actions.offsetHeight;
      const top = el.scrollTop;
      tray.hidden = !open;
      if (open && getComputedStyle(tray).position === "static") {
        // On short screens the toolbar scrolls with the table. Open the list
        // inside the pane and keep its close button reachable.
        inlineScroll = top;
        const nav = actions.querySelector(".ledger-nav");
        tray.style.setProperty("--compare-room", Math.max(56, el.clientHeight - nav.offsetHeight - 18) + "px");
        el.scrollTop += nav.getBoundingClientRect().top - el.getBoundingClientRect().top - 4;
      } else if (open) {
        // Preserve scroll extent at the last row while the tray replaces the feedback.
        const gap = parseFloat(getComputedStyle(actions).marginTop);
        actions.style.marginTop = (gap + Math.max(0, height - actions.offsetHeight)) + "px";
        el.scrollTop = top;
        const room = actions.getBoundingClientRect().top - el.getBoundingClientRect().top - 6;
        tray.style.setProperty("--compare-room", Math.max(56, room) + "px");
      } else {
        actions.style.removeProperty("margin-top");
        tray.style.removeProperty("--compare-room");
        if (inlineScroll !== null) el.scrollTop = inlineScroll;
        inlineScroll = null;
      }
      toggle.setAttribute("aria-expanded", String(open));
      toggle.textContent = open ? "收起" : "对照";
    };
    toggle.addEventListener("click", () => setTray(tray.hidden));
    actions.addEventListener("keydown", e => {
      if (e.key === "Escape" && !tray.hidden) { setTray(false); toggle.focus(); e.stopPropagation(); }
    });
    const rows = el.querySelectorAll("[data-lidx]");
    function updateLedger(reveal = false) {
      const selected = LEDGER_ROWS[state.ledgerSelIdx];
      rows.forEach((row, i) => {
        const item = LEDGER_ROWS[i], tag = state.ledgerTags[item.id];
        row.classList.toggle("sel", item === selected);
        row.classList.toggle("tag-build", tag === "BUILD");
        row.classList.toggle("tag-bribe", tag === "BRIBE");
        row.classList.toggle("tag-legit", tag === "LEGIT");
        const label = state.ledgerOmitted.includes(item.id) ? "[不另计]" : tagLabel(tag);
        const mark = row.querySelector(".row-mark");
        if (mark.textContent !== label) mark.textContent = label;
      });
      el.querySelector(".ledger-totals").innerHTML = totals();
      el.querySelector(".ledger-active").innerHTML = `${esc(selected.id)}　<span class="ledger-active-via">${esc(selected.via)} · </span>${selected.amt.toFixed(2)} 亿　${esc(rows[state.ledgerSelIdx].querySelector(".row-mark").textContent)}`;
      el.querySelectorAll("[data-step]").forEach(b => b.disabled = !LEDGER_ROWS[state.ledgerSelIdx + Number(b.dataset.step)]);
      el.querySelectorAll("[data-set-tag]").forEach(b => {
        const on = b.dataset.setTag ? b.dataset.setTag === state.ledgerTags[selected.id] : state.ledgerOmitted.includes(selected.id);
        b.setAttribute("aria-pressed", String(on));
      });
      const feedback = el.querySelector(".ledger-feedback");
      feedback.hidden = !state.ledgerErr;
      feedback.textContent = state.ledgerErr;
      if (reveal && el.clientHeight) {
        const box = rows[state.ledgerSelIdx].getBoundingClientRect();
        const top = el.querySelector(".ledger-scope").getBoundingClientRect().bottom + 4;
        const bottom = actions.getBoundingClientRect().top - 8;
        if (box.bottom > bottom) el.scrollTop += box.bottom - bottom;
        else if (box.top < top) el.scrollTop -= top - box.top;
      }
    }
    el.updateLedger = updateLedger;
    function syncLedger() {
      for (const pane of deskPanes) {
        if (pane.dataset.currentDoc === "ledger") pane.updateLedger?.(pane === el);
      }
      saveState();
    }
    function selectRow(index) {
      if (!LEDGER_ROWS[index]) return;
      tone("click"); setTray(false);
      state.ledgerSelIdx = index;
      state.ledgerErr = "";
      syncLedger();
    }
    updateLedger();
    el.querySelectorAll("[data-step]").forEach(b => b.addEventListener("click", () => selectRow(state.ledgerSelIdx + Number(b.dataset.step))));
    rows.forEach(row => row.addEventListener("click", () => selectRow(Number(row.dataset.lidx))));
    el.querySelectorAll("[data-set-tag]").forEach(btn => btn.addEventListener("click", () => {
      if (verified) return;
      tone("click"); setTray(false);
      const val = btn.dataset.setTag, sel = LEDGER_ROWS[state.ledgerSelIdx];
      state.ledgerOmitted = state.ledgerOmitted.filter(id => id !== sel.id);
      if (!val) { delete state.ledgerTags[sel.id]; state.ledgerOmitted.push(sel.id); }
      else state.ledgerTags[sel.id] = val;
      state.ledgerErr = ""; syncLedger();
    }));
    el.querySelector('[data-role="clip-ledger"]').addEventListener("click", () => {
      const sel = LEDGER_ROWS[state.ledgerSelIdx];
      addClip(`led_${sel.id}`, "LEDGER_7749.csv", `${sel.id} | ${sel.dt} | ${sel.amt.toFixed(2)}亿 | ${sel.ref} | ${sel.desc} (${sel.via})`);
    });
    el.querySelectorAll("[data-cmp-att]").forEach((btn) => btn.addEventListener("click", () => {
      const aid = btn.getAttribute("data-cmp-att");
      tone("click"); setTray(false);
      state[opposite] = aid; state.seen[aid] = true; rememberDocument(aid); state.splitOpen = true;
      const narrow = window.matchMedia("(max-width: 960px)").matches;
      mobilePaneTab = narrow && !onRight ? "b" : "a";
      saveState(); renderAll();
      const label = ledgerAttachmentLabel(aid);
      setStatus(narrow
        ? `已打开${label}，点「${onRight ? "对照" : "主栏"}」切回账本。`
        : `已在${onRight ? "左" : "右"}栏打开${label}，可继续逐笔标记。`, "ok");
    }));
    const vbtn = el.querySelector('[data-role="verify-ledger"]');
    if (vbtn && !verified) {
      vbtn.addEventListener("click", () => {
        const wasFirst = !state.ledgerAttempted;
        state.ledgerAttempted = true;
        const exact = ledgerBalanced(state);
        setTray(false);
        if (exact) {
          if (wasFirst) { state.ledgerFirstTry = true; recordPart2Note("ledger_first"); }
          state.unlocked.act2Verified = true; state.ledgerErr = "";
          carryLedger(state);
          document.body.classList.add("jitter");
          setTimeout(() => document.body.classList.remove("jitter"), 240);
          tone("ok"); saveState(); renderAll();
          el.scrollTop = 0;
          setStatus("已查清 12 亿去向。18F 暗股卷已解封，回 F5 手记核实谁从中获益。", "ok");
        } else {
          state.ledgerErr = ledgerFeedback(sums().sumTotal);
          tone("err"); syncLedger();
          setStatus("账目还没对上，已保留所选行和全部标记。", "err");
        }
      });
    }
  }
