/** 业务流程全景工作台桥接器：加载基于 React + @xyflow/react + dagre 的 AutoOnto 风格前端产物 */

import { esc, ontologyRulesApi } from "../api.js?v=3.9.0-pmap";

const BUNDLE_VER = "3.9.2-rf";
const CSS_HREF = `/vendor/process-map/process-map.css?v=${BUNDLE_VER}`;
const JS_HREF = `/vendor/process-map/process-map.js?v=${BUNDLE_VER}`;

let catalogCache = null;
let bundlePromise = null;

function ensureProcessMapStyles() {
  if (document.querySelector('link[data-pmp-process-map-css="1"]')) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = CSS_HREF;
  link.dataset.pmpProcessMapCss = "1";
  document.head.appendChild(link);
}

async function loadProcessMapBundle() {
  if (!bundlePromise) {
    ensureProcessMapStyles();
    bundlePromise = import(JS_HREF);
  }
  return bundlePromise;
}

export async function renderProcessMapView(targetEl) {
  const container = targetEl || document.getElementById("view-process_map");
  if (!container) return;

  if (!catalogCache) {
    container.innerHTML = `<div class="data-panel"><div class="detail-panel-body muted">正在加载项目管理业务流程全景（React Flow）...</div></div>`;
  }

  try {
    const [bundle, catalog] = await Promise.all([
      loadProcessMapBundle(),
      catalogCache ? Promise.resolve(catalogCache) : ontologyRulesApi.getCatalog(),
    ]);
    catalogCache = catalog;
    bundle.mountProcessMap(container, catalog);
  } catch (err) {
    container.innerHTML = `<div class="banner banner-red">加载业务流程全景失败：${esc(err?.message || String(err))}</div>`;
  }
}

export const renderOntologyExplorer = renderProcessMapView;
