// マークダウンのマニュアルを site/index.html に変換するビルドスクリプト（依存パッケージなし）
// 使い方: node build.mjs
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, statSync } from "node:fs";
import { basename } from "node:path";

const SRC = "RS826plus_運用マニュアル.md";
const OUT = "site/index.html";
const MD_NAME = basename(SRC);
const mdSizeKB = Math.round(statSync(SRC).size / 1024);

const md = readFileSync(SRC, "utf8").replace(/\r\n/g, "\n");
const lines = md.split("\n");

// ---------- inline ----------
const esc = (s) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function inline(text) {
  const codes = [];
  let s = text.replace(/`([^`]+)`/g, (_, c) => {
    codes.push(`<code>${esc(c)}</code>`);
    return `\u0000${codes.length - 1}\u0000`;
  });
  s = esc(s);
  s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, t, u) => `<a href="${u}">${t}</a>`);
  s = s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, "$1<em>$2</em>");
  s = s.replace(/【有料】/g, '<span class="tag-paid">有料</span>');
  s = s.replace(/\u0000(\d+)\u0000/g, (_, i) => codes[+i]);
  return s;
}

// GitHub 互換のスラッグ
const usedIds = new Map();
function slug(text) {
  let base = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .trim()
    .replace(/\s/g, "-");
  const n = usedIds.get(base) || 0;
  usedIds.set(base, n + 1);
  return n ? `${base}-${n}` : base;
}

// ---------- block ----------
const isTableRow = (l) => /^\s*\|.*\|\s*$/.test(l);
const isSep = (l) => /^\s*\|(\s*:?-+:?\s*\|)+\s*$/.test(l);
const isList = (l) => /^(\s*)([-*]|\d+\.)\s+/.test(l);
const isBlockStart = (l, next) =>
  /^#{1,6}\s/.test(l) || /^```/.test(l) || /^>/.test(l) || /^---+\s*$/.test(l) ||
  isList(l) || (isTableRow(l) && next !== undefined && isSep(next));

const cells = (l) => l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());

let html = [];
let firstTable = true;
let currentH2 = "";
let taskIndex = 0;
let sheetOpen = false;
let i = 0;

while (i < lines.length) {
  const line = lines[i];

  // 空行・区切り線（見出しの罫線で代替するため出力しない）
  if (!line.trim() || /^---+\s*$/.test(line)) { i++; continue; }

  // 目次セクションは JS のサイドバー目次に置き換えるので読み飛ばす
  if (/^##\s+目次\s*$/.test(line)) {
    i++;
    while (i < lines.length && !/^##\s/.test(lines[i])) i++;
    continue;
  }

  // コードブロック
  if (/^```/.test(line)) {
    const buf = [];
    i++;
    while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
    i++;
    html.push(`<pre class="diagram"><code>${esc(buf.join("\n"))}</code></pre>`);
    continue;
  }

  // 見出し
  const h = line.match(/^(#{1,6})\s+(.*)$/);
  if (h) {
    const level = h[1].length;
    const text = h[2].trim();
    const id = slug(text);
    if (level === 1) {
      html.push(`<h1 id="${id}" class="page-title">${inline(text)}</h1>`);
      html.push(`<div class="doc-actions">
  <a class="btn btn-download" href="${encodeURI(MD_NAME)}" download="${esc(MD_NAME)}">
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
    Markdown をダウンロード
  </a>
  <span class="doc-actions-meta">${esc(MD_NAME)}（約 ${mdSizeKB} KB）</span>
</div>`);
    } else {
      if (level === 2) {
        currentH2 = id;
        if (sheetOpen) { html.push("</section>"); sheetOpen = false; }
      }
      const isSheet = level === 2 && /^付録B/.test(text);
      if (isSheet) { html.push('<section class="sheet" id="sheet">'); sheetOpen = true; }
      html.push(`<h${level} id="${id}">${inline(text)}<a class="anchor" href="#${id}" aria-label="この見出しへのリンク">#</a></h${level}>`);
      if (isSheet) {
        const sheetTitle = (md.match(/^#\s+(.*)$/m) || [, ""])[1].replace(/\S*マニュアル$/, "").trim();
        html.push(`<p class="sheet-actions"><button type="button" class="btn-print-sheet">
  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M7 9V3h10v6M7 18H5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M7 14h10v7H7z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>
  このシートを印刷（A4・1枚）</button></p>
<div class="sheet-print-head">
  <p class="sheet-doc">${esc(sheetTitle)} 設定記録シート</p>
  <p class="sheet-class">記入後は社外秘</p>
  <table class="sheet-meta"><tr><th>記入日</th><td></td><th>記入者</th><td></td><th>確認者</th><td></td></tr></table>
</div>`);
      }
    }
    i++;
    continue;
  }

  // 引用 → コールアウト
  if (/^>/.test(line)) {
    const buf = [];
    while (i < lines.length && /^>/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ""));
    let title = "";
    const t = buf[0].match(/^\*\*([^*]+)\*\*$/);
    if (t && buf.length > 1) { title = t[1]; buf.shift(); }
    const body = buf.filter((b) => b.trim()).map((b) => `<p>${inline(b)}</p>`).join("");
    html.push(`<aside class="callout">${title ? `<p class="callout-title">${inline(title)}</p>` : ""}${body}</aside>`);
    continue;
  }

  // 表
  if (isTableRow(line) && isSep(lines[i + 1] || "")) {
    const head = cells(line);
    i += 2;
    const rows = [];
    while (i < lines.length && isTableRow(lines[i])) rows.push(cells(lines[i++]));
    const thead = `<thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead>`;
    const tbody = `<tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody>`;
    if (firstTable && html.length === 2 && html[1].startsWith('<div class="doc-actions">')) {
      // タイトル直後の表は Wikipedia の「インフォボックス」として表示
      const body = rows.map((r) => `<tr><th scope="row">${inline(r[0])}</th><td>${inline(r[1])}</td></tr>`).join("");
      html.push(`<table class="infobox"><caption>${inline(head[0] === "項目" ? "文書情報" : head[0])}</caption><tbody>${body}</tbody></table>`);
    } else {
      html.push(`<div class="table-wrap"><table class="wikitable">${thead}${tbody}</table></div>`);
    }
    firstTable = false;
    continue;
  }

  // リスト
  if (isList(line)) {
    const ordered = /^\s*\d+\./.test(line);
    const items = [];
    while (i < lines.length && isList(lines[i]) && /^\s*\d+\./.test(lines[i]) === ordered) {
      items.push(lines[i++].replace(/^\s*([-*]|\d+\.)\s+/, ""));
    }
    const isTask = items.every((it) => /^\[[ xX]\]\s/.test(it));
    if (isTask) {
      const lis = items.map((it) => {
        const checked = /^\[[xX]\]/.test(it);
        const text = it.replace(/^\[[ xX]\]\s/, "");
        const key = `${currentH2}:${taskIndex++}`;
        return `<li><label><input type="checkbox" data-key="${esc(key)}"${checked ? " checked" : ""}><span>${inline(text)}</span></label></li>`;
      });
      html.push(`<ul class="checklist">${lis.join("")}</ul>`);
    } else {
      const tag = ordered ? "ol" : "ul";
      html.push(`<${tag}>${items.map((it) => `<li>${inline(it)}</li>`).join("")}</${tag}>`);
    }
    continue;
  }

  // 段落（文書末尾の斜体段落は脚注として扱う）
  const buf = [];
  while (i < lines.length && lines[i].trim() && !isBlockStart(lines[i], lines[i + 1])) buf.push(lines[i++]);
  const para = buf.join(" ");

  // 画像（ローカルの SVG はページに直接埋め込み、本文のフォントで描画する）
  const img = para.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/);
  if (img) {
    const [, alt, src] = img;
    let body;
    if (/\.svg$/i.test(src) && !/^[a-z]+:/i.test(src)) {
      body = readFileSync(src, "utf8").replace(/<\?xml[^>]*>\s*/, "").trim();
    } else {
      body = `<img src="${esc(src)}" alt="${esc(alt)}">`;
    }
    html.push(`<figure class="figure"><div class="figure-body">${body}</div>${alt ? `<figcaption>${inline(alt)}</figcaption>` : ""}</figure>`);
    continue;
  }

  const em = para.match(/^\*([^*].*)\*$/);
  if (em) html.push(`<p class="colophon">${inline(em[1])}</p>`);
  else if (/^\*\*[^*]+\*\*$/.test(para)) html.push(`<p class="label">${inline(para)}</p>`);
  else html.push(`<p>${inline(para)}</p>`);
}

const title = (md.match(/^#\s+(.*)$/m) || [, "マニュアル"])[1];
const colophon = html.findIndex((h) => h.startsWith('<p class="colophon">'));
const footerNote = colophon >= 0 ? html.splice(colophon, 1)[0] : "";
if (sheetOpen) html.push("</section>");

const page = `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;500;700&display=swap">
<link rel="stylesheet" href="style.css">
</head>
<body>
<header class="site-header">
  <button class="toc-toggle" type="button" aria-controls="toc" aria-expanded="false" aria-label="目次を開く">
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
  </button>
  <a class="site-name" href="#top">RS826+ 運用マニュアル</a>
  <span class="current-section" aria-live="polite"></span>
  <div class="progress" aria-hidden="true"><div class="progress-bar"></div></div>
</header>
<div class="toc-overlay"></div>
<div class="layout">
  <nav id="toc" class="toc" aria-label="目次">
    <div class="toc-head">
      <p class="toc-heading">目次</p>
      <button type="button" class="toc-expand" aria-pressed="false">すべて展開</button>
    </div>
    <div class="toc-search">
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="m20 20-3.5-3.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
      <input type="search" id="toc-filter" placeholder="見出しを検索" autocomplete="off" aria-label="見出しを検索">
      <kbd>/</kbd>
    </div>
    <ol class="toc-list"></ol>
    <p class="toc-empty" hidden>該当する見出しはありません</p>
  </nav>
  <main class="content" id="top">
${html.join("\n")}
    <footer class="page-footer">
      ${footerNote}
      <p class="footer-tools"><button type="button" id="reset-checks">チェックをすべて外す</button> ・ <a href="#top">ページの先頭へ</a></p>
    </footer>
  </main>
</div>
<a class="to-top" href="#top" aria-label="ページの先頭へ">
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
</a>
<script src="script.js"></script>
</body>
</html>
`;

mkdirSync("site", { recursive: true });
writeFileSync(OUT, page);
copyFileSync(SRC, `site/${MD_NAME}`);
console.log(`wrote ${OUT}`);
