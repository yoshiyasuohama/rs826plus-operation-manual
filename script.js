// RS826+ 運用マニュアル — 目次・現在地表示・読了バー・チェックリスト
(function () {
  "use strict";

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  var header = $(".site-header");
  var content = $(".content");
  var toc = $("#toc");
  var tocList = $(".toc-list", toc);
  var toggle = $(".toc-toggle");
  var overlay = $(".toc-overlay");
  var filter = $("#toc-filter");
  var expandBtn = $(".toc-expand");
  var emptyMsg = $(".toc-empty");
  var currentLabel = $(".current-section");
  var progressBar = $(".progress-bar");
  var toTop = $(".to-top");

  // 二重実行されても目次や進捗表示が重複しないよう初期化
  tocList.innerHTML = "";
  $$(".check-progress").forEach(function (el) { el.remove(); });

  var CHEVRON = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="m9 6 6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  // 「1. 基本方針…」「5.1 ネットワーク…」「付録A：LED…」を番号と本文に分ける
  function splitTitle(text) {
    var m = text.match(/^(\d+(?:\.\d+)*)\.?\s+(.*)$/) || text.match(/^付録([A-Z])[：:]\s*(.*)$/);
    return m ? { num: m[1], label: m[2] } : { num: "", label: text };
  }
  function headingText(h) { return h.firstChild ? h.firstChild.textContent.trim() : h.textContent.trim(); }

  // ---------- 目次の生成 ----------
  var headings = $$("h2[id], h3[id]", content);
  var entries = [];   // { id, heading, link, li(h2), parent }
  var sections = [];  // h2 ごとの { li, subOl, entries }
  var current = null;

  headings.forEach(function (h) {
    var text = headingText(h);
    var parts = splitTitle(text);

    if (h.tagName === "H2") {
      var li = document.createElement("li");
      var row = document.createElement("div");
      row.className = "toc-row";
      var a = document.createElement("a");
      a.className = "toc-link";
      a.href = "#" + h.id;
      a.innerHTML = '<span class="toc-num"></span><span class="toc-label"></span>';
      $(".toc-num", a).textContent = parts.num || "・";
      $(".toc-label", a).textContent = parts.label;
      row.appendChild(a);
      li.appendChild(row);
      tocList.appendChild(li);
      current = { li: li, row: row, subOl: null, link: a, label: parts.label, heading: h, children: [] };
      sections.push(current);
      entries.push({ id: h.id, heading: h, link: a, section: current, title: text });
    } else if (current) {
      if (!current.subOl) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "toc-chevron";
        btn.setAttribute("aria-label", "小見出しを開閉");
        btn.setAttribute("aria-expanded", "false");
        btn.innerHTML = CHEVRON;
        current.row.appendChild(btn);
        var wrap = document.createElement("div");
        wrap.className = "toc-sub";
        current.subOl = document.createElement("ol");
        wrap.appendChild(current.subOl);
        current.li.appendChild(wrap);
        (function (sec) {
          btn.addEventListener("click", function () { setOpen(sec, !sec.li.classList.contains("is-open"), true); });
        })(current);
      }
      var sli = document.createElement("li");
      var sa = document.createElement("a");
      sa.href = "#" + h.id;
      sa.textContent = text;
      sli.appendChild(sa);
      current.subOl.appendChild(sli);
      current.children.push({ li: sli, link: sa, text: text });
      entries.push({ id: h.id, heading: h, link: sa, section: current, title: text });
    }
  });

  var manualOpen = new Set();   // 利用者が手動で開いた章
  var expandAll = false;

  function setOpen(sec, open, manual) {
    if (!sec.subOl) return;
    sec.li.classList.toggle("is-open", open);
    $(".toc-chevron", sec.row).setAttribute("aria-expanded", String(open));
    if (manual) { if (open) manualOpen.add(sec); else manualOpen.delete(sec); }
  }

  // ---------- 現在地の追跡 ----------
  var activeEntry = null;

  function refreshOpenState() {
    if (filter.value.trim()) return;
    sections.forEach(function (sec) {
      setOpen(sec, expandAll || manualOpen.has(sec) || (activeEntry && activeEntry.section === sec), false);
    });
  }

  function setActive(entry) {
    if (entry === activeEntry) return;
    if (activeEntry) {
      activeEntry.link.classList.remove("is-active");
      activeEntry.section.li.classList.remove("is-current");
    }
    activeEntry = entry;
    if (!entry) { currentLabel.classList.remove("is-visible"); refreshOpenState(); return; }
    entry.link.classList.add("is-active");
    entry.section.li.classList.add("is-current");
    currentLabel.textContent = entry.title;
    currentLabel.classList.add("is-visible");
    refreshOpenState();

    // 目次内でも現在地が見えるようにスクロール
    var r = entry.link.getBoundingClientRect();
    var lr = tocList.getBoundingClientRect();
    if (r.top < lr.top || r.bottom > lr.bottom) {
      tocList.scrollTop += r.top - lr.top - lr.height / 3;
    }
  }

  function onScroll() {
    var offset = header.offsetHeight + 32;
    var found = null;
    for (var i = 0; i < entries.length; i++) {
      if (entries[i].heading.getBoundingClientRect().top - offset <= 0) found = entries[i];
      else break;
    }
    setActive(found);

    var max = document.documentElement.scrollHeight - window.innerHeight;
    var ratio = max > 0 ? Math.min(1, window.scrollY / max) : 0;
    progressBar.style.transform = "scaleX(" + ratio + ")";
    toTop.classList.toggle("is-visible", window.scrollY > window.innerHeight);
  }

  var ticking = false;
  window.addEventListener("scroll", function () {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () { onScroll(); ticking = false; });
  }, { passive: true });
  window.addEventListener("resize", onScroll);
  onScroll();

  // ---------- すべて展開 / 折りたたむ ----------
  expandBtn.addEventListener("click", function () {
    expandAll = !expandAll;
    if (!expandAll) manualOpen.clear();
    expandBtn.textContent = expandAll ? "折りたたむ" : "すべて展開";
    expandBtn.setAttribute("aria-pressed", String(expandAll));
    refreshOpenState();
  });

  // ---------- 見出しの絞り込み ----------
  function highlight(el, text, q) {
    var idx = q ? text.toLowerCase().indexOf(q) : -1;
    if (idx < 0) { el.textContent = text; return; }
    el.textContent = "";
    el.appendChild(document.createTextNode(text.slice(0, idx)));
    var mark = document.createElement("mark");
    mark.textContent = text.slice(idx, idx + q.length);
    el.appendChild(mark);
    el.appendChild(document.createTextNode(text.slice(idx + q.length)));
  }

  filter.addEventListener("input", function () {
    var q = filter.value.trim().toLowerCase();
    var any = false;
    sections.forEach(function (sec) {
      var label = $(".toc-label", sec.link);
      var selfHit = !q || sec.label.toLowerCase().indexOf(q) >= 0 || (sec.link.textContent.toLowerCase().indexOf(q) >= 0);
      highlight(label, sec.label, q);
      var childHit = false;
      sec.children.forEach(function (c) {
        var hit = !q || c.text.toLowerCase().indexOf(q) >= 0;
        c.li.hidden = q ? !(hit || selfHit) : false;
        highlight(c.link, c.text, hit ? q : "");
        if (q && hit) childHit = true;
      });
      sec.li.hidden = !(selfHit || childHit);
      if (!sec.li.hidden) any = true;
      if (q) setOpen(sec, childHit, false);
    });
    emptyMsg.hidden = any;
    if (!q) refreshOpenState();
  });

  filter.addEventListener("keydown", function (e) {
    if (e.key === "Enter") {
      var first = $$(".toc-list a").filter(function (a) { return a.offsetParent !== null && !a.closest("[hidden]"); })[0];
      if (first) { first.click(); filter.blur(); }
    } else if (e.key === "Escape") {
      filter.value = "";
      filter.dispatchEvent(new Event("input"));
      filter.blur();
    }
  });

  // 「/」キーで検索欄へ
  document.addEventListener("keydown", function (e) {
    var tag = (document.activeElement && document.activeElement.tagName) || "";
    if (e.key === "/" && tag !== "INPUT" && tag !== "TEXTAREA") {
      e.preventDefault();
      if (window.matchMedia("(max-width: 860px)").matches) setToc(true);
      filter.focus();
    }
    if (e.key === "Escape") setToc(false);
  });

  // ---------- モバイル用ドロワー ----------
  function setToc(open) {
    toc.classList.toggle("is-visible", open);
    overlay.classList.toggle("is-visible", open);
    toggle.setAttribute("aria-expanded", String(open));
    document.body.style.overflow = open ? "hidden" : "";
  }
  toggle.addEventListener("click", function () { setToc(!toc.classList.contains("is-visible")); });
  overlay.addEventListener("click", function () { setToc(false); });
  tocList.addEventListener("click", function (e) {
    if (e.target.closest("a")) setToc(false);
  });

  // ---------- 見出しリンクのコピー ----------
  $$(".anchor", content).forEach(function (a) {
    a.addEventListener("click", function (e) {
      if (!navigator.clipboard) return;
      e.preventDefault();
      var url = location.href.split("#")[0] + a.getAttribute("href");
      history.replaceState(null, "", a.getAttribute("href"));
      a.closest("h2, h3, h4").scrollIntoView();
      navigator.clipboard.writeText(url).then(function () {
        a.classList.add("is-copied");
        setTimeout(function () { a.classList.remove("is-copied"); }, 1600);
      }, function () { /* コピー不可の環境では移動のみ */ });
    });
  });

  // ---------- チェックリスト（保存と章ごとの進捗） ----------
  var STORE = "rs826plus-manual-checks";
  var saved = {};
  try { saved = JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { saved = {}; }
  var boxes = $$('.checklist input[type="checkbox"]');
  var meters = [];

  // h2 ごとに、その章のチェック項目をまとめて進捗表示を付ける
  $$("h2[id]", content).forEach(function (h2) {
    var group = [];
    var el = h2.nextElementSibling;
    while (el && el.tagName !== "H2" && !el.classList.contains("page-footer")) {
      group = group.concat($$('input[type="checkbox"]', el));
      el = el.nextElementSibling;
    }
    if (!group.length) return;
    var meter = document.createElement("div");
    meter.className = "check-progress";
    meter.innerHTML = '<div class="check-progress-track"><div class="check-progress-fill"></div></div><span></span>';
    h2.insertAdjacentElement("afterend", meter);
    meters.push({ el: meter, boxes: group });
  });

  function updateMeters() {
    meters.forEach(function (m) {
      var done = m.boxes.filter(function (b) { return b.checked; }).length;
      $(".check-progress-fill", m.el).style.width = (done / m.boxes.length * 100) + "%";
      $("span", m.el).textContent = "チェック " + done + " / " + m.boxes.length;
    });
  }

  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch (e) { /* 保存不可の環境では無視 */ }
  }

  boxes.forEach(function (box) {
    var key = box.getAttribute("data-key");
    if (key in saved) box.checked = saved[key];
    box.addEventListener("change", function () {
      saved[key] = box.checked;
      save();
      updateMeters();
    });
  });
  updateMeters();

  // ---------- 設定記録シートだけを印刷 ----------
  // ?print=sheet を付けて開くと、シートのみの印刷モードになる（PDF 化などに使用）
  if (/[?&]print=sheet\b/.test(location.search)) document.body.classList.add("printing-sheet");
  var printBtn = $(".btn-print-sheet");
  if (printBtn) {
    printBtn.addEventListener("click", function () {
      document.body.classList.add("printing-sheet");
      window.print();
    });
    window.addEventListener("afterprint", function () {
      if (!/[?&]print=sheet\b/.test(location.search)) document.body.classList.remove("printing-sheet");
    });
  }

  $("#reset-checks").addEventListener("click", function () {
    if (!confirm("すべてのチェックを外しますか？")) return;
    boxes.forEach(function (box) { box.checked = false; });
    saved = {};
    try { localStorage.removeItem(STORE); } catch (e) { /* noop */ }
    updateMeters();
  });
})();
