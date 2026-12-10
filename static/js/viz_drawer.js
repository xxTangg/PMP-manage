/** 通用轻量右侧详情抽屉：用于点击地铁站节点或大白话红绿灯卡片后按需查看明细与条款 */

import { esc } from "./api.js?v=3.3.0-ontology";

let drawerEl = null;
let keyBound = false;

function ensureDrawer() {
  if (drawerEl && drawerEl.isConnected) return drawerEl;
  drawerEl = document.createElement("div");
  drawerEl.id = "viz-detail-drawer";
  drawerEl.className = "viz-drawer hidden";
  drawerEl.setAttribute("role", "dialog");
  drawerEl.setAttribute("aria-modal", "true");
  drawerEl.innerHTML = `
    <div class="viz-drawer-backdrop" data-viz-close></div>
    <div class="viz-drawer-panel">
      <div class="viz-drawer-head">
        <div style="min-width:0; flex:1;">
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <h3 id="viz-drawer-title">详情</h3>
            <span id="viz-drawer-badge"></span>
          </div>
          <div id="viz-drawer-sub" class="muted" style="margin-top:3px;"></div>
        </div>
        <button type="button" class="icon-btn" data-viz-close aria-label="关闭抽屉">✕</button>
      </div>
      <div id="viz-drawer-body" class="viz-drawer-body"></div>
    </div>
  `;
  document.body.appendChild(drawerEl);

  drawerEl.querySelectorAll("[data-viz-close]").forEach((el) => {
    el.addEventListener("click", closeVizDrawer);
  });

  if (!keyBound) {
    keyBound = true;
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && drawerEl && !drawerEl.classList.contains("hidden")) {
        closeVizDrawer();
      }
    });
  }
  return drawerEl;
}

export function closeVizDrawer() {
  if (!drawerEl) return;
  drawerEl.classList.add("hidden");
}

export function openVizDrawer({ title = "详情", subtitle = "", badgeHtml = "", bodyHtml = "", onBind = null }) {
  const el = ensureDrawer();
  el.querySelector("#viz-drawer-title").textContent = title;
  el.querySelector("#viz-drawer-sub").textContent = subtitle || "";
  el.querySelector("#viz-drawer-sub").hidden = !subtitle;
  el.querySelector("#viz-drawer-badge").innerHTML = badgeHtml || "";
  const body = el.querySelector("#viz-drawer-body");
  body.innerHTML = bodyHtml || `<p class="muted">${esc("暂无更多明细")}</p>`;
  el.classList.remove("hidden");
  if (typeof onBind === "function") onBind(body);
}
