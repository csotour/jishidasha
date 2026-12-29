"use strict";

  /* ACT 3: B2 Fax Loopback Pulse Oscilloscope */
  function renderB2Pulse(el) {
    el.innerHTML = `
      <div class="vt-screen">
        <div class="vt-banner">
          <span>B2_LOOP_PULSE.raw // 冷库外线物理中断 · 本地测试回路</span>
          <span>1997-11-22 02:50 KST</span>
        </div>
        <div class="vt-cmdbar">
          <span>信号形态：手动短接测试键产生的周期性长短脉冲（非传真载波）</span>
          <button type="button" class="vt-btn ok" data-role="play-morse">[播放脉冲蜂鸣]</button>
        </div>
        <div class="svg-box">
          <svg viewBox="0 0 640 130" role="img" aria-label="B2 传真测试回路脉冲">
            <rect width="640" height="130" fill="#04080b"/>
            <line x1="16" y1="88" x2="624" y2="88" stroke="#1c303d" stroke-width="1"/>
            <text x="20" y="24" fill="#6be088" font-size="11" font-family="monospace">第 1 组（四位）：  ---..   ..---   ---..   ..---</text>
            <text x="20" y="54" fill="#e2b04a" font-size="11" font-family="monospace">第 2 组（三位）：  ..---   -----   ....-</text>
            <polyline fill="none" stroke="#6be088" stroke-width="1.8" data-morse-wave points="${morseSvgPoints(MORSE_SEQ)}"/>
            <text x="20" y="114" fill="#7c93a6" font-size="10" font-family="monospace">回路每 45 秒重复 | 线路状态：市话已物理断开</text>
          </svg>
        </div>
        <div class="ascii-action">
          <span>提示：对照 97 传呼暗语与摩斯表译出两组数字，再结合 B2 温感与消防旁路算法算出口令。</span>
          <button type="button" class="vt-btn ok" data-role="clip-pulse">摘录脉冲码</button>
        </div>
      </div>
    `;
    el.querySelector('[data-role="play-morse"]').addEventListener("click", playMorsePulse);
    el.querySelector('[data-role="clip-pulse"]').addEventListener("click", () => {
      addClip("b2_pulse", "B2_LOOP_PULSE.raw", "02:50 KST 脉冲: ---.. ..--- ---.. ..--- / ..--- ----- ....- （02:36 KST 温感 −11°C）");
    });
  }

  /* ACT 3: B2 Rescue & KEEPER_0 Verification Console */
  function renderB2Console(el) {
    const solved = state.unlocked.b2Solved;
    el.innerHTML = `
      <div class="vt-screen">
        <div class="vt-banner">
          <span>控制台：B2_RESCUE_CONSOLE</span>
          <span>${solved ? "线②已就绪：02:41 徐明泽 / 崔恩贞 / B2-204 / 204248" : "等待录入 · B2 库温：-11°C"}</span>
        </div>

        <div style="color:#9eb5c7; font-size:12px; margin-bottom:12px; line-height:1.7;">
          ${solved ? "旧库传真机仍在发信。B1 岗哨送下去的男人，会是老姜吗？姓名和门牌已转抄到 F5 手记，消防报文仍待终审签发。" : "核对 02:30 封锁令的署名与实际操作人，再查寄件人和 B2 脉冲。核准五项后生成消防破拆报文。"}
        </div>

        <form data-role="b2-form">
          <div class="prompt-line">
            <span style="color:#e2b04a; min-width:138px;">02:30 广播对应标准时&gt;</span>
            <input type="text" data-b2="lockTime" value="${esc(solved ? "02:41 KST" : state.b2LockTime)}" placeholder="HH:MM (如 23:10 或 2310)" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="next" ${solved ? "disabled" : ""}>
          </div>
          <div class="prompt-line">
            <span style="color:#e2b04a; min-width:138px;">封锁令实际操作人&gt;</span>
            <input type="text" data-b2="lockBy" value="${esc(solved ? "徐明泽" : state.b2LockBy)}" placeholder="3 字姓名" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="next" ${solved ? "disabled" : ""}>
          </div>
          <div class="prompt-line">
            <span style="color:#e2b04a; min-width:138px;">KEEPER_0 姓名&gt;</span>
            <input type="text" data-b2="name" value="${esc(solved ? "崔恩贞（郑秀妍）" : state.b2Name)}" placeholder="原名或现名均可" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="next" ${solved ? "disabled" : ""}>
          </div>
          <div class="prompt-line">
            <span style="color:#e2b04a; min-width:138px;">B2 冷库本地门号&gt;</span>
            <input type="text" data-b2="door" value="${esc(solved ? "B2-204" : state.b2Door)}" placeholder="3 位门号 (如 B2-XXX 或 XXX)" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" enterkeyhint="next" ${solved ? "disabled" : ""}>
          </div>
          <div class="prompt-line">
            <span style="color:#e2b04a; min-width:138px;">6 位消防旁路口令&gt;</span>
            <input type="text" data-b2="code" value="${esc(solved ? "204248" : state.b2Code)}" placeholder="门号3位 + 本地算法校验3位" inputmode="numeric" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="done" ${solved ? "disabled" : ""}>
          </div>
          ${state.b2Err ? `<div data-b2-error role="alert" style="color:#e06458; font-size:12px; margin-bottom:10px;">${esc(state.b2Err)}</div>` : ""}
          <div class="ascii-action">
            <span>${solved ? (state.unlocked.act3Sealed ? "第三幕已封存，\\07_ACT4_DISPATCH 已开放。" : "04:30　口令已验，门仍关着。营救报文待发。第三幕记录待封存，\\07_ACT4_DISPATCH 维持写保护。") : "提示：请核对 18F 独立终端的表显漂移、备用卡取用记录、当前日期与最新温感。"}</span>
            ${solved
              ? (state.unlocked.act3Sealed
                  ? `<button type="button" class="vt-btn ok" data-role="go-dispatch">[前往 06:00 终审台]</button>`
                  : `<button type="button" class="vt-btn ok" data-role="go-seal3">[前往 F5 封存第三幕手记]</button>`)
              : `<button type="submit" class="vt-btn ok">[F8 校验并锁定 B2 营救报文]</button>`}
          </div>
        </form>
      </div>
    `;

    el.querySelectorAll("[data-b2]").forEach((inp) => inp.addEventListener("input", () => {
      const k = inp.getAttribute("data-b2");
      if (k === "name") state.b2Name = inp.value;
      else if (k === "door") state.b2Door = inp.value;
      else if (k === "lockTime") state.b2LockTime = inp.value;
      else if (k === "lockBy") state.b2LockBy = inp.value;
      else state.b2Code = inp.value;
      saveStateDebounced();
    }));

    const goBtn = el.querySelector('[data-role="go-dispatch"]');
    if (goBtn) goBtn.addEventListener("click", () => openDoc("dispatch"));
    const sealBtn = el.querySelector('[data-role="go-seal3"]');
    if (sealBtn) sealBtn.addEventListener("click", () => openDoc("dossier"));

    const form = el.querySelector('[data-role="b2-form"]');
    if (form && !solved) {
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        if (state.unlocked.b2Solved) return;
        const { okName, okDoor, okCode, okLockTime, okLockBy } = checkRescue(state);
        const okLock = okLockTime && okLockBy;
        if (okName && okDoor && okCode && okLock) {
          carryRescue(state);
          state.unlocked.b2Solved = true; state.b2Err = ""; state.b2Fails = 0;
          if ((state.b2Attempts || 0) === 0) recordPart2Note("b2_first");
          document.body.classList.add("jitter");
          setTimeout(() => document.body.classList.remove("jitter"), 240);
          tone("ok"); saveState(); renderAll();
          playCutscene("act3_b2");
          setStatus("B2-204 坐标与旁路口令 204248 校验通过。第三幕待封存，\\07_ACT4_DISPATCH 尚未解锁。", "ok");
        } else {
          state.b2Attempts = (state.b2Attempts || 0) + 1;
          state.b2Fails = (state.b2Fails || 0) + 1;
          const wrongCnt = [okLockTime, okLockBy, okName, okDoor, okCode].filter((x) => !x).length;
          if (state.b2Fails < 3) {
            state.b2Err = `ERR: 核验未通过 — 5 项里共有 ${wrongCnt} 项不符（第 ${state.b2Attempts} 次提交）。先别猜，回去把原始日志和旁路公式再核一遍。`;
          } else {
            const errs = [];
            if (!okName) errs.push("KEEPER_0 身份没对上（回去看 1987 蓝复写底联和 1990 改名档）");
            if (!okDoor) errs.push("B2 门号不对（对照摩斯电码表译出脉冲第二组）");
            if (!okCode) errs.push("6 位旁路口令不对（再套一遍消防公式：门号、过零点后的日期、最新库温绝对值都别漏）");
            if (!okLock) errs.push("假封锁尚未拆穿（把 18F 独立终端慢表折算成 KST，再看 02:38 备用卡谁取走的）");
            state.b2Err = "ERR: " + errs.join("；") + "。" + (state.b2Fails >= 3 ? "这些参数并非随机暗号，均可在大厦已挂载的日志、底联与维保手册中查到依据。" : "");
          }
          tone("err"); saveState(); renderB2Console(el);
          const fields = [...el.querySelectorAll("[data-b2]")];
          const blank = fields.find(input => !input.value.trim());
          const invalid = [okLockTime,okLockBy,okName,okDoor,okCode].indexOf(false);
          // First two complete submissions disclose only the existing aggregate count.
          const target = blank || (state.b2Fails >= 3 ? fields[invalid] : null);
          if (target) focusCorrection(target);
          else el.querySelector('[data-role="b2-form"] .ascii-action')?.scrollIntoView({block:"end"});
          setStatus("B2 营救参数校验未通过。", "err");
        }
      });
    }
  }
