/** 零依赖离线 Markdown 渲染器（安全转义防 XSS，支持标题/加粗/列表/引用/表格/行内代码） */

function escHtml(str) {
  return String(str == null ? "" : str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderInline(raw) {
  let s = escHtml(raw);
  // 站内安全 Hash 链接（仅允许 #/... 路由）
  s = s.replace(/\[([^\]]+)\]\((#\/[a-zA-Z0-9_/\-%\u4e00-\u9fa5]+)\)/g, '<a class="md-internal-link" href="$2" style="color:var(--primary, #155eef); text-decoration:underline; font-weight:500;">$1</a>');
  // 行内代码
  s = s.replace(/`([^`]+)`/g, "<code>$1</code>");
  // 加粗
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  // 斜体
  s = s.replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, "$1<em>$2</em>");
  return s;
}

function isTableRow(line) {
  const t = line.trim();
  return t.startsWith("|") && t.endsWith("|") && t.includes("|");
}

function isTableDivider(line) {
  return /^\|[\s:|-]+\|$/.test(line.trim());
}

function splitTableCells(line) {
  return line
    .trim()
    .slice(1, -1)
    .split("|")
    .map((c) => renderInline(c.trim()));
}

export function renderMarkdown(mdText) {
  const lines = String(mdText || "").replace(/\r\n/g, "\n").split("\n");
  const out = [];
  let inUl = false;
  let inOl = false;
  let quoteBuf = [];

  const closeLists = () => {
    if (inUl) {
      out.push("</ul>");
      inUl = false;
    }
    if (inOl) {
      out.push("</ol>");
      inOl = false;
    }
  };

  const flushQuote = () => {
    if (!quoteBuf.length) return;
    out.push(`<blockquote>${quoteBuf.map((l) => `<p>${renderInline(l)}</p>`).join("")}</blockquote>`);
    quoteBuf = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      closeLists();
      flushQuote();
      continue;
    }

    // 引用块
    if (trimmed.startsWith(">")) {
      closeLists();
      quoteBuf.push(trimmed.replace(/^>\s?/, ""));
      continue;
    }
    flushQuote();

    // 表格
    if (isTableRow(trimmed) && i + 1 < lines.length && isTableDivider(lines[i + 1])) {
      closeLists();
      const headers = splitTableCells(trimmed);
      i += 1; // 跳过分隔行
      const rows = [];
      while (i + 1 < lines.length && isTableRow(lines[i + 1])) {
        i += 1;
        rows.push(splitTableCells(lines[i]));
      }
      out.push(
        `<div class="md-table-wrap"><table><thead><tr>${headers.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows
          .map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`)
          .join("")}</tbody></table></div>`
      );
      continue;
    }

    // 标题
    const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      closeLists();
      const lvl = Math.min(4, Math.max(2, hMatch[1].length + 1));
      out.push(`<h${lvl}>${renderInline(hMatch[2])}</h${lvl}>`);
      continue;
    }

    // 无序列表
    const ulMatch = trimmed.match(/^[-*•]\s+(.+)$/);
    if (ulMatch) {
      if (inOl) {
        out.push("</ol>");
        inOl = false;
      }
      if (!inUl) {
        out.push("<ul>");
        inUl = true;
      }
      out.push(`<li>${renderInline(ulMatch[1])}</li>`);
      continue;
    }

    // 有序列表
    const olMatch = trimmed.match(/^\d+[.)、]\s+(.+)$/);
    if (olMatch) {
      if (inUl) {
        out.push("</ul>");
        inUl = false;
      }
      if (!inOl) {
        out.push("<ol>");
        inOl = true;
      }
      out.push(`<li>${renderInline(olMatch[1])}</li>`);
      continue;
    }

    // 普通段落
    closeLists();
    out.push(`<p>${renderInline(trimmed)}</p>`);
  }

  closeLists();
  flushQuote();
  return out.join("\n");
}
