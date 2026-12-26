"use strict";

  // Only the whole ledger is checked against the solution. Never identify
  // a mismatched row, even when all twelve entries have been marked.
  function ledgerFeedback(total) {
    if (!Object.keys(state.ledgerTags).length) {
      return "ERR · 尚未核平。点「对照」，按凭证号查港务回函和水单。";
    }
    if (Math.abs(total - 12) >= 0.001) {
      return "ERR · 合计与 12 亿不符。在「对照」查跨期进出和并账。";
    }
    return "ERR · 合计相符，分类未核平。复查实际收款方和公对公凭证。";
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
      return `<span>
            建楼:<strong style="color:#84d6f5;">${sumBuild.toFixed(2)}亿</strong> ｜
            庇护/暗股:<strong style="color:#f0a875;">${sumBribe.toFixed(2)}亿</strong> ｜
            穿透合计:<strong style="color:${Math.abs(sumTotal - 12) < 0.001 ? "#6be088" : "#e2b04a"};">${sumTotal.toFixed(2)}亿</strong> ｜
            剔除合法:<strong>${cntLegit}笔</strong>
          </span>`;
    }
    const tagLabel = (t) => (t === "BUILD" ? "[建楼]" : t === "BRIBE" ? "[庇护]" : t === "LEGIT" ? "[剔除]" : "[ -- ]");

    el.innerHTML = `
      <div class="vt-screen ledger-screen">
        <div class="vt-banner">
          <span>总账：7749_8587.csv（12 笔<span class="ledger-help"> · 按时间排序</span>）</span>
          <span class="${verified ? "" : "ledger-help"}">${verified ? "核验已锁定：7.50 + 4.50 = 12.00亿" : "只读勾稽核对中"}</span>
        </div>
        ${verified ? `<section class="terminal-slip" role="status">
          <strong>18F 暗股卷解封　／　来电分机已被查到</strong>
          <div>车成勋的调账备忘夹着 38 张汇款存根。每月十五日，龙山。汇款人一栏全空着。</div>
          <div>1988　“那年女儿刚出生，我不敢丢饭碗。”<br>1997　“九年了，我不能再替他们烧第二回。”</div>
          ${sourceLinks([["att07","备忘与存根"],["eq18f","股东签章页"],["alert18f","端口告警"],["dossier","对照手记"]])}
        </section>` : ""}
        <div class="vt-cmdbar ledger-totals">${totals()}</div>
        <div style="font-size:12px;margin:6px 0;color:#b8c8d4">点「对照」查凭证。无需计入的行可留空。<span class="ledger-help">选行后按 1–4，按 4 记作已核空项。↑ ↓ 换行。</span></div>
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
            <button type="button" class="vt-btn" data-set-tag="BUILD" ${verified ? "disabled" : ""}>1 建楼</button>
            <button type="button" class="vt-btn amb" data-set-tag="BRIBE" ${verified ? "disabled" : ""}>2 庇护/暗股</button>
            <button type="button" class="vt-btn" data-set-tag="LEGIT" ${verified ? "disabled" : ""}>3 剔除合法</button>
            <button type="button" class="vt-btn" data-set-tag="" ${verified ? "disabled" : ""}>4 置空</button>
          </div>
          <div class="ledger-nav">
            <button type="button" class="vt-btn" data-step="-1">上笔</button>
            <button type="button" class="vt-btn" data-step="1">下笔</button>
            <button type="button" class="vt-btn" data-compare-toggle aria-expanded="false">对照</button>
            <button type="button" class="vt-btn" data-role="clip-ledger">摘录</button>
            <button type="button" class="vt-btn ok" data-role="verify-ledger" ${verified ? "disabled" : ""}>${verified ? "已核平" : "F8 核验"}</button>
          </div>
          <div class="compare-tray" hidden>
            ${LEDGER_ATTACHMENTS.map(({id}) => `<button type="button" class="vt-btn" aria-pressed="${state.splitOpen && state[opposite] === id}" data-cmp-att="${id}">⇄ ${esc(ledgerAttachmentLabel(id))}</button>`).join("")}
          </div>
        </div>
      </div>
    `;
    const tray = el.querySelector(".compare-tray");
    const actions = el.querySelector(".ledger-actions");
    const toggle = el.querySelector("[data-compare-toggle]");
    const setTray = open => {
      tray.hidden = !open;
      if (open) {
        const room = actions.getBoundingClientRect().top - el.getBoundingClientRect().top - 6;
        tray.style.setProperty("--compare-room", Math.max(56, room) + "px");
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
        const label = state.ledgerOmitted.includes(item.id) ? "[已核空]" : tagLabel(tag);
        const mark = row.querySelector(".row-mark");
        if (mark.textContent !== label) mark.textContent = label;
      });
      el.querySelector(".ledger-totals").innerHTML = totals();
      el.querySelector(".ledger-active").textContent = `${selected.id}　${selected.via} · ${selected.amt.toFixed(2)} 亿　${rows[state.ledgerSelIdx].querySelector(".row-mark").textContent}`;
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
        const top = el.getBoundingClientRect().top + 8;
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
      tone("click");
      state[opposite] = aid; state.seen[aid] = true; state.splitOpen = true;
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
          setStatus("12.00 亿资金穿透核平（7.50 亿建楼 / 4.50 亿庇护暗股）；已解封 \\05_18F_SHADOW 目录。", "ok");
        } else {
          state.ledgerErr = ledgerFeedback(sums().sumTotal);
          tone("err"); syncLedger();
          setStatus("账目未核平，已保留所选行和全部标记。", "err");
        }
      });
    }
  }
