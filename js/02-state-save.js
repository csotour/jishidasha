"use strict";

  /* =========================================================
     STATE
     ========================================================= */
  const DEFAULT_STATE = {
    paneA: "js04",
    paneB: "js01",
    splitOpen: true,
    reading: {},
    appendixOpen: false,
    timeReviewOpen: false,
    wireReviewOpen: false,
    diagramZoom: false,
    _pickerOpen: "",
    unlocked: {
      eastSynced: false,
      mounted12M: false,
      act1Sealed: false,
      act2Verified: false,
      act2Sealed: false,
      b2Solved: false,
      act3Sealed: false,
      timelineVerified: false,
      wireVerified: false
    },
    timelineKst: { c1: "", c2: "", c3: "", c4: "", c5: "", c6: "" },
    timelineCrew: "",
    timelineErr: "",
    wireCitations: { equity: "", murder17f: "", lockdownB2: "" },
    wireErr: "",
    eastDraftOffset: 0,
    accSelIdx: 0,
    elevSelIdx: 0,
    pwrSelIdx: 1,
    bpFocus: "12F",
    proofVersion: 2,
    pressOrder: "",
    signatory: "",
    shareRight: "",
    callProof: "",
    liftProof: "",
    cctvFrame: 1,
    cctvGain: false,
    plcCmd: "",
    plcAwaiting: false,
    plcFloor: "",
    plcErr: "",
    ledgerSelIdx: 0,
    ledgerTags: {},
    ledgerOmitted: [],
    ledgerErr: "",
    ledgerAttempted: false,
    ledgerFirstTry: false,
    b2Name: "",
    b2Door: "",
    b2Code: "",
    b2LockTime: "",
    b2LockBy: "",
    b2Err: "",
    b2Attempts: 0,
    b2Fails: 0,
    timelineAttempts: 0,
    wireAttempts: 0,
    hintsUsed: 0,
    dispatchScope: null,     // null | "seo_only" | "full"
    dispatchFire: false,
    dispatchWire: false,
    dispatchErr: "",
    ending: null,            // null | "A" | "B" | "C"
    endingLines: null,       // { l1: bool, l2: bool } snapshot at execution
    achievedEndings: { A: false, B: false, C: false },
    bootSeen: false,
    boardCards: [],
    boardLinks: [],
    boardLinkDraft: null,
    boardMode: "drag",
    boardEditLinkId: null,
    seen: { js04: true, js01: true },
    recentDocs: ["js04"], starDocs: [],
    largeFont: false,
    eyeCare: false,
    humOn: false,
    strictMode: false,
    usedAssistInRun: false,
    maintFound: false,
    clips: [],
    penNotes: PenNotes.read(),
    conclusionText: "",
    conclusionAct2: "",
    conclusionAct3: "",
    seal1DeathTime: "",
    seal1SwipeTime: "",
    seal2Amount: "",
    seal2Platform: "",
    seal3Sender: "",
    seal3Door: "",
    sealErr1: "",
    sealErr2: "",
    sealErr3: "",
    findQuery: "",
    findHits: null,
    soundOn: true,
    crtOn: true
  };

  // Both the live form and a restored draft use the same command grammar.
  function plcTarget(command) {
    const parts = normWide(command).replace(/[<>【】\[\]「」]/g, " ").trim().split(/\s+/);
    if (parts.length !== 2) return "";
    const isCard = v => /^JS-?0412$/.test(v);
    return isCard(parts[0]) ? parts[1] : isCard(parts[1]) ? parts[0] : "";
  }
  function plcMeasurement(target) {
    // A prompt acknowledges the format only. Validate the measurement and floor together.
    return target !== "12M" && /^(?:\d{1,2}(?:\.\d{1,2})?[RM]|\d{1,2}\.\d{1,2})$/.test(target);
  }

  // Limits apply to new entries. An older, longer notebook must remain readable.
  const NOTE_LIMITS = { cards: 36, links: 60, cardText: 360, chapter: 600 };
  const BOARD_ROW = 248; // Includes touch-sized controls and a wrapped source title.
  function boardSlot(index) {
    return { x: 32 + (index % 4) * 235, y: 28 + Math.floor(index / 4) * BOARD_ROW };
  }
  function freeBoardSlot(cards) {
    for (let i = 0; ; i++) {
      const pos = boardSlot(i);
      if (!cards.some(c => Math.abs(c.x - pos.x) < 220 && Math.abs(c.y - pos.y) < BOARD_ROW - 8)) return pos;
    }
  }

  // Dispatch compares minutes. Only discard seconds after validating the entire time.
  function timelineMinute(value) {
    const time = normWide(typeof value === "string" ? value : "").replace(/\s+/g, "");
    const match = time.match(/^([01]?\d|2[0-3]):?([0-5]\d)(?::[0-5]\d)?$/);
    return match ? `${match[1].padStart(2, "0")}:${match[2]}` : "";
  }

  function hydrate(raw, { importing = false } = {}) {
    const p = raw && typeof raw === "object" ? raw : {};
    const s = JSON.parse(JSON.stringify(DEFAULT_STATE));
    s.penNotes = PenNotes.read(p.penNotes);
    const str = (v, fb = "", max = 200) => typeof v === "string" ? v.slice(0, max) : fb;
    // Optional presentation settings. No view flag participates in evidence validation.
    if (p.reading && typeof p.reading === "object") {
      for (const [key, value] of Object.entries(p.reading).slice(0, 100)) {
        if (/^doc_[a-zA-Z0-9_]{1,40}$/.test(key) && Number.isFinite(value) && value >= 0) {
          s.reading[key] = Math.min(100000, Math.round(value));
        }
      }
    }
    for (const key of ["appendixOpen", "timeReviewOpen", "wireReviewOpen", "diagramZoom"]) s[key] = p[key] === true;
    if (["wc:equity", "wc:murder17f", "wc:lockdownB2"].includes(p._pickerOpen)) s._pickerOpen = p._pickerOpen;
    s.paneA = str(p.paneA, "js04", 32);
    s.paneB = p.paneB ? str(p.paneB, "js01", 32) : null;
    s.splitOpen = p.splitOpen === undefined ? true : !!p.splitOpen;
    if (p.unlocked && typeof p.unlocked === "object") {
      Object.keys(s.unlocked).forEach((k) => { s.unlocked[k] = !!p.unlocked[k]; });
    }
    s.eastDraftOffset = Number.isFinite(p.eastDraftOffset) ? Math.max(-20, Math.min(20, Math.round(p.eastDraftOffset))) : 0;
    if (s.unlocked.eastSynced) s.eastDraftOffset = 11;
    // Missing fields in early saves and damaged local cursors use the defaults.
    // An explicit import with an invalid cursor must leave the current file intact.
    for (const [key, length] of Object.entries({
      accSelIdx: ACCESS_ROWS.length, elevSelIdx: ELEV_ROWS.length,
      pwrSelIdx: PWR_ROWS.length, ledgerSelIdx: LEDGER_ROWS.length, cctvFrame: 3
    })) {
      if (p[key] === undefined) continue;
      if (Number.isInteger(p[key]) && p[key] >= 0 && p[key] < length) s[key] = p[key];
      else if (importing) throw new Error("index");
    }
    s.bpFocus = BP_LAYERS.some((b) => b.id === p.bpFocus) ? p.bpFocus : "12F";
    s.cctvGain = !!p.cctvGain;
    if (p.ledgerTags && typeof p.ledgerTags === "object") {
      LEDGER_ROWS.forEach((r) => {
        const v = p.ledgerTags[r.id];
        if (v === "BUILD" || v === "BRIBE" || v === "LEGIT") s.ledgerTags[r.id] = v;
      });
    }
    s.plcCmd = str(p.plcCmd, "", 80);
    s.plcAwaiting = p.plcAwaiting === true && s.unlocked.eastSynced && !s.unlocked.mounted12M && plcMeasurement(plcTarget(s.plcCmd));
    if (s.plcAwaiting) s.plcFloor = str(p.plcFloor, "", 16);
    s.ledgerOmitted = LEDGER_ROWS.filter(r => !s.ledgerTags[r.id] && Array.isArray(p.ledgerOmitted) && p.ledgerOmitted.includes(r.id)).map(r => r.id);
    s.b2Name = str(p.b2Name, "", 24);
    s.b2Door = str(p.b2Door, "", 16);
    s.b2Code = str(p.b2Code, "", 16);
    s.b2LockTime = str(p.b2LockTime, "", 24);
    s.b2LockBy = str(p.b2LockBy, "", 24);
    s.b2Err = str(p.b2Err, "", 400);
    if (p.timelineKst && typeof p.timelineKst === "object") {
      for (const key of Object.keys(s.timelineKst)) {
        const draft = p.timelineKst[key];
        s.timelineKst[key] = timelineMinute(draft) || (typeof draft === "string" && draft.length <= 8 ? draft : "");
      }
    } else if (p.timelineSlots && typeof p.timelineSlots === "object") {
      ["s1", "s2", "s3", "s4", "s5", "s6"].forEach((k, i) => {
        const legacy = { s1: "c1", s2: "c2", s3: "c3", s4: "c4", s5: "c5", s6: "c6" };
        if (p.timelineSlots[k] === legacy[k]) s.timelineKst[legacy[k]] = { c1: "21:36", c2: "21:44", c3: "21:54", c4: "21:56", c5: "22:09", c6: "22:15" }[legacy[k]];
      });
    }
    s.timelineCrew = p.timelineWho === "duo" ? "2" : (typeof p.timelineCrew === "string" ? p.timelineCrew.replace(/\D/g, "").slice(0, 2) : "");
    s.timelineErr = "";
    const validCites = ["raw_equity", "raw_pwr", "raw_session", "sum_ledger", "news_94", "acc_17f", "mag_b2", "note_draft"];
    if (p.wireCitations && typeof p.wireCitations === "object") {
      ["equity", "murder17f", "lockdownB2"].forEach((k) => {
        const v = p.wireCitations[k];
        s.wireCitations[k] = validCites.includes(v) ? v : "";
      });
    }
    s.wireErr = "";
    s.ledgerAttempted = !!p.ledgerAttempted || !!s.unlocked.act2Verified;
    s.ledgerFirstTry = !!p.ledgerFirstTry;
    s.b2Attempts = Number.isFinite(p.b2Attempts) ? Math.max(0, Math.min(99, Math.round(p.b2Attempts))) : 0;
    s.b2Fails = Number.isFinite(p.b2Fails) ? Math.max(0, Math.min(99, Math.round(p.b2Fails))) : 0;
    s.timelineAttempts = Number.isFinite(p.timelineAttempts) ? Math.max(0, Math.min(999, Math.round(p.timelineAttempts))) : 0;
    s.wireAttempts = Number.isFinite(p.wireAttempts) ? Math.max(0, Math.min(999, Math.round(p.wireAttempts))) : 0;
    s.hintsUsed = Number.isFinite(p.hintsUsed) ? Math.max(0, Math.min(99, Math.round(p.hintsUsed))) : 0;
    if (p.endingLines && typeof p.endingLines === "object") s.endingLines = { l1: !!p.endingLines.l1, l2: !!p.endingLines.l2 };
    s.dispatchScope = (p.dispatchScope === "seo_only" || p.dispatchScope === "full") ? p.dispatchScope : null;
    s.dispatchFire = !!p.dispatchFire;
    s.dispatchWire = !!p.dispatchWire;
    s.ending = (p.ending === "A" || p.ending === "B" || p.ending === "C") ? p.ending : null;
    if (p.achievedEndings && typeof p.achievedEndings === "object") {
      s.achievedEndings = { A: !!p.achievedEndings.A, B: !!p.achievedEndings.B, C: !!p.achievedEndings.C };
    }
    s.bootSeen = !!p.bootSeen;
    if (p.seen && typeof p.seen === "object") {
      Object.keys(p.seen).slice(0, 80).forEach((k) => { if (p.seen[k]) s.seen[str(k, "", 32)] = true; });
    }
    s.largeFont = !!p.largeFont;
    s.eyeCare = !!p.eyeCare;
    s.humOn = !!p.humOn;
    s.strictMode = !!p.strictMode;
    s.usedAssistInRun = !!p.usedAssistInRun;
    s.maintFound = !!p.maintFound;
    // The board limit must not truncate the notebook (including a sealed sample).
    s.clips = Array.isArray(p.clips)
      ? p.clips.filter((c) => c && typeof c.text === "string").map((c) => ({
          id: str(c.id, "", 40), src: str(c.src, "", 40), text: str(c.text, "", 180)
        }))
      : [];
    for (const key of ["conclusionText", "conclusionAct2", "conclusionAct3"]) {
      if (typeof p[key] === "string") s[key] = p[key];
    }
    s.seal1DeathTime = str(p.seal1DeathTime, "", 32);
    s.seal1SwipeTime = str(p.seal1SwipeTime, "", 32);
    s.seal2Amount = str(p.seal2Amount, "", 32);
    s.seal2Platform = str(p.seal2Platform, "", 64);
    s.seal3Sender = str(p.seal3Sender, "", 32);
    s.seal3Door = str(p.seal3Door, "", 32);
    s.sealErr1 = str(p.sealErr1, "", 240);
    s.sealErr2 = str(p.sealErr2, "", 240);
    s.sealErr3 = str(p.sealErr3, "", 240);
    if (Array.isArray(p.boardCards)) {
      s.boardCards = p.boardCards.filter(c => c && typeof c === "object").map((c, idx) => ({
        id: str(c.id, "bc_" + idx, 32),
        docId: str(c.docId, "", 32),
        title: str(c.title, "未命名线索", 64),
        src: str(c.src, "现场笔记", 64),
        note: typeof c.note === "string" ? c.note : "",
        status: (c.status === "conflict" || c.status === "verified") ? c.status : "open",
        x: Math.max(8, Math.min(880, Number(c.x) || boardSlot(idx).x)),
        y: Math.max(8, Math.min(1000000, Number(c.y) || boardSlot(idx).y))
      }));
      // Space out auto-placed rows for touch controls. Earlier builds also
      // clamped every row after the fourth to y=540, masking those notes.
      if (p.proofVersion === undefined || p.proofVersion === 1) {
        s.boardCards.forEach((c, i) => {
          const x = c.docId ? 24 : 32, y = c.docId ? 22 : 28;
          if (c.x === x + (i % 4) * 235 && c.y === y + Math.floor(i / 4) * 162) {
            c.y = boardSlot(i).y;
          } else if (c.y === 540 && i >= 16) {
            Object.assign(c, boardSlot(i));
          }
        });
      }
    }
    if (Array.isArray(p.boardLinks)) {
      s.boardLinks = p.boardLinks.filter(l => l && typeof l === "object").map((l, idx) => ({
        id: str(l.id, "bl_" + idx, 32),
        from: str(l.from, "", 32),
        to: str(l.to, "", 32),
        kind: l.kind === "conflict" ? "conflict" : "support",
        label: str(l.label, "关联", 32)
      })).filter((l) => l.from && l.to && l.from !== l.to);
    }
    const cardIds = new Set();
    s.boardCards.forEach((c, i) => {
      if (cardIds.has(c.id)) c.id = `bc_${i}_${Date.now().toString(36)}`;
      cardIds.add(c.id);
    });
    s.boardLinks = s.boardLinks.filter((l) => cardIds.has(l.from) && cardIds.has(l.to));
    const linkIds = new Set();
    s.boardLinks.forEach((l, i) => {
      if (linkIds.has(l.id)) l.id = `bl_${i}_${Date.now().toString(36)}`;
      linkIds.add(l.id);
    });
    s.soundOn = p.soundOn === undefined ? true : !!p.soundOn;
    s.crtOn = p.crtOn === undefined ? true : !!p.crtOn;
    // A previously stamped desk keeps its approval. Never infer an answer from a draft.
    const old = p.proofVersion === undefined;
    for (const [key, answer] of Object.entries(REVIEW_KEYS)) {
      const approved = key === "pressOrder" ? s.unlocked.act1Sealed :
        ["signatory", "shareRight"].includes(key) ? s.unlocked.act2Sealed : s.unlocked.timelineVerified;
      s[key] = old && approved ? answer : str(p[key], "", 32);
    }
    const readIds = ids => [...new Set((Array.isArray(ids) ? ids : []).filter(id =>
      typeof id === "string" && Object.hasOwn(s.seen, id) && s.seen[id]))];
    s.starDocs = readIds(p.starDocs);
    s.recentDocs = readIds(p.recentDocs || [s.paneA, s.paneB]).slice(0, 9);
    if (old && !s.unlocked.mounted12M && !s.seen.js09) s.bpFocus = "12F";
    for (const id of [s.paneA, s.paneB]) {
      if (["js02", "js_press", "js_memo"].includes(id)) s.seen[id] = true;
    }
    convergeUnlocks(s, old && p.ledgerTags === undefined, old || p.proofVersion === 1);
    if (s.unlocked.eastSynced) carrySwipe(s);
    if (s.unlocked.act2Verified) carryLedger(s);
    if (s.ending) s.achievedEndings[s.ending] = true;
    return s;
  }

  // Previous B2 forms displayed both names. Accept that exact pair, never substrings.
  function keeperNameOk(value) {
    const name = normWide(value).replace(/\s+/g, "").replace(/（/g, "(").replace(/）/g, ")");
    return ["崔恩贞", "郑秀妍", "崔恩贞(郑秀妍)", "郑秀妍(崔恩贞)"].includes(name);
  }

  /* Enforce canonical unlock DAG so crafted/imported saves cannot skip clock sync or Act 1 */
  function validSealFields(s) {
    const clean = value => normWide(value || "").replace(/\s+/g, "");
    return {
      seal1DeathTime: /^21:?42(?::00)?$/.test(clean(s.seal1DeathTime).replace(/KST$/, "")),
      seal1SwipeTime: /^21:?56(?::00)?$/.test(clean(s.seal1SwipeTime).replace(/KST$/, "")),
      seal2Amount: /^12(?:\.0{1,2})?$/.test(clean(s.seal2Amount).replace(/亿韩元|亿元|亿$/, "")),
      seal2Platform: /^LIGHTHOUSE-?HK(?:HOLDINGLTD\.?)?$/.test(clean(s.seal2Platform)),
      seal3Sender: keeperNameOk(s.seal3Sender),
      seal3Door: ["204","B2-204","B2204"].includes(clean(s.seal3Door))
    };
  }
  function hasAct1SealKeys(s) {
    const v = validSealFields(s);
    return v.seal1DeathTime && v.seal1SwipeTime;
  }
  function hasAct2SealKeys(s) {
    const v = validSealFields(s);
    return v.seal2Amount && v.seal2Platform;
  }
  function hasAct3SealKeys(s) {
    const v = validSealFields(s);
    return v.seal3Sender && v.seal3Door;
  }

  function checkRescue(s) {
    const clean = value => normWide(value).replace(/\s+/g, "");
    const dr = clean(s.b2Door);
    return {
      okLockTime: /^0?2:?41(?::00)?(?:KST)?$/.test(clean(s.b2LockTime)),
      okLockBy: clean(s.b2LockBy) === "徐明泽",
      okName: keeperNameOk(s.b2Name),
      okDoor: ["204", "B2-204", "B2204"].includes(dr),
      okCode: clean(s.b2Code) === "204248"
    };
  }

  function carryRescue(s) {
    s.seal3Sender = s.b2Name.trim();
    s.seal3Door = s.b2Door.trim();
  }

  const REVIEW_KEYS = {
    pressOrder: "print108", signatory: "具泰成", shareRight: "div15",
    callProof: "voice", liftProof: "hold"
  };
  function pressOk(s) { return s.pressOrder === REVIEW_KEYS.pressOrder; }
  function interestOk(s) {
    return s.signatory.replace(/\s/g, "") === REVIEW_KEYS.signatory && s.shareRight === REVIEW_KEYS.shareRight;
  }
  function presenceOk(s) { return s.callProof === REVIEW_KEYS.callProof && s.liftProof === REVIEW_KEYS.liftProof; }
  function carrySwipe(s) {
    const row = ACCESS_ROWS.find(r => r.loc === "EAST-17F-LIGHTHOUSE");
    if (!s.seal1SwipeTime) s.seal1SwipeTime = shiftTime(row.slow, 11).slice(0, 5);
  }
  function ledgerBalanced(s) {
    return LEDGER_ROWS.every(r => (s.ledgerTags[r.id] || "NONE") === r.truth);
  }
  function carryLedger(s) {
    if (!s.seal2Amount) s.seal2Amount = "12.00";
    if (!s.seal2Platform) s.seal2Platform = "LIGHTHOUSE-HK";
  }

  // Use the same dispatch rules for signing, loading and displaying a receipt.
  function dispatchResult(s) {
    const u = s.unlocked;
    const publicWire = s.dispatchScope === "full" && s.dispatchWire;
    if (!u.act3Sealed || !s.dispatchScope || (publicWire && !(u.act2Verified && u.timelineVerified && u.wireVerified))) {
      return { l1: false, l2: false, ending: null };
    }
    const l1 = publicWire;
    const l2 = u.b2Solved && s.dispatchFire;
    return { l1, l2, ending: l1 ? (l2 ? "C" : "B") : (l2 ? "A" : null) };
  }

  function convergeUnlocks(s, compactLedger = false, legacyTimes = false) {
    const u = s.unlocked;
    const keyPwr = s.clips.some((c) => c && (c.id === "pwr_4" || c.id === "pwr_5"));
    if (!u.eastSynced) u.mounted12M = false;
    if (!(u.eastSynced && u.mounted12M && keyPwr && hasAct1SealKeys(s) && pressOk(s))) u.act1Sealed = false;
    // Only pre-versioned compact saves omitted the entire breakdown. Rebuild it
    // once for an approved ledger so subsequent loads need no verification bypass.
    if (compactLedger && u.act1Sealed && u.act2Verified && !s.ledgerOmitted.length) {
      for (const row of LEDGER_ROWS) {
        if (row.truth !== "NONE") s.ledgerTags[row.id] = row.truth;
      }
    }
    if (!u.act1Sealed || !ledgerBalanced(s)) u.act2Verified = false;
    if (!(u.act1Sealed && u.act2Verified && hasAct2SealKeys(s) && interestOk(s))) u.act2Sealed = false;
    if (!u.act2Sealed || !Object.values(checkRescue(s)).every(Boolean)) u.b2Solved = false;
    if (u.b2Solved && !s.seal3Sender && !s.seal3Door) carryRescue(s);
    if (!(u.act2Sealed && u.b2Solved && hasAct3SealKeys(s))) u.act3Sealed = false;
    const tlAns = { c1: "21:36", c2: "21:44", c3: "21:54", c4: "21:56", c5: "22:18", c6: "22:18" };
    const tlLegacy = { c1: "21:36", c2: "21:44", c3: "21:54", c4: "21:56", c5: "22:09", c6: "22:15" };
    // The last two records changed after v3.6.2. Carry a valid stamp forward,
    // leaving unfinished answers alone, even when they happen to match the old key.
    if (legacyTimes && u.act3Sealed && u.timelineVerified && presenceOk(s) && s.timelineCrew === "2" &&
        Object.keys(tlLegacy).every(k => s.timelineKst[k] === tlLegacy[k])) {
      s.timelineKst = tlAns;
    }
    const tlOk = Object.keys(tlAns).every(k => s.timelineKst[k] === tlAns[k]) && s.timelineCrew === "2";
    const wcOk = s.wireCitations.equity === "raw_equity" && s.wireCitations.murder17f === "raw_pwr" && s.wireCitations.lockdownB2 === "raw_session";
    if (!u.act3Sealed || !tlOk || !presenceOk(s)) u.timelineVerified = false;
    if (!u.act3Sealed || !wcOk) u.wireVerified = false;
    if (!u.act2Verified) s.ledgerFirstTry = false;
    const result = dispatchResult(s);
    if (s.ending !== result.ending || (s.endingLines &&
        (s.endingLines.l1 !== result.l1 || s.endingLines.l2 !== result.l2))) s.ending = null;
    // A valid selection alone must never sign a draft.
    s.endingLines = s.ending ? { l1: result.l1, l2: result.l2 } : null;
    if (!u.act3Sealed) {
      s.dispatchScope = null;
      s.dispatchFire = false;
      s.dispatchWire = false;
      s.dispatchErr = "";
      s.ending = null;
      s.endingLines = null;
      if (s.paneA === "dispatch" || s.paneA === "endingView") s.paneA = "js04";
    }
    if (s.paneA === "endingView" && !s.ending) s.paneA = "dispatch";
    if (s.paneB === "dispatch" && !u.act3Sealed) s.paneB = null;
  }

  /* Detect Part 1 (《五海旧案》) or Part 3 (《归海零点》) save codes */
  function hasForeignPartMarkers(obj) {
    if (!obj || typeof obj !== "object") return false;
    if ("wuhai_part1" in obj || "vaultInput" in obj || "summaryForm" in obj || "vault2Input" in obj || "finalForm" in obj) return true;
    if ("guihai" in obj || "interlockSlots" in obj || "briefcaseChecks" in obj || "collectedTokens" in obj || "odontogramPicked" in obj) return true;
    if (obj.unlocked && typeof obj.unlocked === "object") {
      const p1Keys = ["oh033", "contraLeeCall", "contraZheng", "contraZhengCar", "act3Clear", "finalVault", "sideYin", "easterBobby"];
      if (p1Keys.some((k) => k in obj.unlocked)) return true;
    }
    return false;
  }

  function loadEndingArchive() {
    try {
      const raw = localStorage.getItem(ENDING_ARCHIVE_KEY);
      if (!raw) return { A: false, B: false, C: false, notes: {} };
      const p = JSON.parse(raw);
      const notes = {};
      if (p && p.notes && typeof p.notes === "object") {
        PART2_AUDIT_NOTES.forEach((n) => { if (p.notes[n.id]) notes[n.id] = true; });
      }
      return { A: !!(p && p.A), B: !!(p && p.B), C: !!(p && p.C), notes };
    } catch (e) { return { A: false, B: false, C: false, notes: {} }; }
  }

  function persistEndingArchive(ae) {
    const cur = loadEndingArchive();
    const merged = {
      A: !!(cur.A || (ae && ae.A)),
      B: !!(cur.B || (ae && ae.B)),
      C: !!(cur.C || (ae && ae.C)),
      notes: cur.notes
    };
    try { localStorage.setItem(ENDING_ARCHIVE_KEY, JSON.stringify(merged)); } catch (e) {}
    return { A: merged.A, B: merged.B, C: merged.C };
  }

  let auditHighlightTimer = null;
  function recordPart2Note(noteId) {
    if (!mayWriteSave()) return;
    try {
      const cur = loadEndingArchive();
      const isNew = Boolean(noteId && PART2_AUDIT_NOTES.some((n) => n.id === noteId) && !cur.notes[noteId]);
      if (noteId && PART2_AUDIT_NOTES.some((n) => n.id === noteId)) cur.notes[noteId] = true;
      localStorage.setItem(ENDING_ARCHIVE_KEY, JSON.stringify(cur));
      if (isNew) {
        const def = PART2_AUDIT_NOTES.find((n) => n.id === noteId);
        if (document.getElementById("auditModal")?.classList.contains("open")) {
          renderPart2Audit();
        } else {
          setStatus(`核查台账已更新：新增留档《${def.title}》。`, "ok");
          const btn = document.getElementById("btnAudit");
          if (btn) {
            btn.style.outline = "2px solid #e2b04a";
            clearTimeout(auditHighlightTimer);
            auditHighlightTimer = setTimeout(() => { btn.style.outline = ""; }, 2600);
          }
        }
      }
    } catch (e) {}
  }

  function renderPart2Audit() {
    const box = document.getElementById("auditBody");
    if (!box) return;
    const arch = loadEndingArchive();
    const endCnt = ["A", "B", "C"].filter((k) => arch[k]).length;
    const noteCnt = PART2_AUDIT_NOTES.filter((n) => arch.notes[n.id]).length;
    const full = endCnt === 3 && noteCnt === PART2_AUDIT_NOTES.length;
    const anyEnd = endCnt > 0;
    const canRevealNote = (n) => {
      if (arch.notes[n.id] || anyEnd || !n.revealGate) return true;
      return !!(state && state.unlocked && state.unlocked[n.revealGate]);
    };
    box.innerHTML = `
      <div style="border:1px dashed #6b5a35; background:#f5f1e6; padding:8px 10px; font-size:12px; line-height:1.65; margin-bottom:10px;">
        <strong>归档核查口径：</strong>
        结局印章 ${endCnt} / 3 ｜ 核查留档已录 ${noteCnt} / ${PART2_AUDIT_NOTES.length} 项。
        ${full ? '<strong style="color:#1b6e2d;">✓ 已达《完整归档》。</strong>' : "集齐三枚结局印章与全部核查留档，即达《完整归档》。"}
      </div>
      <div style="font-weight:700; margin-bottom:6px;">一、06:00 终审结局印章</div>
      <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:12px;">
        ${[["A", "《替罪羊的坠落》"], ["B", "《烧毁的 12M》"], ["C", "《海面天亮》"]].map(([k, t]) => `
          <div style="flex:1; min-width:140px; padding:6px 8px; border:1px solid ${arch[k] ? "#2d6b43" : "#b5afa0"}; background:${arch[k] ? "#e7f3ea" : "#efece2"}; font-size:12px;">
            <strong>结局 ${k} ${arch[k] ? t : "《未归档》"}</strong>
          </div>`).join("")}
      </div>
      <div style="font-weight:700; margin-bottom:6px;">二、核查留档（已录条目长期封存）</div>
      <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(210px,1fr)); gap:6px;">
        ${PART2_AUDIT_NOTES.map((n) => {
          const on = !!arch.notes[n.id];
          const revealed = canRevealNote(n);
          const titleTxt = revealed ? n.title : "［尚未解开的留档］";
          const descTxt = revealed ? n.desc : (n.maskDesc || "推进调查后自动显现核查条件。");
          return `<div style="padding:6px 8px; border:1px solid ${on ? "#2d6b43" : "#b5afa0"}; background:${on ? "#e7f3ea" : "#efece2"}; font-size:12px;">
            <strong>${on ? "[已录]" : "[未录]"} ${esc(titleTxt)}</strong>
            <div style="font-size:11.5px; color:#555; margin-top:2px;">${esc(descTxt)}</div>
          </div>`;
        }).join("")}
      </div>
    `;
  }

  let lastSaved = null;
  function loadState() {
    const arch = loadEndingArchive();
    try {
      const r = lastSaved = localStorage.getItem(STORAGE_KEY);
      const s = r ? hydrate(JSON.parse(r)) : JSON.parse(JSON.stringify(DEFAULT_STATE));
      s.achievedEndings = { A: !!(s.achievedEndings.A || arch.A), B: !!(s.achievedEndings.B || arch.B), C: !!(s.achievedEndings.C || arch.C) };
      return s;
    } catch (e) {
      const s = JSON.parse(JSON.stringify(DEFAULT_STATE));
      s.achievedEndings = arch;
      return s;
    }
  }
  let state = loadState();
  const navHist = [state.paneA || "js04"];
  let navPos = 0;
  let _saveStateTimer = null;
  let localSaveIssue = "";
  function showSaveIssue(kind) {
    if (kind === localSaveIssue) return;
    localSaveIssue = kind;
    const btn = document.getElementById("btnSave");
    const warn = document.getElementById("localSaveAlert");
    const message = kind === "conflict"
      ? "另一页已更新进度，本页暂停写入。请先复制上方记录串，再载入本机最新进度。"
      : "本地存储写入失败，请在离开前复制上方记录串备份。";
    btn.textContent = kind ? "[未保存]" : "[存档]";
    btn.title = kind ? message : "备份和读取";
    btn.style.color = kind ? "#9b1000" : "";
    btn.setAttribute("aria-live","polite");
    warn.hidden = !kind;
    warn.querySelector("span").textContent = kind ? message : "";
    document.getElementById("reloadLatest").hidden = kind !== "conflict";
    if (kind) setStatus(kind === "conflict" ? "另一页已更新。点「未保存」备份本页或载入最新进度。" : "本地写入失败。点「未保存」复制记录串备份。", "err");
  }
  // Compare the exact snapshot loaded or written by this page, including after a reset.
  function mayWriteSave() {
    try {
      if (localStorage.getItem(STORAGE_KEY) === lastSaved) return true;
      showSaveIssue("conflict");
    } catch (_) { showSaveIssue("storage"); }
    return false;
  }
  window.addEventListener("storage", e => {
    if (e.key === STORAGE_KEY || e.key === null) mayWriteSave();
  });
  document.getElementById("reloadLatest").onclick = () => {
    if (!window.confirm("将放弃本页未保存的变化，载入本机最新进度。已备份需要的记录吗？")) return;
    cancelPendingSave();
    location.reload();
  };
  function cancelPendingSave() {
    if (_saveStateTimer) { clearTimeout(_saveStateTimer); _saveStateTimer = null; }
  }
  function saveState() {
    cancelPendingSave();
    if (!mayWriteSave()) return false;
    try {
      const record = JSON.stringify(state);
      if (record !== lastSaved) localStorage.setItem(STORAGE_KEY, record);
      lastSaved = record;
      showSaveIssue("");
    } catch (e) { showSaveIssue("storage"); return false; }
    if (state && state.achievedEndings && (state.achievedEndings.A || state.achievedEndings.B || state.achievedEndings.C)) {
      state.achievedEndings = persistEndingArchive(state.achievedEndings);
    }
    return true;
  }
  function flushPendingSave() {
    if (!_saveStateTimer) return;
    saveState();
  }
  function saveStateDebounced() {
    if (_saveStateTimer) clearTimeout(_saveStateTimer);
    _saveStateTimer = setTimeout(flushPendingSave, 280);
  }
  window.addEventListener("pagehide", flushPendingSave);
