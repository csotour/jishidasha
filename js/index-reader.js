"use strict";

// This reader has no routing or puzzle controls. Only the host supplies visible records.
function openEvidenceIndex({ records, people, recent, stars, persist, review, heading }) {
  const dialog = document.createElement("dialog");
  dialog.className = "case-index";
  dialog.setAttribute("aria-label", "已阅证物索引");
  dialog.innerHTML = `
    <header><strong>已阅证物</strong><small></small><button type="button" autofocus>返回现场</button></header>
    <section>
      <nav><button data-view="all">全部</button><button data-view="recent">最近看过</button>
        <button data-view="star">★ 收藏</button><button data-clear>重置筛选</button></nav>
      <input type="search" aria-label="搜索已阅材料" placeholder="搜名称、编号或原文" autocomplete="off">
      <div class="ci-filters"><select aria-label="章节"></select><select aria-label="人物"></select><select aria-label="类型"></select></div>
      <small role="status"></small>
      <div class="ci-list"></div>
    </section>
    <section hidden>
      <nav><button data-back>‹ 回列表</button><button data-star></button><small>只读核对</small></nav>
      <div class="ci-page" tabindex="0"></div>
    </section>`;
  const $ = s => dialog.querySelector(s);
  const [search, reader] = dialog.querySelectorAll("section");
  const [chapter, person, type] = dialog.querySelectorAll("select");
  const list = $(".ci-list"), page = $(".ci-page");
  $("header small").textContent = heading;
  const normalize = s => s.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
  for (const r of records) r.words = normalize(r.title + " " + r.code + " " + r.text);
  function fill(select, label, names) {
    select.add(new Option(label, ""));
    for (const name of new Set(names)) select.add(new Option(name, name));
    select.onchange = draw;
  }
  fill(chapter, "全部章节", records.map(r => r.chapter).sort());
  fill(person, "涉及人物", people.filter(p => records.some(r => r.words.includes(p))));
  fill(type, "材料类型", records.map(r => r.type));
  let mode = "all", current, previous;
  function star(button, r) {
    const on = stars.includes(r.id);
    button.textContent = on ? "★" : "☆";
    button.setAttribute("aria-pressed", String(on));
    button.title = (on ? "取消收藏 " : "收藏 ") + r.title;
    button.setAttribute("aria-label", button.title);
    button.onclick = () => {
      if (on) stars.splice(stars.indexOf(r.id), 1);
      else stars.push(r.id);
      persist();
      star(button, r);
      if (mode === "star" && !search.hidden) draw();
    };
  }
  function show(r) {
    current = r;
    previous = {top: list.scrollTop};
    const title = document.createElement("h3");
    title.textContent = r.title + " · " + r.code;
    page.replaceChildren(title);
    review(page, r);
    star($("[data-star]"), r);
    search.hidden = true;
    reader.hidden = false;
    page.scrollTop = 0;
    $("[data-back]").focus({preventScroll:true});
  }
  function draw() {
    const query = normalize($("input").value);
    const pool = mode === "recent" ? recent().map(id => records.find(r => r.id === id)).filter(Boolean) : records;
    const rows = pool.filter(r => (mode !== "star" || stars.includes(r.id)) &&
      (!chapter.value || r.chapter === chapter.value) && (!type.value || r.type === type.value) &&
      r.words.includes(person.value) && r.words.includes(query));
    for (const b of dialog.querySelectorAll("[data-view]")) b.setAttribute("aria-pressed", String(b.dataset.view === mode));
    $("[role=status]").textContent = rows.length ? rows.length + " 份 · 仅检索已阅原文与编号" :
      !records.length ? "翻开原件后，这里会留下索引。" : "没有匹配材料，可重置筛选或点 ☆ 收藏。";
    list.replaceChildren();
    for (const r of rows) {
      const row = document.createElement("div");
      const open = document.createElement("button"), mark = document.createElement("button");
      open.textContent = r.title;
      const meta = document.createElement("small");
      meta.textContent = r.chapter + " · " + r.type + " · " + r.code;
      open.append(meta);
      open.dataset.record = r.id;
      open.onclick = () => show(r);
      star(mark, r);
      row.append(open, mark);
      list.append(row);
    }
  }
  for (const b of dialog.querySelectorAll("[data-view]")) b.onclick = () => { mode = b.dataset.view; draw(); };
  $("input").oninput = draw;
  $("[data-clear]").onclick = () => {
    for (const f of [chapter,person,type,$("input")]) f.value = "";
    mode = "all";
    draw();
  };
  $("[data-back]").onclick = () => {
    reader.hidden = true;
    search.hidden = false;
    draw();
    list.scrollTop = previous.top;
    (Array.from(list.querySelectorAll("[data-record]")).find(b => b.dataset.record === current.id) || $("header button")).focus({preventScroll:true});
  };
  $("header button").onclick = () => dialog.close();
  dialog.onkeydown = e => e.stopPropagation();
  dialog.onclose = () => dialog.remove();
  draw();
  document.body.append(dialog);
  dialog.showModal();
}
