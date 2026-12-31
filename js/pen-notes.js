"use strict";

// Plain text is the only player content persisted. Each UTF-16 offset (the
// textarea selection unit) carries two bits: bold and red, never markup.
const PenNotes = (() => {
  const limit = 8000;
  function read(raw) {
    const text = typeof raw?.text === "string" ? raw.text.replace(/\r\n?/g, "\n").slice(0, limit) : "";
    const ink = typeof raw?.ink === "string" ? raw.ink.slice(0, text.length).replace(/[^0-3]/g, "0") : "";
    return { text, ink: ink.replace(/0+$/, "") };
  }

  const positions = new WeakMap();
  function open(note, save) {
    if (document.querySelector(".pen-pad")) return;
    const pad = document.createElement("dialog");
    pad.className = "pen-pad";
    pad.setAttribute("aria-label", "个人随手记");
    pad.innerHTML = `
      <div class="pen-head"><strong>随手记</strong><button data-case-index>查卷</button><button data-back>返回</button></div>
      <div class="pen-tools">
        <button data-bit="1" title="加粗或取消加粗 (Ctrl+B / ⌘B)">加粗</button>
        <button data-bit="2">红笔</button><button data-bit="0">清除标注</button>
        <button data-undo>撤销</button><button data-redo>重做</button>
      </div>
      <div class="pen-sheet"><div aria-hidden="true"></div>
        <textarea autofocus spellcheck="false" aria-label="个人笔记" placeholder="写下自己的推理。随手记可一直续写，不参与判定。"></textarea>
      </div>
      <div class="pen-foot"><span role="status"></span><span data-count></span></div>`;
    const find = selector => pad.querySelector(selector);
    const field = find("textarea"), mirror = find(".pen-sheet div"), status = find("[role=status]");
    const undo = [], redo = [];
    const marks = [...pad.querySelectorAll("[data-bit]")];
    let pending, before, composing = false;
    field.maxLength = limit;
    field.value = note.text;

    function flush() {
      if (!pending) return;
      clearTimeout(pending);
      pending = null;
      status.textContent = save() ? "已保存 · 选中文字可标注" : "未保存，请先复制笔记备份";
    }
    function sync() {
      mirror.style.width = field.clientWidth + "px";
      mirror.style.transform = "translate(" + -field.scrollLeft + "px," + -field.scrollTop + "px)";
    }
    function selection() {
      const start = field.selectionStart, end = field.selectionEnd;
      for (const b of marks) {
        const bit = Number(b.dataset.bit);
        b.disabled = start === end;
        if (bit) b.setAttribute("aria-pressed", String(start < end && end <= note.ink.length &&
          [...note.ink.slice(start, end)].every(v => Number(v) & bit)));
      }
    }
    function draw(dirty = true) {
      // A transparent native editor keeps selection, IME and mobile handles.
      // Paint only when needed, grouping adjacent characters of equal style.
      mirror.replaceChildren();
      if (note.ink && !composing) {
        const ink = note.ink.padEnd(note.text.length, "0");
        for (let i = 0, j; i < ink.length; i = j) {
          j = i + 1;
          while (ink[j] === ink[i]) j++;
          const run = document.createElement("span");
          run.className = "ink-" + ink[i];
          run.textContent = note.text.slice(i, j);
          mirror.append(run);
        }
        sync();
      }
      find("[data-count]").textContent = note.text.length + " / " + limit;
      find("[data-undo]").disabled = !undo.length;
      find("[data-redo]").disabled = !redo.length;
      selection();
      if (dirty) {
        clearTimeout(pending);
        status.textContent = "保存中…";
        pending = setTimeout(flush, 300);
      }
    }
    function snapshot() {
      return { ...note, start: field.selectionStart, end: field.selectionEnd, top: field.scrollTop };
    }
    function remember(old) {
      redo.length = 0;
      undo.push(old);
      if (undo.length > 80) undo.shift();
    }
    function restore(from, to) {
      if (composing || !from.length) return;
      to.push(snapshot());
      const old = from.pop();
      note.text = field.value = old.text;
      note.ink = old.ink;
      field.focus({ preventScroll: true });
      field.setSelectionRange(old.start, old.end);
      field.scrollTop = old.top;
      draw();
    }
    function mark(bit) {
      const old = snapshot();
      if (composing || old.start === old.end) return;
      const ink = old.ink.padEnd(old.text.length, "0");
      const range = [...ink.slice(old.start, old.end)].map(Number);
      const clear = range.every(n => n & bit);
      const next = range.map(n => !bit ? 0 : clear ? n & ~bit : n | bit).join("");
      note.ink = (ink.slice(0, old.start) + next + ink.slice(old.end)).replace(/0+$/, "");
      if (note.ink === old.ink) return;
      remember(old);
      draw();
    }
    // Bound the common prefix and suffix by the original selection. Without
    // this, editing repeated numbers could silently move ink to another digit.
    function edit(old) {
      const text = field.value;
      if (text === old.text) return;
      let left = 0, tail = 0;
      const cursor = field.selectionStart;
      while (left < Math.min(old.start, cursor) && old.text[left] === text[left]) left++;
      while (tail < Math.min(old.text.length - old.end, text.length - cursor) &&
        old.text[old.text.length - tail - 1] === text[text.length - tail - 1]) tail++;
      const ink = old.ink.padEnd(old.text.length, "0");
      const right = old.text.length - tail;
      const style = left && ink[left - 1] === ink[right] ? ink[left - 1] : "0";
      note.ink = (ink.slice(0, left) + style.repeat(text.length - tail - left) + ink.slice(right)).replace(/0+$/, "");
      note.text = text;
      remember(old);
      draw();
    }

    field.onbeforeinput = e => {
      if (composing) return;
      if (e.inputType === "historyUndo" || e.inputType === "historyRedo") {
        e.preventDefault();
        if (e.inputType === "historyUndo") restore(undo, redo);
        else restore(redo, undo);
      } else before = snapshot();
    };
    field.oninput = () => {
      if (composing) return;
      edit(before || { ...snapshot(), start: note.text.length, end: 0 });
      before = null;
    };
    field.addEventListener("compositionstart", () => {
      composing = true;
      before = snapshot();
      draw(false);
    });
    field.addEventListener("compositionend", () => {
      composing = false;
      field.oninput();
      draw(false);
    });
    field.onpaste = e => {
      const pasted = e.clipboardData?.getData("text/plain") || "";
      if (field.value.length - (field.selectionEnd - field.selectionStart) + pasted.replace(/\r\n?/g, "\n").length > limit) {
        e.preventDefault();
        status.textContent = "超出字数上限，未粘贴";
      }
    };
    field.onscroll = sync;
    field.onselect = field.onkeyup = field.onpointerup = field.onselectionchange = selection;
    // Do not dismiss a touch selection when using the ink buttons.
    find(".pen-tools").onpointerdown = e => e.preventDefault();
    find("[data-case-index]").onmousedown = e => e.preventDefault();
    for (const b of marks) b.onclick = () => mark(Number(b.dataset.bit));
    find("[data-undo]").onclick = () => restore(undo, redo);
    find("[data-redo]").onclick = () => restore(redo, undo);
    // Once the dialog is hidden its scrollTop is already zero.
    function rememberPosition() {
      positions.set(note, { start: field.selectionStart, end: field.selectionEnd, top: field.scrollTop });
    }
    pad.oncancel = rememberPosition;
    find("[data-back]").onclick = () => { rememberPosition(); pad.close(); };
    pad.onkeydown = e => {
      e.stopPropagation();
      if (e.isComposing || !(e.ctrlKey || e.metaKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      if (!["b","z","y"].includes(key)) return;
      e.preventDefault();
      if (key === "b") mark(1);
      else if (key === "y" || e.shiftKey) restore(redo, undo);
      else restore(undo, redo);
    };

    const view = window.visualViewport || window;
    function fit() {
      const h = view.height || window.innerHeight;
      const height = Math.min(620, h - 12);
      pad.style.height = height + "px";
      pad.style.top = ((view.offsetTop || 0) + (h - height) / 2) + "px";
      sync();
    }
    view.addEventListener("resize", fit);
    view.addEventListener("scroll", fit);
    const onHide = () => { if (document.hidden) flush(); };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", flush);
    pad.addEventListener("close", () => {
      flush();
      view.removeEventListener("resize", fit);
      view.removeEventListener("scroll", fit);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", flush);
      pad.remove();
    }, { once: true });
    document.body.append(pad);
    fit();
    pad.showModal();
    const pos = positions.get(note);
    field.setSelectionRange(pos?.start ?? note.text.length, pos?.end ?? note.text.length);
    field.scrollTop = pos?.top ?? field.scrollHeight;
    status.textContent = "选中文字可标注 · 自动保存";
    draw(false);
  }
  return { read, open };
})();
