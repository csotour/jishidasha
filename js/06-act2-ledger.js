"use strict";

  /* ACT 2 RENDERER — conflict-anchor diagnostics (points to earliest conflicting row & source doc, never reveals correct tag or X/12 score) */
  function getLedgerConflictHint() {
    const unfilled = LEDGER_ROWS.filter((r) => !state.ledgerTags[r.id]).length;
    const suffix = unfilled > 0 ? `（另有 ${unfilled} 笔尚未定性）` : "";
    for (const r of LEDGER_ROWS) {
      const tag = state.ledgerTags[r.id] || "NONE";
      if (tag === r.truth) continue;
      let msg = "";
      if (tag === "NONE") {
        if (r.truth === "BUILD") {
          msg = `${r.dt}（${r.amt.toFixed(2)} 亿）：尚未标记去向。请对照 att02 土建总包付款与 att05 过桥户底档，确认资金最终是否用于济世大厦主体建设。`;
        } else if (r.truth === "BRIBE") {
          msg = `${r.dt}（${r.amt.toFixed(2)} 亿）：尚未标记去向。请对照 att05 顾问所工商底档与 att04 跨期对账摘要，确认收款方是否具备实际工程业务。`;
        } else {
          msg = `${r.dt}（${r.amt.toFixed(2)} 亿）：尚未定性。请对照港务局回函（att01）与公开招投标/报关底档（att03），核实该笔是否有真实公对公业务支撑。`;
        }
      } else if (r.truth === "NONE" && r.id === "L-04") {
        msg = `${r.dt}（凭证 ${r.ref}）：被单独计入了出账，但请对照 att02 的并账增项说明，核实该机电井变更款是否已在主体工程款中扣抵。`;
      } else if (r.truth === "NONE" && (r.id === "L-10" || r.id === "L-11")) {
        msg = `${r.dt}（凭证 ${r.ref}）：被计入了 1985–1987 原始 12 亿出账，但请回查 att07（车成勋调账备忘与 1994 夹页），核实该笔属于零余额呆账核销还是 1994 年后期续约汇款。`;
      } else if (r.truth === "NONE" && r.id === "L-12") {
        msg = `${r.dt}（凭证 ${r.ref}）：被计入了 1985–1987 原始 12 亿出账，但请回查 att08（1997.11.18 催缴电传），核实该笔属于 1997 年追加保证金催缴而非早期本金出账。`;
      } else if (r.truth === "LEGIT") {
        msg = `${r.dt}（凭证 ${r.ref}）：被标为黑账，但请对照港务局回函（att01）与公开招投标/报关底档（att03），核实该笔是否有真实公对公业务支撑。`;
      } else if (r.truth === "BUILD" && tag === "LEGIT") {
        msg = `${r.dt}（${r.via}）：被标为剔除项，但港务局回函（att01）中并无该过桥户的公开业务记录，请对照 att02 / att05 核实其真实去向。`;
      } else if (r.truth === "BRIBE" && tag === "LEGIT") {
        msg = `${r.dt}（${r.via}）：被标为剔除项，但 att03 招投标与报关底档中查无此笔，请对照 att05 顾问所工商底档核实其业务实质。`;
      } else if (r.truth === "BUILD" && tag === "BRIBE") {
        msg = `${r.dt}（${r.via}）：对照 att02 与 att05，该过桥户收款后短期内转付大韩东海土建，请复核它属于工程建设还是政法分红。`;
      } else {
        msg = `${r.dt}（${r.via}）：对照 att05 工商底档与 att04 跨期对账摘要，该收款方并无土建施工记录，请复核它是否属于建楼款。`;
      }
      return "ERR: " + msg + suffix;
    }
    return "ERR: 账目合计与分类仍有出入，请核对建楼与庇护两项金额是否分别等于 7.50 亿与 4.50 亿。" + suffix;
  }

  function renderLedger(el) {
    const verified = state.unlocked.act2Verified;
    const idx = state.ledgerSelIdx;
    const sel = LEDGER_ROWS[idx] || LEDGER_ROWS[0];

    let sumBuild = 0, sumBribe = 0, cntLegit = 0;
    LEDGER_ROWS.forEach((r) => {
      const t = state.ledgerTags[r.id];
      if (t === "BUILD") sumBuild += r.amt;
      else if (t === "BRIBE") sumBribe += r.amt;
      else if (t === "LEGIT") cntLegit += 1;
    });
    const sumTotal = sumBuild + sumBribe;
    const tagLabel = (t) => (t === "BUILD" ? "[建楼]" : t === "BRIBE" ? "[庇护]" : t === "LEGIT" ? "[剔除]" : "[ -- ]");

    el.innerHTML = `
      <div class="vt-screen">
        <div class="vt-banner">
          <span>总账：7749_8587.csv（12 笔 · 按时间排序）</span>
          <span>${verified ? "核验已锁定：7.50 + 4.50 = 12.00亿" : "只读勾稽核对中"}</span>
        </div>
        <div class="vt-cmdbar">
          <span>
            建楼:<strong style="color:#84d6f5;">${sumBuild.toFixed(2)}亿</strong> ｜
            庇护/暗股:<strong style="color:#f0a875;">${sumBribe.toFixed(2)}亿</strong> ｜
            穿透合计:<strong style="color:${Math.abs(sumTotal - 12) < 0.001 ? "#6be088" : "#e2b04a"};">${sumTotal.toFixed(2)}亿</strong> ｜
            剔除合法:<strong>${cntLegit}笔</strong>
          </span>
          <button type="button" class="vt-btn ok" data-role="verify-ledger" ${verified ? "disabled" : ""}>${verified ? "已穿透解封 18F" : "[F8 核验穿透]"}</button>
        </div>
        ${!verified ? `
        <div style="display:flex; flex-wrap:wrap; gap:5px; align-items:center; margin-bottom:8px; font-size:11.5px; color:#b8c8d4;">
          <span>一键比对出处：</span>
          ${[["att01","港务局回函"],["att02","土建结算"],["att03","招投标底档"],["att05","壳公司底档"]].map(([aid, lbl]) => `<button type="button" class="vt-btn ${state.splitOpen && state.paneB === aid ? "on" : ""}" data-cmp-att="${aid}">⇄ ${aid} ${lbl}</button>`).join("")}
        </div>` : ""}
        ${state.ledgerErr ? `<div style="color:#e06458; font-size:11.5px; margin:-6px 0 10px;">${esc(state.ledgerErr)}</div>` : ""}
        <div style="font-size:12px;margin:6px 0;color:#b8c8d4">无需计入的行可留空，无须逐行打标。选行后可按 1–4，按 4 将该行记作已核空项。↑ ↓ 换行。</div>
        <div class="ascii-head">${esc(pad("编号", 6) + pad("日期", 12) + pad("金额(亿)", 9) + pad("凭证号", 9) + pad("标记", 8) + "摘要 / 往来单位")}</div>
        ${LEDGER_ROWS.map((r, i) => {
          const tg = state.ledgerTags[r.id] || "";
          const cls = tg === "BUILD" ? "tag-build" : tg === "BRIBE" ? "tag-bribe" : tg === "LEGIT" ? "tag-legit" : "";
          const line = pad(r.id, 6) + pad(r.dt, 12) + pad(r.amt.toFixed(2), 9) + pad(r.ref, 9) + pad(!tg && state.ledgerOmitted.includes(r.id) ? "[已核空]" : tagLabel(tg), 8) + `${r.desc} (${r.via})`;
          return `<div class="ascii-row ${i === idx ? "sel" : ""} ${cls}" data-lidx="${i}">${esc(line)}</div>`;
        }).join("")}
        <div class="ascii-action">
          <span>选中: ${esc(sel.id)} (${sel.dt} · ${sel.amt.toFixed(2)}亿)</span>
          <div style="display:flex; gap:5px; flex-wrap:wrap;">
            <button type="button" class="vt-btn" data-set-tag="BUILD" ${verified ? "disabled" : ""}>[1 建楼]</button>
            <button type="button" class="vt-btn amb" data-set-tag="BRIBE" ${verified ? "disabled" : ""}>[2 庇护/暗股]</button>
            <button type="button" class="vt-btn" data-set-tag="LEGIT" ${verified ? "disabled" : ""}>[3 剔除合法]</button>
            <button type="button" class="vt-btn" data-set-tag="" ${verified ? "disabled" : ""}>[4 置空]</button>
            <button type="button" class="vt-btn ok" data-role="clip-ledger">摘录</button>
          </div>
        </div>
      </div>
    `;
    el.querySelectorAll("[data-lidx]").forEach((row) => row.addEventListener("click", () => {
      tone("click"); state.ledgerSelIdx = parseInt(row.getAttribute("data-lidx"), 10); renderAll();
    }));
    el.querySelectorAll("[data-set-tag]").forEach((btn) => btn.addEventListener("click", () => {
      if (verified) return;
      tone("click");
      const val = btn.getAttribute("data-set-tag");
      state.ledgerOmitted = state.ledgerOmitted.filter(id => id !== sel.id);
      if (!val) { delete state.ledgerTags[sel.id]; state.ledgerOmitted.push(sel.id); }
      else state.ledgerTags[sel.id] = val;
      state.ledgerErr = ""; saveState(); renderAll();
    }));
    el.querySelector('[data-role="clip-ledger"]').addEventListener("click", () => {
      addClip(`led_${sel.id}`, "LEDGER_7749.csv", `${sel.id} ${sel.dt} ${sel.amt.toFixed(2)}亿 | ${sel.ref} | ${sel.desc} (${sel.via})`);
    });
    el.querySelectorAll("[data-cmp-att]").forEach((btn) => btn.addEventListener("click", () => {
      const aid = btn.getAttribute("data-cmp-att");
      tone("click");
      state.paneB = aid; state.splitOpen = true;
      if (window.matchMedia && window.matchMedia("(max-width: 960px)").matches) {
        mobilePaneTab = "b";
        saveState(); renderAll();
        setStatus(`已在「对照」页签打开 ${aid}，点顶部「主栏」页签切回账本（标记进度保留）。`, "ok");
      } else {
        mobilePaneTab = "a";
        saveState(); renderAll();
        setStatus(`已在右侧比对栏固定 ${aid}，左侧主表可继续逐笔标记。`, "ok");
      }
    }));
    const vbtn = el.querySelector('[data-role="verify-ledger"]');
    if (vbtn && !verified) {
      vbtn.addEventListener("click", () => {
        const wasFirst = !state.ledgerAttempted;
        state.ledgerAttempted = true;
        const exact = LEDGER_ROWS.every((r) => (state.ledgerTags[r.id] || "NONE") === r.truth);
        if (!exact) {
          saveState();
        }
        if (exact) {
          if (wasFirst) { state.ledgerFirstTry = true; recordPart2Note("ledger_first"); }
          state.unlocked.act2Verified = true; state.ledgerErr = "";
          document.body.classList.add("jitter");
          setTimeout(() => document.body.classList.remove("jitter"), 240);
          tone("ok"); saveState(); renderAll();
          setStatus("12.00 亿资金穿透核平（7.50 亿建楼 / 4.50 亿庇护暗股）；已解封 \\05_18F_SHADOW 目录。", "ok");
        } else {
          state.ledgerErr = getLedgerConflictHint();
          tone("err"); renderAll(); setStatus("资金穿透核验未通过。", "err");
        }
      });
    }
  }
