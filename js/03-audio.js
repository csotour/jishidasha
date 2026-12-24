"use strict";

  /* Audio (Strict Global Mute Compliance) */
  let actx = null;
  function getAudio() {
    if (!state.soundOn) return null;
    try {
      if (!actx) { const C = window.AudioContext || window.webkitAudioContext; if (C) actx = new C(); }
      if (actx && actx.state === "suspended") actx.resume();
      return actx;
    } catch (e) { return null; }
  }

  const lastToneAt = {};
  function tone(kind) {
    const nowMs = Date.now();
    const minGap = ({ click: 45, err: 90, ok: 90, stamp: 120 })[kind] || 60;
    if (lastToneAt[kind] && nowMs - lastToneAt[kind] < minGap) return;
    lastToneAt[kind] = nowMs;
    const ctx = getAudio();
    if (!ctx) return;
    try {
      const t = ctx.currentTime;
      const o = ctx.createOscillator(), g = ctx.createGain();
      if (kind === "ok") {
        o.type = "triangle"; o.frequency.setValueAtTime(520, t); o.frequency.setValueAtTime(700, t + 0.06);
        g.gain.setValueAtTime(0.035, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
        o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + 0.17);
      } else if (kind === "err") {
        o.type = "sawtooth"; o.frequency.setValueAtTime(140, t); o.frequency.linearRampToValueAtTime(100, t + 0.12);
        g.gain.setValueAtTime(0.035, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
        o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + 0.15);
      } else if (kind === "stamp") {
        if (typeof playRealSfx === "function" && playRealSfx("stamp")) return;
        o.type = "triangle"; o.frequency.setValueAtTime(115, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.11);
        g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
        o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + 0.14);
      } else {
        o.type = "square"; o.frequency.setValueAtTime(460, t); o.frequency.exponentialRampToValueAtTime(210, t + 0.018);
        g.gain.setValueAtTime(0.015, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.022);
        o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + 0.025);
      }
    } catch (e) {}
  }

  const MORSE_SEQ = "---.. ..--- ---.. ..--- / ..--- ----- ....-";
  let morseNodes = [];
  let morsePlaying = false;
  function morseSvgPoints(seq) {
    const u = 4.2, gap = 3.2, letterGap = 9, wordGap = 18;
    let x = 24;
    const pts = [`${x},88`];
    for (const ch of seq) {
      if (ch === "." || ch === "-") {
        const w = ch === "." ? u : u * 2.8;
        pts.push(`${x},88`, `${x},66`, `${x + w},66`, `${x + w},88`);
        x += w + gap;
      } else if (ch === " ") {
        x += letterGap;
      } else if (ch === "/") {
        x += wordGap;
      }
    }
    pts.push(`${x},88`);
    return pts.join(" ");
  }
  function stopMorsePulse() {
    morseNodes.forEach((o) => { try { o.stop(); o.disconnect(); } catch (e) {} });
    morseNodes = [];
    morsePlaying = false;
  }
  function playMorsePulse() {
    if (morsePlaying) return;
    const ctx = getAudio();
    if (!ctx) { setStatus("当前处于静音状态，请看上方脉冲波形。"); return; }
    const seq = MORSE_SEQ;
    let t = ctx.currentTime + 0.05;
    const u = 0.075;
    morsePlaying = true;
    const playBtn = document.querySelector('[data-role="play-morse"]');
    if (playBtn) { playBtn.disabled = true; playBtn.textContent = "[脉冲回放中…]"; }
    for (const ch of seq) {
      if (ch === "." || ch === "-") {
        const dur = ch === "." ? u : u * 2.8;
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = "sine"; o.frequency.setValueAtTime(760, t);
        g.gain.setValueAtTime(0.04, t); g.gain.setValueAtTime(0.04, t + dur - 0.01);
        g.gain.exponentialRampToValueAtTime(0.001, t + dur);
        o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + dur + 0.01);
        morseNodes.push(o);
        t += dur + u;
      } else if (ch === " ") {
        t += u * 2.2;
      } else if (ch === "/") {
        t += u * 4.5;
      }
    }
    const totalMs = Math.max(0, (t - ctx.currentTime) * 1000);
    setTimeout(() => {
      morseNodes = []; morsePlaying = false;
      const b = document.querySelector('[data-role="play-morse"]');
      if (b) { b.disabled = false; b.textContent = "[播放脉冲蜂鸣]"; }
    }, totalMs + 80);
    setStatus("正在回放 B2 传真测试回路脉冲音……");
  }


  const REAL_MEDIA = {
    ambience: "assets/audio/ambience.mp3",
    handshake: "assets/audio/handshake.mp3",
    stamp: "assets/audio/stamp.mp3",
    hijack: "assets/audio/hijack.mp3",
    b2_lock: "assets/audio/b2_lock.mp3",
    fax_tx: "assets/audio/fax_tx.mp3",
    gondola_17f: "assets/video/gondola_17f.mp4",
    b2_door: "assets/video/b2_door.mp4",
    dawn_port: "assets/video/dawn_port.mp4"
  };

  let ambAudio = null;
  const activeSfx = new Set();
  function stopAllAudio() {
    stopMorsePulse();
    activeSfx.forEach((a) => { try { a.pause(); a.currentTime = 0; } catch (e) {} });
    activeSfx.clear();
    if (ambAudio) { try { ambAudio.pause(); } catch (e) {} }
    if (actx) { try { actx.suspend(); } catch (e) {} }
    const b = document.querySelector('[data-role="play-morse"]');
    if (b) { b.disabled = false; b.textContent = "[播放脉冲蜂鸣]"; }
  }
  function playRealSfx(key) {
    if (!state.soundOn || !REAL_MEDIA[key]) return false;
    try {
      if (activeSfx.size > 6) return false;
      const a = new Audio(REAL_MEDIA[key]);
      a.volume = 0.65;
      activeSfx.add(a);
      const cleanup = () => activeSfx.delete(a);
      a.addEventListener("ended", cleanup, { once: true });
      a.addEventListener("error", cleanup, { once: true });
      a.play().catch(cleanup);
      return true;
    } catch (e) { return false; }
  }

  function syncHum() {
    if (!state.soundOn || !state.humOn) {
      if (!state.soundOn) stopAllAudio();
      else if (ambAudio) { try { ambAudio.pause(); } catch (e) {} }
      return;
    }
    try {
      if (actx && actx.state === "suspended") actx.resume();
      if (!ambAudio) {
        ambAudio = new Audio(REAL_MEDIA.ambience);
        ambAudio.loop = true;
        ambAudio.volume = 0.36;
      }
      ambAudio.play().catch(() => {});
    } catch (e) {}
  }

  function playCutscene(kind) {
    const modal = document.getElementById("cutsceneModal");
    const bar = document.getElementById("cutBar");
    const media = document.getElementById("cutMedia");
    const body = document.getElementById("cutBody");
    if (!modal || !bar || !body) return;
    const packs = {
      act1_seal: {
        cls: "cut-scr",
        vid: REAL_MEDIA.gondola_17f,
        sfx: null,
        title: "RAID-1 // 第一幕证据已封存 [01:15 KST]",
        lines: [
          "> 写保护快照已提交：17F 坠亡案卷",
          "> 18F 打印任务先提交，17F 门禁后开。门禁只认卡。",
          "> 解封目录：\\\\JISE-RAID1\\04_ACT2_LEDGER\\LEDGER_7749_8587.csv",
          "> 12M 铁柜里的索引，指向五海的 7749 专户。"
        ]
      },
      act3_b2: {
        cls: "cut-scr",
        vid: REAL_MEDIA.b2_door,
        sfx: "b2_lock",
        title: "B2-204 // 电磁旁路已就绪 [04:30 KST]",
        lines: [
          "> 旁路口令 [204248] 校验通过 — 东海消防署破拆坐标已锁定",
          "> 目标：B2-204 冷库（实测 -11°C）｜ 待搜救：崔恩贞（郑秀妍）、疑为老姜的男子",
          "> 距离 06:00 查封令仅剩最后 90 分钟。第三幕记录未封存，\\07_ACT4_DISPATCH 维持写保护。"
        ]
      },
      act4_dispatch: {
        cls: "cut-scr",
        vid: REAL_MEDIA.dawn_port,
        sfx: "fax_tx",
        title: "查封前指令 // 06:00 收发记录",
        lines: [
          "> 33600/ARQ/PPP 传真载波握手完成……",
          state.ending === "A" ? "> 全链稿未发出 / 消防署已收报" : state.ending === "B" ? "> 外电已收全链稿 / 消防报文未发" : "> 外电已收全链稿 / 消防署已收报",
          "> 1997-11-22 06:00 KST —— 查封令生效，收发记录封存。"
        ]
      }
    };
    const p = packs[kind];
    if (!p) return;
    modal.dataset.kind = kind;
    bar.innerHTML = `<span>${esc(p.title)}</span><span>[!]</span>`;
    if (media) {
      media.innerHTML = p.vid ? `<video class="cut-vid" src="${p.vid}" autoplay muted loop playsinline></video>` : "";
    }
    body.className = p.cls;
    body.innerHTML = p.lines.map((l) => `<div>${esc(l)}</div>`).join("");
    modal.classList.add("open");
    noteOverlayOpen("cutsceneModal");
    if (state.soundOn) {
      if (!p.sfx || !playRealSfx(p.sfx)) tone("stamp");
    }
  }

  function closeCutscene() {
    const modal = document.getElementById("cutsceneModal");
    const media = document.getElementById("cutMedia");
    const closedKind = modal ? modal.dataset.kind : "";
    if (media) media.innerHTML = "";
    if (modal) { modal.classList.remove("open"); noteOverlayClose("cutsceneModal"); }
    if (closedKind === "act3_b2") {
      const rf = document.getElementById("revealFlash");
      if (rf) {
        clearTimeout(rf._t);
        rf.classList.add("show");
        noteOverlayOpen("revealFlash");
      }
    }
  }

  function playHandshake() {
    if (typeof playRealSfx === "function" && playRealSfx("handshake")) return;
    const ctx = getAudio();
    if (!ctx) return;
    try {
      const t = ctx.currentTime;
      [697, 941, 1209, 1800, 1400].forEach((hz, i) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = i > 2 ? "sawtooth" : "sine";
        o.frequency.setValueAtTime(hz, t + i * 0.07);
        g.gain.setValueAtTime(0.02, t + i * 0.07);
        g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.07 + 0.06);
        o.connect(g); g.connect(ctx.destination);
        o.start(t + i * 0.07); o.stop(t + i * 0.07 + 0.065);
      });
    } catch (e) {}
  }

  function setStatus(msg, cls = "") {
    const el = document.getElementById("statusMsg");
    el.textContent = msg;
    el.className = "foot-msg" + (cls ? " " + cls : "");
  }

  function addClip(id, src, text) {
    const duplicate = state.clips.findIndex(c => c.id === id ||
      (id.startsWith("sel_") && c.id.startsWith("sel_") && c.src === src && c.text === text));
    if (duplicate >= 0) {
      openDoc("dossier");
      const saved = document.querySelectorAll("#paneABody .buf-clip")[duplicate];
      saved?.scrollIntoView({block:"center"});
      saved?.classList.add("clip-flash");
      setStatus("已定位手记中的原摘录。");
      return;
    }
    state.clips.push({ id, src, text });
    tone("ok"); saveState();
    document.getElementById("clipCount").textContent = String(state.clips.length);
    const origin = {acc:"js07", elev:"js10", pwr:"js11", led:"ledger", cam:"js12", cctv:"cctv17"}[id.split("_")[0]] || src.toLowerCase();
    for (const pane of deskPanes) {
      if (pane.dataset.currentDoc === "dossier") renderDossier(pane);
      if (id.startsWith("pwr_")) pane.updatePower?.();
      if (origin && pane.dataset.currentDoc !== origin) continue;
      const mark = pane.querySelector(".ascii-row.sel") || pane.querySelector(".ascii-action");
      if (mark && pane.clientHeight && pane.dataset.currentDoc !== "dossier") {
        mark.classList.add("clip-flash");
        if (/^(acc|elev|pwr)_/.test(id) && mark.classList.contains("ascii-row")) mark.classList.add("clipped");
        setTimeout(() => mark.classList.remove("clip-flash"), 720);
      }
    }
    setStatus("已记入 DRAFT_1121.TXT。", "ok");
  }

  function hasKeyPwrClip() {
    return state.clips.some((c) => c.id === "pwr_4" || c.id === "pwr_5");
  }
