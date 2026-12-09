// =============================================================================
// BEGINNER CONFIGURATION — Edit this block first to customize your OFS plugin
// =============================================================================
export const PLUGIN_CONFIG = {
  /** Exact plugin label configured in OFS Configuration -> Forms & Plugins */
  pluginTag: "TEST_HELLO_OFSC",

  /** Default OFS entity when open.entity is not specified ("activity" | "inventory" | "resource") */
  defaultEntity: "activity",

  /** OFS 'ready' handshake flags */
  sendMessageAsJsObject: true,
  showHeader: true,
  enableBackButton: true,

  /**
   * Opt-in tools mounted into #tool-slots (remove any name to disable it):
   */
  enabledTools: [
    "barcode",
    "camera",
    "location",
    "signature",
    "handoff",
    "parts",
    "restClient"
  ],

  /**
   * Optional OFSC Property Mapping for captured tool outputs.
   * Before setting any property label below, complete these 3 OFSC Admin steps:
   *   1. Create the property in OFS Configuration -> Properties.
   *   2. Add it to your plugin's Available Properties in Configuration -> Forms & Plugins.
   *   3. Enter the exact property label below (leave "" to keep capture local/preview-only).
   */
  propertyMap: {
    notes: "ACTIVITY_NOTES", // Text/String property (bound via data-ofs-field)
    barcode: "",             // Optional String property for scanned barcode text
    location: "",            // Optional String property for GPS "lat,lng"
    photo: "",               // Optional File/Image property (sent as { fileName, fileContents: Blob })
    signature: ""            // Optional File property with GUI=Signature (sent as PNG Data URI <= 200 KB)
  }
};

// =============================================================================
// APPLICATION CONTROLLER
// =============================================================================

import {
  escapeHtml,
  createStorage,
  resolveEntityId,
  resolveResourceId,
  formatOfsError,
  saveDraft,
  restoreDraft,
  clearDraft,
  OfsBridge
} from "./ofs-core.js";
import { TOOL_REGISTRY } from "./ofs-tools.js";

export class OfsPluginApp {
  constructor({
    bridge,
    storage,
    config = PLUGIN_CONFIG,
    toolRegistry = TOOL_REGISTRY,
    win = globalThis.window,
    doc = globalThis.document,
    nav = globalThis.navigator
  }) {
    this.bridge = bridge;
    this.storage = storage;
    this.config = config;
    this.toolRegistry = toolRegistry;
    this.win = win;
    this.doc = doc;
    this.nav = nav;
    this._isSubmitting = false;
    this._submitTimeoutId = null;
    this._listenersRegistered = false;
    this._toolValues = {};
  }

  _resetSubmitState() {
    if (this._submitTimeoutId) {
      clearTimeout(this._submitTimeoutId);
      this._submitTimeoutId = null;
    }
    this._isSubmitting = false;
    this.setLoading(false);
    const submitBtn = this.doc.getElementById("SubmitBtn");
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = "Submit to OFS";
    }
  }

  setFormError(message) {
    const errEl = this.doc.getElementById("form-error");
    if (!errEl) return;
    errEl.textContent = message || "";
    if (errEl.style) {
      errEl.style.display = message ? "" : "none";
    }
  }

  init(pluginName = this.config.pluginTag) {
    this._setupStaticListeners();

    this.bridge.on("open", async () => {
      this._resetSubmitState();
      this.setFormError("");
      await this.restoreForm();
      this.renderUI();
      this.mountTools();
    });

    this.bridge.on("updateResult", () => {
      this.showToast("OFS update confirmed", "success");
      this.renderUI();
    });

    this.bridge.on("wakeup", () => {
      this.showToast("Plugin woken up by OFS", "info");
      this.renderUI();
    });

    this.bridge.on("error", async (data) => {
      const wasSubmitting = this._isSubmitting;
      this._resetSubmitState();
      const msg = formatOfsError(data);
      this.setFormError(`OFS Error: ${msg}`);
      this.showToast(`OFS Error: ${msg}`, "error");
      if (wasSubmitting) {
        await this.saveForm();
      }
    });

    this.bridge.on("timeout", () => {
      this.setLoading(false);
    });

    this.win.addEventListener("online", () => {
      this.showToast("🟢 Connection restored", "success");
      this.renderUI();
    });

    this.win.addEventListener("offline", () => {
      this.showToast("🔴 Connection lost (offline mode)", "warning");
      this.renderUI();
    });

    this.bridge.init(pluginName);
  }

  _setupStaticListeners() {
    if (this._listenersRegistered) return;
    this._listenersRegistered = true;

    this.doc.addEventListener("input", (event) => {
      if (event?.target?.dataset?.ofsField || event?.target?.getAttribute?.("data-ofs-field")) {
        this.setFormError("");
        this.saveForm();
      }
    });

    const submitBtn = this.doc.getElementById("SubmitBtn");
    if (submitBtn) {
      submitBtn.addEventListener("click", () => this.handleSubmit());
    }

    const cancelBtn = this.doc.getElementById("CancelBtn");
    if (cancelBtn) {
      cancelBtn.addEventListener("click", () => {
        this.bridge.sendClose();
      });
    }
  }

  _getOfsFields() {
    return Array.from(this.doc.querySelectorAll("[data-ofs-field]") || []);
  }

  _getFieldName(el) {
    return el?.dataset?.ofsField || el?.getAttribute?.("data-ofs-field") || "";
  }

  async saveForm() {
    if (!this.storage) return;
    const data = {};
    for (const el of this._getOfsFields()) {
      const fieldName = this._getFieldName(el);
      if (fieldName) {
        data[fieldName] = el.value;
      }
    }
    await saveDraft(
      this.storage,
      this.bridge.tag,
      this.bridge.openParams,
      data,
      this.bridge.entity,
      this.bridge.openData
    );
  }

  async restoreForm() {
    const data = await restoreDraft(
      this.storage,
      this.bridge.tag,
      this.bridge.openParams,
      this.bridge.entity,
      this.bridge.openData
    );
    if (!data) return;
    for (const el of this._getOfsFields()) {
      const fieldName = this._getFieldName(el);
      if (fieldName && Object.prototype.hasOwnProperty.call(data, fieldName)) {
        el.value = data[fieldName];
      }
    }
  }

  buildEntityAction(properties) {
    const entity = this.bridge.entity || this.config.defaultEntity || "activity";
    const entityId = resolveEntityId(this.bridge.openParams);
    const action = {
      entity,
      action: "update",
      properties
    };

    if (entity === "inventory" || entity === "inventoryList") {
      action.invid = entityId === "default" ? "" : entityId;
    } else if (entity === "resource") {
      action.pid = entityId === "default" ? "" : entityId;
    } else {
      action.aid = entityId === "default" ? "" : entityId;
    }

    return action;
  }

  async handleSubmit() {
    if (this._isSubmitting) return;
    this.setFormError("");

    const entity = this.bridge.entity || this.config.defaultEntity || "activity";
    const entityId = resolveEntityId(this.bridge.openParams, this.bridge.openData, entity);
    const hasValidId = Boolean(entityId && entityId !== "default");

    const propertiesToUpdate = {};
    for (const el of this._getOfsFields()) {
      const fieldName = this._getFieldName(el);
      if (fieldName) {
        propertiesToUpdate[fieldName] = el.value;
      }
    }

    const propMap = this.config?.propertyMap || {};
    for (const key of ["barcode", "location", "photo", "signature"]) {
      const targetProp = propMap[key];
      const captured = this._toolValues[key];
      if (targetProp && captured !== undefined && captured !== null && captured !== "") {
        propertiesToUpdate[targetProp] = captured;
      }
    }

    const hasNonEmptyValues = Object.values(propertiesToUpdate).some(
      (v) => v !== undefined && v !== null && String(v).trim() !== ""
    );

    if (!hasValidId && hasNonEmptyValues) {
      const msg = `Cannot save properties on "${entity}" without a single active Entity ID. Open this plugin from an Activity, Inventory, or Resource detail screen, or click Cancel to close.`;
      this.setFormError(msg);
      this.showToast(msg, "warning");
      return;
    }

    this._isSubmitting = true;

    const submitBtn = this.doc.getElementById("SubmitBtn");
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Submitting...";
    }

    this.setLoading(true);

    if (hasValidId) {
      await clearDraft(
        this.storage,
        this.bridge.tag,
        this.bridge.openParams,
        entity,
        this.bridge.openData
      );
    }

    const dispatched = this.bridge.sendClose(
      hasValidId
        ? {
            entity,
            entityId,
            properties: propertiesToUpdate
          }
        : {}
    );

    if (!dispatched) {
      this._resetSubmitState();
      if (hasValidId) await this.saveForm();
      const msg = "Unable to submit: plugin is running standalone or parent OFS origin is unverified.";
      this.setFormError(msg);
      this.showToast(msg, "warning");
      return;
    }

    const timeoutMs = this.config?.submitTimeoutMs ?? 8000;
    this._submitTimeoutId = setTimeout(async () => {
      if (!this._isSubmitting) return;
      this._resetSubmitState();
      if (hasValidId) await this.saveForm();
      const msg = `Submission timed out after ${Math.max(1, Math.round(timeoutMs / 1000))}s waiting for OFS host. Verify property labels in OFS Configuration -> Forms & Plugins -> Available Properties.`;
      this.setFormError(msg);
      this.showToast(msg, "error");
    }, timeoutMs);
    this._submitTimeoutId?.unref?.();
  }

  setLoading(isLoading) {
    const loader = this.doc.getElementById("loader");
    if (loader) {
      if (isLoading) {
        loader.classList.add("loader-show");
      } else {
        loader.classList.remove("loader-show");
      }
    }
  }

  renderUI() {
    const setText = (id, value) => {
      const el = this.doc.getElementById(id);
      if (el) el.textContent = value;
    };

    const entity = this.bridge.entity || this.config.defaultEntity || "activity";
    const entityId = resolveEntityId(this.bridge.openParams, this.bridge.openData, entity);
    const resourceId = resolveResourceId(this.bridge.openParams, this.bridge.openData);
    const isOnline = this.nav?.onLine ?? true;
    const appKeys = Object.keys(this.bridge.applications || {});
    const readyCount = appKeys.filter((k) => Boolean(this.bridge.auth._cachedTokens[k])).length;

    setText("status-tag", String(this.bridge.tag || ""));
    setText("status-entity", entity);
    setText("status-entity-id", entityId === "default" ? "N/A" : String(entityId));
    setText("status-resource-id", resourceId);
    setText("status-auth", appKeys.length === 0 ? "None" : `${readyCount}/${appKeys.length} Ready`);

    const networkEl = this.doc.getElementById("status-network");
    if (networkEl) {
      networkEl.textContent = isOnline ? "Online" : "Offline";
      networkEl.className = `ofs-badge ${isOnline ? "ofs-badge--ok" : "ofs-badge--danger"} ofs-context-end`;
    }

    const appsCard = this.doc.getElementById("apps-card");
    if (appsCard && appsCard.style) {
      appsCard.style.display = appKeys.length > 0 ? "" : "none";
    }

    const appsList = this.doc.getElementById("apps-list");
    if (appsList) {
      appsList.innerHTML =
        appKeys.length > 0
          ? appKeys
              .map((key) => {
                const isCached = !!this.bridge.auth._cachedTokens[key];
                const appType = this.bridge.applications[key]?.type
                  ? escapeHtml(this.bridge.applications[key].type.toUpperCase())
                  : "OAUTH";
                return `
                  <div class="ofs-view-field">
                    <span class="ofs-label">${escapeHtml(key)} (${appType})</span>
                    <span class="ofs-badge ${isCached ? "ofs-badge--ok" : "ofs-badge--warn"}">${isCached ? "Ready" : "Pending"}</span>
                  </div>
                `;
              })
              .join("")
          : "";
    }
  }

  mountTools() {
    const slotsEl = this.doc.getElementById("tool-slots");
    if (!slotsEl) return;

    slotsEl.innerHTML = "";
    const enabled = Array.isArray(this.config?.enabledTools) ? this.config.enabledTools : [];

    const ctx = {
      bridge: this.bridge,
      storage: this.storage,
      config: this.config,
      win: this.win,
      doc: this.doc,
      nav: this.nav,
      setToolValue: (key, val) => {
        this._toolValues[key] = val;
      },
      setLoading: (flag) => this.setLoading(flag),
      showToast: (msg, type) => this.showToast(msg, type)
    };

    for (const toolId of enabled) {
      const tool = this.toolRegistry?.[toolId];
      if (!tool || typeof tool.mount !== "function") {
        console.warn(`[OFS Tools] Skipping unknown tool "${toolId}"`);
        continue;
      }

      const available = typeof tool.isAvailable === "function" ? tool.isAvailable(ctx) : true;
      const card = this.doc.createElement("div");
      card.className = available ? "ofs-card ofs-stack" : "ofs-card ofs-card--muted ofs-stack";
      if (card.dataset) card.dataset.toolId = tool.id || toolId;

      const header = this.doc.createElement("div");
      header.className = "ofs-card-header";
      header.innerHTML = `
        <h3 class="ofs-section-title">${escapeHtml(tool.label || toolId)}</h3>
        <span class="ofs-badge ${available ? "ofs-badge--ok" : "ofs-badge--muted"}">
          ${available ? "Available" : "Unavailable"}
        </span>
      `;

      const body = this.doc.createElement("div");
      body.className = "tool-body";

      card.appendChild(header);
      card.appendChild(body);
      slotsEl.appendChild(card);

      tool.mount(body, ctx);
    }
  }

  showToast(message, type = "info") {
    const toast = this.doc.createElement("div");
    toast.className = `ofs-toast ofs-toast--${escapeHtml(type)}`;
    toast.textContent = message;
    this.doc.body.appendChild(toast);

    setTimeout(() => toast.classList.add("show"), 10);
    setTimeout(() => {
      toast.classList.remove("show");
      setTimeout(() => toast.remove(), 300);
    }, 3500);
  }
}

function boot() {
  const storage = createStorage(window);
  const bridge = new OfsBridge({
    tag: PLUGIN_CONFIG.pluginTag,
    defaultEntity: PLUGIN_CONFIG.defaultEntity,
    sendMessageAsJsObject: PLUGIN_CONFIG.sendMessageAsJsObject,
    showHeader: PLUGIN_CONFIG.showHeader,
    enableBackButton: PLUGIN_CONFIG.enableBackButton,
    win: window,
    storage,
    referrer: document.referrer
  });
  const app = new OfsPluginApp({
    bridge,
    storage,
    config: PLUGIN_CONFIG,
    toolRegistry: TOOL_REGISTRY,
    win: window,
    doc: document,
    nav: navigator
  });
  app.init(PLUGIN_CONFIG.pluginTag);
  window.currentPlugin = app;
}

if (typeof document !== "undefined" && typeof window !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
}
