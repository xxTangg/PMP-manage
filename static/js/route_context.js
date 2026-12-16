/** 跨模块统一上下文契约（URL Hash Query 协议）
 * 统一承载 project_id / risk_id / finding_id / as_of / branch / stage_key / evidence_ref，
 * 取代散落在 state.js 中的易失内存传递字段，保证刷新页面上下文不丢失。
 */

const CONTEXT_KEYS = [
  "project_id",
  "risk_id",
  "finding_id",
  "as_of",
  "branch",
  "stage_key",
  "evidence_ref",
];

/**
 * 解析当前 Hash 中的路径与查询参数。
 * 示例：#/cases?project_id=3&risk_id=12&as_of=2026-08-31
 */
export function parseHashWithContext(rawHash = window.location.hash) {
  const clean = String(rawHash || "").replace(/^#/, "").trim();
  const [pathPart = "", queryPart = ""] = clean.split("?");
  const params = new URLSearchParams(queryPart);
  const context = {};
  for (const key of CONTEXT_KEYS) {
    const val = params.get(key);
    if (val !== null && val !== "") {
      context[key] = (key === "project_id" || key === "risk_id" || key === "finding_id")
        ? (/^\d+$/.test(val) ? Number(val) : val)
        : val;
    }
  }
  return {
    path: pathPart.replace(/^\/?/, ""),
    context,
  };
}

/**
 * 将路径与标准上下文拼装为规范 Hash 字符串。
 */
export function buildHashWithContext(baseHash, context = {}) {
  const cleanBase = String(baseHash || "#/dashboard").split("?")[0];
  const params = new URLSearchParams();
  for (const key of CONTEXT_KEYS) {
    const val = context[key];
    if (val !== undefined && val !== null && String(val).trim() !== "") {
      params.set(key, String(val).trim());
    }
  }
  const qs = params.toString();
  return qs ? `${cleanBase}?${qs}` : cleanBase;
}

/**
 * 读取当前 URL Hash 中的上下文对象。
 */
export function getCurrentRouteContext() {
  return parseHashWithContext(window.location.hash).context;
}
