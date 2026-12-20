"use strict";

  /* =========================================================
     RENDERERS
     ========================================================= */
  function renderContent(el, id) {
    if (STATIC_DOCS[id]) {
      const d = STATIC_DOCS[id];
      el.innerHTML = `
        <article class="sheet ${d.cls}">
          <div class="sheet-hdr">
            <span>${esc(d.metaL)}</span>
            ${d.seal ? `<span class="red-stamp">${esc(d.seal)}</span>` : `<span>${esc(d.metaR || "")}</span>`}
          </div>
          <h1>${esc(d.title)}</h1>
          ${d.body.map((b) => (b.startsWith("<div") ? b : `<p>${b}</p>`)).join("")}
        </article>
      `;
      const avail = getAvailableIds();
      el.querySelectorAll("code").forEach((cd) => {
        const key = cd.textContent.trim();
        const tid = FILE_CODE_MAP[key];
        if (tid && avail.has(tid) && tid !== id) {
          cd.classList.add("doc-ref");
          cd.title = "点击打开 " + key;
          cd.addEventListener("click", () => openDoc(tid));
        }
      });
      return;
    }

    if (id === "js07") renderAccessLog(el);
    else if (id === "js09") renderBlueprint(el);
    else if (id === "js10") renderElevPLC(el);
    else if (id === "js11") renderPowerCSV(el);
    else if (id === "js12") renderCam12M(el);
    else if (id === "cctv17") renderCctv17(el);
    else if (id === "ledger") renderLedger(el);
    else if (id === "g06") renderB2Pulse(el);
    else if (id === "b2tty") renderB2Console(el);
    else if (id === "dispatch") renderDispatch(el);
    else if (id === "endingView") renderEnding(el);
    else if (id === "cast") renderCast(el);
    else if (id === "board") renderBoard(el);
    else if (id === "dossier") renderDossier(el);
    else if (id === "find") renderFind(el);
  }

  /* ACT 1 RENDERERS */
  function renderAccessLog(el) {
    const synced = state.unlocked.eastSynced;
    const off = state.eastDraftOffset;
    const sign = off > 0 ? `+${off}` : `${off}`;
    const sel = ACCESS_ROWS[state.accSelIdx] || ACCESS_ROWS[0];

    el.innerHTML = `
      <div class="vt-screen">
        <div class="vt-banner">
          <span>设备：EAST_ACCESS_CTRL（无网络校时）</span>
          <span>时钟：${synced ? "已锁定 +11m (KST)" : "本地未校时"}</span>
        </div>
        ${!synced ? `<div style="color:#e8b848; font-size:11.5px; margin:-4px 0 10px;">[WARN] 东翼本地时钟未接 KT 校时线，请拿外部话单核准时差。</div>` : ""}
        <div class="vt-cmdbar">
          <span>时钟偏移 = <strong style="color:${synced ? "#6be088" : "#e2b04a"};">${sign}m</strong></span>
          <div style="display:flex; gap:4px; flex-wrap:wrap;">
            <button type="button" class="vt-btn" data-clk="-5" ${synced ? "disabled" : ""}>-5m</button>
            <button type="button" class="vt-btn" data-clk="-1" ${synced ? "disabled" : ""}>-1m</button>
            <button type="button" class="vt-btn" data-clk="1" ${synced ? "disabled" : ""}>+1m</button>
            <button type="button" class="vt-btn" data-clk="5" ${synced ? "disabled" : ""}>+5m</button>
            <button type="button" class="vt-btn ok" data-role="apply-clk" ${synced ? "disabled" : ""}>${synced ? "已锁定" : "F2:写入基准"}</button>
          </div>
        </div>
        <div class="ascii-head">${esc(pad("原始表显", 10) + pad("校准(" + sign + "m)", 12) + pad("门禁点位", 22) + pad("刷卡凭证", 18) + "事件")}</div>
        ${ACCESS_ROWS.map((r, i) => {
          const calc = shiftTime(r.slow, off);
          const clipped = state.clips.some((c) => c.id === `acc_${i}`);
          const line = pad(r.slow, 10) + pad(calc, 12) + pad(r.loc, 22) + pad(r.card, 18) + r.ev;
          return `<div class="ascii-row ${i === state.accSelIdx ? "sel" : ""} ${clipped ? "clipped" : ""}" data-acc-row="${i}">${esc(line)}</div>`;
        }).join("")}
        <div class="ascii-action">
          <span>选中行: ${esc(shiftTime(sel.slow, off))} | ${esc(sel.loc)} | ${esc(sel.card)}</span>
          <button type="button" class="vt-btn ok" data-role="clip-acc">摘录选中行</button>
        </div>
      </div>
    `;

    el.querySelectorAll("[data-clk]").forEach((b) => b.addEventListener("click", () => {
      tone("click");
      state.eastDraftOffset = Math.max(-20, Math.min(20, state.eastDraftOffset + parseInt(b.getAttribute("data-clk"), 10)));
      saveState(); renderAll();
    }));
    const applyBtn = el.querySelector('[data-role="apply-clk"]');
    if (applyBtn && !synced) {
      applyBtn.addEventListener("click", () => {
        if (state.eastDraftOffset === 11) {
          state.unlocked.eastSynced = true;
          tone("ok"); saveState(); renderAll();
          setStatus("东翼时钟已按 +11 分钟锁定；目录已读出 1986 东翼剖面图与货梯 C 控制器。", "ok");
        } else {
          tone("err"); setStatus("偏移量与西翼巡岗时间对不上，再核朴成日笔录和 KT 传真。", "err");
        }
      });
    }
    el.querySelectorAll("[data-acc-row]").forEach((r) => r.addEventListener("click", () => {
      tone("click"); state.accSelIdx = parseInt(r.getAttribute("data-acc-row"), 10); renderAll();
    }));
    el.querySelector('[data-role="clip-acc"]').addEventListener("click", () => {
      const i = state.accSelIdx; const r = ACCESS_ROWS[i];
      const t = state.unlocked.eastSynced ? `${shiftTime(r.slow, 11)} KST (原 ${r.slow})` : `${r.slow} (未校)`;
      addClip(`acc_${i}`, "ACCESS_EAST.log", `${t} | ${r.loc} | ${r.card} | ${r.ev}`);
    });
  }

  function renderBlueprint(el) {
    const f = BP_LAYERS.find((x) => x.id === state.bpFocus) || BP_LAYERS[6];
    el.innerHTML = `
      <div class="vt-screen">
        <div class="vt-banner">
          <span>图纸：JS-1986-ARC-07（东翼剖面）</span>
          <span>货梯 C 绳轮 C=2.00m / 20 脉冲</span>
        </div>
        <div class="svg-box">
          <svg viewBox="0 0 640 260" role="img" aria-label="1986 东翼剖面图">
            <rect width="640" height="260" fill="#04080b"/>
            <rect x="444" y="38" width="62" height="208" fill="#020507" stroke="#3c5870" stroke-width="1"/>
            <line x1="475" y1="38" x2="475" y2="246" stroke="#e2b04a" stroke-width="1.2" stroke-dasharray="4 3"/>
            <text x="475" y="30" fill="#e2b04a" font-size="10" text-anchor="middle" font-family="monospace">ELEV-C</text>
            <line x1="566" y1="22" x2="566" y2="120" stroke="#7cb6e0" stroke-width="1.2" stroke-dasharray="3 2"/>
            <rect x="548" y="45" width="36" height="15" fill="#132c3d" stroke="#7cb6e0" stroke-width="1.1"/>
            <text x="566" y="72" fill="#90c4e8" font-size="9.5" text-anchor="middle" font-family="monospace">吊篮 62.6m</text>
            <text x="566" y="132" fill="#e07b70" font-size="9.5" text-anchor="middle" font-family="monospace">窗台 55.9m</text>
            ${BP_LAYERS.map((b) => {
              const sel = b.id === f.id;
              return `
                <g class="bp-hit" data-bp="${b.id}">
                  <rect x="24" y="${b.y}" width="404" height="${b.bh}" fill="${b.fill}" stroke="${sel ? "#e2b04a" : "#354b5e"}" stroke-width="${sel ? "1.8" : "1"}"/>
                  <text x="34" y="${b.y + b.bh / 2 + 4}" fill="#e2ebf2" font-size="11.5">${b.label}</text>
                  <text x="235" y="${b.y + b.bh / 2 + 4}" fill="#9ab0c2" font-size="10.5" font-family="monospace">H=${b.h}</text>
                  <text x="418" y="${b.y + b.bh / 2 + 4}" fill="#e2b04a" font-size="10.5" text-anchor="end" font-family="monospace">${b.elev} / ${b.rev}</text>
                </g>
              `;
            }).join("")}
          </svg>
        </div>
        <div style="border-top:1px dashed #2c4152; padding-top:8px; color:#c8d8e4; font-size:12px;">
          [${esc(f.label)}] 标高 ${esc(f.elev)} | 圈数 ${esc(f.rev)} — ${esc(f.note)}
        </div>
      </div>
    `;
    el.querySelectorAll("[data-bp]").forEach((g) => g.addEventListener("click", () => {
      tone("click"); state.bpFocus = g.getAttribute("data-bp"); renderAll();
    }));
  }

  function renderElevPLC(el) {
    const mounted = state.unlocked.mounted12M;
    const sel = ELEV_ROWS[state.elevSelIdx] || ELEV_ROWS[0];
    el.innerHTML = `
      <div class="vt-screen">
        <div class="vt-banner">
          <span>PLC：ELEV_C_EAST（C=2.00m/圈 · 20 脉冲/圈）</span>
          <span>时基：+11m (KST)</span>
        </div>
        <form class="prompt-line" data-role="plc-form">
          <span style="color:${mounted ? "#6be088" : "#e2b04a"};">PLC-CMD&gt;</span>
          ${mounted
            ? `<span style="color:#6be088;">JS-0412 12M 已挂载 ... 完成 [缓存与 380V 在线]</span>`
            : `<input type="text" data-plc-cmd value="${esc(state.plcCmd)}" placeholder="输入 应急维保卡号 目标层位/圈数 (例: JS-XXXX 14F)" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" enterkeyhint="go">
               <button type="submit" class="vt-btn ok">执行</button>`}
        </form>
        ${state.plcErr ? `<div style="color:#e06458; font-size:11.5px; margin:-6px 0 10px;">${esc(state.plcErr)}</div>` : ""}
        <div class="ascii-head">${esc(pad("标准时", 10) + pad("路径", 10) + pad("圈数", 8) + pad("高差", 18) + pad("载荷", 8) + "标记")}</div>
        ${ELEV_ROWS.map((r, i) => {
          const kst = shiftTime(r.slow, 11);
          const clipped = state.clips.some((c) => c.id === `elev_${i}`);
          const line = pad(kst, 10) + pad(r.route, 10) + pad(r.rev, 8) + pad(r.delta, 18) + pad(r.load, 8) + r.flag;
          return `<div class="ascii-row ${i === state.elevSelIdx ? "sel" : ""} ${clipped ? "clipped" : ""}" data-elev-row="${i}">${esc(line)}</div>`;
        }).join("")}
        <div class="ascii-action">
          <span>选中行: ${esc(shiftTime(sel.slow, 11))} | ${esc(sel.route)} | ${esc(sel.rev)}R | ${esc(sel.load)}</span>
          <button type="button" class="vt-btn ok" data-role="clip-elev">摘录选中行</button>
        </div>
      </div>
    `;
    const inp = el.querySelector("[data-plc-cmd]");
    if (inp) inp.addEventListener("input", () => { state.plcCmd = inp.value; saveStateDebounced(); });
    const form = el.querySelector('[data-role="plc-form"]');
    if (form && !mounted) {
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const raw = normWide(state.plcCmd).replace(/[<>【】\[\]「」]/g, " ").replace(/\s+/g, " ").trim();
        const hasCard = /(?:^|\s)JS-?0412(?:\s|$)/.test(raw);
        const hasTarget = /(?:^|\s)(?:12M|20\.5(?:0)?R?|41(?:\.0(?:0)?)?M|41\.0(?:0)?)(?=\s|$)/.test(raw);
        if (hasCard && hasTarget) {
          state.unlocked.mounted12M = true; state.plcErr = "";
          document.body.classList.add("jitter");
          setTimeout(() => document.body.classList.remove("jitter"), 240);
          tone("ok"); saveState(); renderAll();
          setStatus("12M 本地缓存与 380V 变电记录已挂载；18F 审计机开始回溯本端口。", "ok");
        } else {
          state.plcErr = "ERR: 需同时指定应急维保卡号与目标层位/圈数（格式: 卡号 目标层位，如 JS-XXXX 14F）";
          tone("err"); renderAll(); setStatus("PLC 拒绝了指令。", "err");
        }
      });
    }
    el.querySelectorAll("[data-elev-row]").forEach((r) => r.addEventListener("click", () => {
      tone("click"); state.elevSelIdx = parseInt(r.getAttribute("data-elev-row"), 10); renderAll();
    }));
    el.querySelector('[data-role="clip-elev"]').addEventListener("click", () => {
      const i = state.elevSelIdx; const r = ELEV_ROWS[i];
      addClip(`elev_${i}`, "ELEV_C_PLC.log", `${shiftTime(r.slow, 11)} KST | ${r.route} | ${r.rev}R (${r.delta}) | ${r.load}`);
    });
  }

  function renderPowerCSV(el) {
    const idx = state.pwrSelIdx;
    const cur = PWR_ROWS[idx] || PWR_ROWS[0];
    const pts = [
      { x: 60, y: 185 }, { x: 118, y: 151 }, { x: 185, y: 106 },
      { x: 320, y: 168 }, { x: 430, y: 170 }, { x: 488, y: 68 }, { x: 582, y: 185 }
    ];
    el.innerHTML = `
      <div class="vt-screen">
        <div class="vt-banner">
          <span>PWR_380V_RF（变电所馈线）</span>
          <span>时基：KST</span>
        </div>
        <div class="svg-box">
          <svg viewBox="0 0 640 218" role="img" aria-label="380V 电流波形">
            <rect width="640" height="218" fill="#04080b"/>
            <g stroke="#1b2b36" stroke-width="1">
              <line x1="48" y1="25" x2="610" y2="25"/><line x1="48" y1="65" x2="610" y2="65"/>
              <line x1="48" y1="105" x2="610" y2="105"/><line x1="48" y1="145" x2="610" y2="145"/>
              <line x1="48" y1="185" x2="610" y2="185"/>
            </g>
            <text x="42" y="29" fill="#6f8799" font-size="9.5" text-anchor="end">20A</text>
            <text x="42" y="69" fill="#6f8799" font-size="9.5" text-anchor="end">15A</text>
            <text x="42" y="109" fill="#6f8799" font-size="9.5" text-anchor="end">10A</text>
            <text x="42" y="149" fill="#6f8799" font-size="9.5" text-anchor="end">5A</text>
            <text x="42" y="189" fill="#6f8799" font-size="9.5" text-anchor="end">0A</text>
            <polyline fill="none" stroke="#649ac2" stroke-width="2"
              points="60,185 112,185 118,151 160,151 166,106 276,106 284,168 426,168 430,171 446,68 552,68 560,185 600,185"/>
            ${pts.map((p, i) => `
              <g style="cursor:pointer;" data-pidx="${i}">
                <circle cx="${p.x}" cy="${p.y}" r="${i === idx ? 6.5 : 4}" fill="${i === idx ? "#6be088" : "#e2b04a"}" stroke="#04080b" stroke-width="1.5"/>
              </g>
            `).join("")}
            <text x="118" y="204" fill="#6f8799" font-size="9.5" text-anchor="middle">22:11:00</text>
            <text x="320" y="204" fill="#6f8799" font-size="9.5" text-anchor="middle">22:13:00</text>
            <text x="430" y="204" fill="#e06458" font-size="9.5" text-anchor="middle">22:15:00</text>
            <text x="582" y="204" fill="#6f8799" font-size="9.5" text-anchor="middle">22:16:40</text>
          </svg>
        </div>
        <div class="ascii-head">${esc(pad("标准时", 10) + pad("电压", 6) + pad("电流", 7) + pad("标高", 16) + "状态")}</div>
        ${PWR_ROWS.map((r, i) => {
          const clipped = state.clips.some((c) => c.id === `pwr_${i}`);
          const line = pad(r.t, 10) + pad(r.v, 6) + pad(r.a, 7) + pad(r.h, 16) + r.st;
          return `<div class="ascii-row ${i === idx ? "sel" : ""} ${clipped ? "clipped" : ""}" data-pidx="${i}">${esc(line)}</div>`;
        }).join("")}
        <div class="ascii-action">
          <span>采样点: ${cur.t} KST | ${cur.v} / ${cur.a} | ${cur.h} | ${cur.st}</span>
          <button type="button" class="vt-btn ok" data-role="clip-pwr">摘录此采样点</button>
        </div>
      </div>
    `;
    el.querySelectorAll("[data-pidx]").forEach((n) => n.addEventListener("click", () => {
      tone("click"); state.pwrSelIdx = parseInt(n.getAttribute("data-pidx"), 10); renderAll();
    }));
    el.querySelector('[data-role="clip-pwr"]').addEventListener("click", () => {
      addClip(`pwr_${idx}`, "PWR_380V_RF.csv", `${cur.t} KST | ${cur.v} / ${cur.a} | ${cur.h} | ${cur.st}`);
    });
  }

  function renderCam12M(el) {
    el.innerHTML = `
      <div class="vt-screen">
        <div class="vt-banner">
          <span>缓存：12M 井道（凭 JS-0412 挂载）</span>
          <span>41.00m / 净高 3.20m / 无窗</span>
        </div>
        <div class="svg-box">
          <svg viewBox="0 0 600 176" role="img" aria-label="12M 井道缓存画面">
            <rect width="600" height="176" fill="#040b08"/>
            <rect x="18" y="14" width="564" height="146" fill="none" stroke="#2c6344" stroke-width="1.2"/>
            <line x1="18" y1="36" x2="582" y2="36" stroke="#1e4730" stroke-width="2.5"/>
            <rect x="56" y="56" width="124" height="90" fill="#0a1c12" stroke="#4da671" stroke-width="1.2"/>
            <line x1="118" y1="56" x2="140" y2="146" stroke="#e06458" stroke-width="1.3" stroke-dasharray="4 3"/>
            <text x="118" y="98" fill="#6be088" font-size="10.5" text-anchor="middle">ARC-12M-DIV</text>
            <text x="118" y="114" fill="#e2b04a" font-size="9.5" text-anchor="middle">[锁舌撬毁 / 空柜]</text>
            <circle cx="310" cy="128" r="12" fill="none" stroke="#e06458" stroke-width="1.3" stroke-dasharray="3 2"/>
            <text x="310" y="106" fill="#e8958d" font-size="10" text-anchor="middle">碎表停摆: 21:42:00</text>
            <rect x="444" y="48" width="98" height="106" fill="#08170f" stroke="#4da671" stroke-width="1.2"/>
            <line x1="493" y1="48" x2="493" y2="154" stroke="#2c6344" stroke-width="1.1"/>
            <text x="493" y="94" fill="#6be088" font-size="10.5" text-anchor="middle">货梯 C 门</text>
            <text x="493" y="110" fill="#8bc9a1" font-size="9.5" text-anchor="middle">41.00m / 20.50R</text>
          </svg>
        </div>
        <div style="white-space:pre-wrap; color:#b9d8c4; font-size:12px; line-height:1.7;">[传感器转储 #4412] 东侧管廊下方：碎裂机械表一只，停摆 21:42:00 KST；地面拖曳血痕通往货梯 C 井道门。
[铁柜日志 #12M] 铁柜 ARC-12M-DIV 锁舌撬毁，1985-1997 分红微缩胶卷主卷不在柜内，底层余留 1986 防波堤保证金索引残页。</div>
        <div class="ascii-action">
          <span>12M 井道转储完整</span>
          <button type="button" class="vt-btn ok" data-role="pin-12m">摘录 12M 缓存摘要</button>
        </div>
      </div>
    `;
    el.querySelector('[data-role="pin-12m"]').addEventListener("click", () => {
      addClip("cam_12m", "CAM_12M_DUMP.raw", "12M 碎表停摆 21:42:00 KST；地面拖曳血痕通往货梯 C 井道门；ARC-12M-DIV 锁舌撬毁。");
    });
  }


  /* ACT 1: Green-Phosphor 17F Exterior CCTV Frame Capture */
  const CCTV_FRAMES = [
    {
      ts: "1997-11-21 22:12:40 KST",
      tag: "抽帧 01 // 22:12:40",
      cap: "17F 灯塔会议室东侧水平推拉窗已推至一侧开启，室内熄灯；两根钢缆阴影正自 19F 缓缓下放。"
    },
    {
      ts: "1997-11-21 22:14:52 KST",
      tag: "抽帧 02 // 22:14:52",
      cap: "吊篮悬停于 55.90m 窗沿平齐处；强海风噪点中，窗沿外侧可见两道直立与倾侧人影，随后其中一道人影越出窗沿下缘。"
    },
    {
      ts: "1997-11-21 22:15:24 KST",
      tag: "抽帧 03 // 22:15:24",
      cap: "17F 窗沿已空；擦窗吊篮内仅余一道直立人影，两根钢缆绷直，吊篮向 19F 匀速回升。"
    }
  ];

  function drawCctvCanvas(canvas, fIdx, gain) {
    const ctx = canvas.getContext("2d");
    const W = canvas.width, H = canvas.height;
    ctx.fillStyle = gain ? "#030c05" : "#051008";
    ctx.fillRect(0, 0, W, H);

    const gHi = gain ? "#8bffa8" : "#5fd47c";
    const gMid = gain ? "#45a65d" : "#2e7340";
    const gDim = gain ? "#1a4a27" : "#12331b";
    const gDark = "#07170b";

    ctx.strokeStyle = gDim;
    ctx.lineWidth = 1.2;
    for (let x = 70; x <= 530; x += 65) {
      ctx.beginPath(); ctx.moveTo(x, 12); ctx.lineTo(x + (x - 300) * 0.06, H - 12); ctx.stroke();
    }
    for (let y = 36; y <= 284; y += 52) {
      ctx.beginPath(); ctx.moveTo(40, y); ctx.lineTo(560, y); ctx.stroke();
    }

    ctx.fillStyle = gDark;
    ctx.fillRect(200, 88, 195, 104);
    ctx.strokeStyle = gMid;
    ctx.lineWidth = 2;
    ctx.strokeRect(200, 88, 195, 104);
    // Horizontal sliding sash pushed fully to the left track (no outward casement swing)
    ctx.fillStyle = "rgba(6,18,10,0.72)";
    ctx.fillRect(200, 88, 98, 104);
    ctx.strokeStyle = gHi; ctx.lineWidth = 1.6;
    ctx.strokeRect(200, 88, 98, 104);
    ctx.beginPath(); ctx.moveTo(298, 88); ctx.lineTo(298, 192); ctx.stroke();
    ctx.strokeStyle = gHi;
    ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(155, 192); ctx.lineTo(445, 192); ctx.stroke();
    ctx.setLineDash([]);

    const gondolaY = fIdx === 0 ? 74 : fIdx === 1 ? 196 : 118;
    ctx.strokeStyle = gHi;
    ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.moveTo(232, 0); ctx.lineTo(232, gondolaY); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(362, 0); ctx.lineTo(362, gondolaY); ctx.stroke();

    ctx.fillStyle = gDark;
    ctx.fillRect(222, gondolaY - 26, 150, 28);
    ctx.strokeStyle = gHi;
    ctx.lineWidth = 2;
    ctx.strokeRect(222, gondolaY - 26, 150, 28);
    ctx.beginPath();
    ctx.moveTo(222, gondolaY - 12); ctx.lineTo(372, gondolaY - 12);
    ctx.strokeStyle = gMid; ctx.lineWidth = 1; ctx.stroke();

    if (fIdx === 0) {
      ctx.fillStyle = gMid;
      ctx.beginPath(); ctx.arc(285, gondolaY - 40, 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(274, gondolaY - 31, 22, 22);
    } else if (fIdx === 1) {
      ctx.fillStyle = gain ? "#0b2412" : "#081a0d";
      ctx.strokeStyle = gHi;
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(276, 134, 9, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(264, 174); ctx.lineTo(268, 145); ctx.lineTo(286, 145); ctx.lineTo(298, 158);
      ctx.lineTo(288, 174); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(334, 166, 8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(296, 160); ctx.lineTo(328, 158); ctx.lineTo(342, 186); ctx.lineTo(314, 192);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = gHi;
      ctx.beginPath(); ctx.moveTo(346, 178); ctx.lineTo(346, 214); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(341, 208); ctx.lineTo(346, 215); ctx.lineTo(351, 208); ctx.stroke();
    } else {
      ctx.fillStyle = gMid;
      ctx.beginPath(); ctx.arc(294, gondolaY - 42, 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(283, gondolaY - 33, 22, 24);
      ctx.fillStyle = gHi;
      ctx.font = "11px monospace";
      ctx.fillText("17F 窗台：无人", 242, 184);
    }

    ctx.fillStyle = "rgba(0,0,0,0.28)";
    for (let y = 0; y < H; y += 3) ctx.fillRect(0, y, W, 1);
    let seed = (fIdx + 1) * 9137 + (gain ? 41 : 7);
    const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    for (let i = 0; i < (gain ? 420 : 220); i++) {
      const gx = Math.floor(rand() * W), gy = Math.floor(rand() * H);
      ctx.fillStyle = rand() > 0.5 ? "rgba(120,255,155,0.14)" : "rgba(0,0,0,0.22)";
      ctx.fillRect(gx, gy, rand() > 0.8 ? 3 : 1, 1);
    }

    const grad = ctx.createRadialGradient(W / 2, H / 2, 110, W / 2, H / 2, 340);
    grad.addColorStop(0, "rgba(0,0,0,0)");
    grad.addColorStop(1, "rgba(0,0,0,0.62)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = gHi;
    ctx.font = "bold 12px monospace";
    ctx.fillText("● 录像中   CAM-04 东翼 17F 外立面（裙楼放大）", 16, 22);
    ctx.fillText(CCTV_FRAMES[fIdx].ts, 16, H - 14);
    ctx.fillText(`标高:55.90m  增益:${gain ? "高" : "标准"}  风力:7级`, W - 266, H - 14);
  }

  function renderCctv17(el) {
    const idx = state.cctvFrame;
    const f = CCTV_FRAMES[idx] || CCTV_FRAMES[1];
    el.innerHTML = `
      <div class="vt-screen">
        <div class="vt-banner">
          <span>CAM_17F_2214.cam // 东翼裙楼外景监控抽帧（标准时 KST）</span>
          <span>${esc(f.tag)}</span>
        </div>
        <div class="vt-cmdbar">
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            ${CCTV_FRAMES.map((fr, i) => `<button type="button" class="vt-btn ${i === idx ? "ok" : ""}" data-cframe="${i}">[0${i + 1} ${fr.ts.slice(11, 19)}]</button>`).join("")}
          </div>
          <button type="button" class="vt-btn ${state.cctvGain ? "amb" : ""}" data-role="toggle-gain">[增强对比:${state.cctvGain ? "开" : "关"}]</button>
        </div>
        <div class="svg-box" style="padding:6px; background:#030905; border-color:#1e4a2b;">
          <canvas data-role="cctv-canvas" width="600" height="300" style="width:100%; height:auto; display:block; image-rendering:pixelated;"></canvas>
        </div>
        <div style="margin-top:8px; color:#8fd69f; font-size:12px; line-height:1.65;">
          画面判读：${esc(f.cap)}
        </div>
        <div class="ascii-action">
          <span>注：外景监控接入保安总台标准时钟（未受 96 年东翼辅配电停电影响）。</span>
          <button type="button" class="vt-btn ok" data-role="clip-cctv">摘录当前帧</button>
        </div>
      </div>
    `;
    const cv = el.querySelector('[data-role="cctv-canvas"]');
    if (cv) drawCctvCanvas(cv, idx, state.cctvGain);
    el.querySelectorAll("[data-cframe]").forEach((b) => b.addEventListener("click", () => {
      tone("click"); state.cctvFrame = parseInt(b.getAttribute("data-cframe"), 10); saveState(); renderAll();
    }));
    el.querySelector('[data-role="toggle-gain"]').addEventListener("click", () => {
      tone("click"); state.cctvGain = !state.cctvGain; saveState(); renderAll();
    });
    el.querySelector('[data-role="clip-cctv"]').addEventListener("click", () => {
      addClip(`cctv_${idx}`, "CAM_17F_2214.cam", `${f.ts} | ${f.cap}`);
    });
  }
