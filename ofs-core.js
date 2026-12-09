/**
 * Oracle Field Service (OFS) Plugin Core — Consolidated, DOM-free ES Module.
 * Sections:
 *   1. Security (XSS escaping, origin resolution & trusted domain validation)
 *   2. Storage (localStorage wrapper with in-memory fallback & scoped drafts)
 *   3. RPC (callId correlation, 15s timeout, allowedProcedures gating)
 *   4. Auth (in-memory OAuth token cache for appKey & 26A scopes, REST helper)
 *   5. Bridge (OfsBridge postMessage transport, source/origin lock, lifecycle)
 */

// =============================================================================
// 1. SECURITY
// =============================================================================

export function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function resolveExpectedOrigin({ referrer = "", win = globalThis.window } = {}) {
  if (referrer) {
    try {
      return new URL(referrer).origin;
    } catch (_) {}
  }
  if (win?.location?.ancestorOrigins && win.location.ancestorOrigins[0]) {
    return win.location.ancestorOrigins[0];
  }
  return null;
}

export function isTrustedOrigin(origin, win = globalThis.window) {
  if (!origin || typeof origin !== "string") return false;
  try {
    const parsed = new URL(origin);
    const host = parsed.hostname.toLowerCase();
    const protocol = parsed.protocol.toLowerCase();

    // 1. Same-origin
    if (win?.location?.origin && origin === win.location.origin) {
      return true;
    }

    // 2. Local development environments (HTTP allowed on localhost/loopback only)
    if (
      (protocol === "http:" || protocol === "https:") &&
      (host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]")
    ) {
      return true;
    }

    // 3. Oracle Cloud domains: Strictly require HTTPS and match exact domain or subdomains
    if (protocol === "https:") {
      const trustedDomains = ["etadirect.com", "oraclecloud.com", "oracle.com"];
      const isOracleDomain = trustedDomains.some(
        (domain) => host === domain || host.endsWith("." + domain)
      );
      if (isOracleDomain) {
        return true;
      }
    }
  } catch (_) {}
  return false;
}

// =============================================================================
// 2. STORAGE
// =============================================================================

export function createStorage(win = globalThis.window) {
  const memoryFallback = {};
  let storageAvailable = true;

  try {
    const testKey = "__ofsc_test__";
    win.localStorage.setItem(testKey, testKey);
    win.localStorage.removeItem(testKey);
  } catch (_) {
    storageAvailable = false;
    console.warn("[OFS Storage] LocalStorage is unavailable or restricted in this iframe. Using in-memory fallback.");
  }

  return {
    isAvailable() {
      return storageAvailable;
    },

    getValue(key) {
      return new Promise((resolve) => {
        if (!storageAvailable) {
          resolve(memoryFallback[key] || "");
          return;
        }
        try {
          const value = win.localStorage.getItem(key) || "";
          resolve(value);
        } catch (e) {
          console.warn(`[OFS Storage] Read failed for key "${key}", falling back to memory:`, e.message);
          resolve(memoryFallback[key] || "");
        }
      });
    },

    setValue(key, value) {
      return new Promise((resolve) => {
        memoryFallback[key] = String(value);

        if (!storageAvailable) {
          resolve(true);
          return;
        }
        try {
          win.localStorage.setItem(key, String(value));
          resolve(true);
        } catch (e) {
          console.warn(`[OFS Storage] Write failed for key "${key}", stored in memory only:`, e.message);
          resolve(false);
        }
      });
    },

    removeValue(key) {
      return new Promise((resolve) => {
        delete memoryFallback[key];

        if (!storageAvailable) {
          resolve(true);
          return;
        }
        try {
          win.localStorage.removeItem(key);
          resolve(true);
        } catch (e) {
          console.warn(`[OFS Storage] Remove failed for key "${key}":`, e.message);
          resolve(false);
        }
      });
    }
  };
}

function singleMapKey(mapObj) {
  if (!mapObj || typeof mapObj !== "object") return null;
  const keys = Object.keys(mapObj);
  return keys.length === 1 ? keys[0] : null;
}

export function resolveEntityId(openParams, openData = null, entity = "activity") {
  if (entity === "inventory") {
    const id = openData?.inventory?.invid || openParams?.invid || openParams?.inventoryId;
    if (id) return String(id);
  } else if (entity === "inventoryList") {
    const id = openParams?.invid || openParams?.inventoryId || singleMapKey(openData?.inventoryList);
    if (id) return String(id);
  } else if (entity === "resource") {
    const id = openData?.resource?.pid || openParams?.pid || openParams?.resourceId;
    if (id) return String(id);
  } else if (entity === "activityList") {
    const id = openParams?.activeAid || openParams?.aid || singleMapKey(openData?.activityList);
    if (id) return String(id);
  } else {
    const id = openData?.activity?.aid || openParams?.activeAid || openParams?.aid;
    if (id) return String(id);
  }

  return String(
    openParams?.activeAid ||
      openParams?.aid ||
      openParams?.invid ||
      openParams?.inventoryId ||
      openParams?.pid ||
      openParams?.resourceId ||
      openData?.activity?.aid ||
      openData?.inventory?.invid ||
      openData?.resource?.pid ||
      "default"
  );
}

export function resolveResourceId(openParams, openData = null) {
  return String(
    openData?.resource?.pid ||
      openData?.resource?.pname ||
      openData?.activity?.resourceId ||
      openData?.user?.ulogin ||
      openParams?.resourceId ||
      "N/A"
  );
}

export function formatOfsError(data) {
  if (Array.isArray(data?.errors) && data.errors.length > 0) {
    return data.errors
      .map((err) => {
        if (!err || typeof err !== "object") return String(err);
        const code = err.code || err.type || "OFS_ERROR";
        const details = [
          err.propertyLabel ? `property "${err.propertyLabel}"` : "",
          err.entity ? `entity "${err.entity}"` : "",
          err.entityId ? `id "${err.entityId}"` : "",
          err.procedure ? `procedure "${err.procedure}"` : "",
          err.message || ""
        ].filter(Boolean);
        return details.length > 0 ? `${code} (${details.join(", ")})` : code;
      })
      .join("; ");
  }
  if (typeof data?.error === "string") return data.error;
  if (data?.error?.message) return data.error.message;
  if (data?.detail) return data.detail;
  return "Operation rejected by OFS host";
}

export function getDraftKey(tag, openParams, entity = "activity", openData = null) {
  const resolvedEntity = entity || "activity";
  const entityId = resolveEntityId(openParams, openData, resolvedEntity);
  return `${tag}_draft_${resolvedEntity}_${entityId}`;
}

export async function saveDraft(storage, tag, openParams, data, entity = "activity", openData = null) {
  if (!storage) return;
  const key = getDraftKey(tag, openParams, entity, openData);
  await storage.setValue(key, JSON.stringify(data));
}

export async function restoreDraft(storage, tag, openParams, entity = "activity", openData = null) {
  if (!storage) return null;
  try {
    const key = getDraftKey(tag, openParams, entity, openData);
    const savedStr = await storage.getValue(key);
    if (!savedStr) return null;
    const data = JSON.parse(savedStr);
    return data && typeof data === "object" ? data : null;
  } catch (err) {
    console.warn("[OFS Storage] Error restoring draft:", err.message);
    return null;
  }
}

export async function clearDraft(storage, tag, openParams, entity = "activity", openData = null) {
  if (!storage) return;
  const key = getDraftKey(tag, openParams, entity, openData);
  await storage.removeValue(key);
}

// =============================================================================
// 3. RPC
// =============================================================================

export class OfsRpc {
  constructor({ sendPostMessage, win = globalThis.window, timeoutMs = 15000, onTimeout = null }) {
    this._sendPostMessage = sendPostMessage;
    this._win = win;
    this._timeoutMs = timeoutMs;
    this._onTimeout = onTimeout;
    this._pendingRequests = new Map();
    this.allowedProcedures = {};
  }

  setAllowedProcedures(allowedProcedures) {
    this.allowedProcedures = allowedProcedures || {};
  }

  isProcedureAllowed(name) {
    return Boolean(this.allowedProcedures && this.allowedProcedures[name]);
  }

  updateIconData(iconData) {
    if (!this.isProcedureAllowed("updateIconData")) {
      throw new Error("updateIconData is not enabled in Allowed Procedures for this plugin.");
    }
    return this.callProcedure("updateIconData", iconData);
  }

  generateCallId() {
    if (this._win?.crypto?.getRandomValues) {
      const bytes = new Uint8Array(16);
      this._win.crypto.getRandomValues(bytes);
      const encode = this._win.btoa || globalThis.btoa;
      return encode(String.fromCharCode.apply(null, bytes));
    }
    return "call_" + Math.random().toString(36).substr(2, 9) + Date.now().toString(36);
  }

  callProcedure(procedure, params) {
    const payload = {
      apiVersion: 1,
      method: "callProcedure",
      callId: this.generateCallId(),
      procedure
    };
    if (params !== undefined) {
      payload.params = params;
    }
    return this.sendSyncMessage(payload);
  }

  sendSyncMessage(data) {
    const id = data.callId || data.method;
    return new Promise((resolve, reject) => {
      const timeoutId = setTimeout(() => {
        if (this._pendingRequests.has(id)) {
          this._pendingRequests.delete(id);
          if (typeof this._onTimeout === "function") {
            this._onTimeout(data);
          }
          reject(new Error(`Timeout waiting for response to "${data.procedure || data.method}"`));
        }
      }, this._timeoutMs);

      this._pendingRequests.set(id, { resolve, reject, timeoutId });
      this._sendPostMessage(data);
    });
  }

  handleResponse(data) {
    const id = data.callId || data.method;
    if (!this._pendingRequests.has(id)) {
      return false;
    }

    const { resolve, reject, timeoutId } = this._pendingRequests.get(id);
    clearTimeout(timeoutId);
    this._pendingRequests.delete(id);

    if (data.method === "error" || data.status === "error") {
      reject(new Error(formatOfsError(data)));
    } else {
      resolve(data.method === "callProcedureResult" ? (data.resultData || data.result || data) : data);
    }
    return true;
  }
}

// =============================================================================
// 4. AUTH
// =============================================================================

export class OfsAuth {
  constructor({ rpc, getApplications, fetchFn = globalThis.fetch }) {
    this._rpc = rpc;
    this._getApplications = getApplications;
    this._fetch = fetchFn;
    this._cachedTokens = {};
    this._cachedScopeTokens = {};
    this.environment = null;
  }

  setEnvironment(env) {
    if (env && typeof env === "object") {
      this.environment = { ...env };
    }
  }

  getEnvironment() {
    return this.environment;
  }

  async getAccessToken(appKey) {
    const apps = this._getApplications() || {};
    const key = appKey || Object.keys(apps)[0];
    if (!key) return null;

    if (this._cachedTokens[key]) {
      return this._cachedTokens[key];
    }

    const response = await this._rpc.callProcedure("getAccessToken", { applicationKey: key });

    const token =
      response?.token ||
      response?.accessToken ||
      (typeof response === "string" ? response : null);

    if (!token) {
      throw new Error(`OFS returned empty access token for application "${key}".`);
    }

    this._cachedTokens[key] = token;
    return token;
  }

  async getAccessTokenByScope(scope) {
    if (!scope || typeof scope !== "string") return null;

    if (this._cachedScopeTokens[scope]) {
      return this._cachedScopeTokens[scope];
    }

    const response = await this._rpc.callProcedure("getAccessTokenByScope", { scope });

    const token =
      response?.token ||
      response?.accessToken ||
      (typeof response === "string" ? response : null);

    if (!token) {
      throw new Error(`OFS returned empty access token for scope "${scope}".`);
    }

    this._cachedScopeTokens[scope] = token;
    return token;
  }

  async callRestApi(endpointUrl, appKey, options = {}) {
    const token = options.scope
      ? await this.getAccessTokenByScope(options.scope)
      : await this.getAccessToken(appKey);

    if (!token) {
      const target = options.scope ? `scope "${options.scope}"` : `application "${appKey}"`;
      throw new Error(`Cannot execute REST API: No token for ${target}.`);
    }

    const fetchOptions = {
      method: options.method || "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
        ...(options.headers || {})
      }
    };

    if (options.body) {
      fetchOptions.headers["Content-Type"] = "application/json";
      fetchOptions.body = typeof options.body === "string" ? options.body : JSON.stringify(options.body);
    }

    const fetchFn = this._fetch || globalThis.fetch;
    const response = await fetchFn(endpointUrl, fetchOptions);
    if (!response.ok) {
      let errorDetails = "";
      try {
        const errBody = await response.json();
        errorDetails = errBody.detail || errBody.title || JSON.stringify(errBody);
      } catch (_) {
        errorDetails = response.statusText;
      }
      throw new Error(`REST API HTTP ${response.status}: ${errorDetails}`);
    }

    return await response.json();
  }
}

// =============================================================================
// 5. BRIDGE
// =============================================================================

export class OfsBridge {
  constructor({
    tag = "TEST_HELLO_OFSC",
    defaultEntity = "activity",
    sendMessageAsJsObject = true,
    showHeader = true,
    enableBackButton = true,
    win = globalThis.window,
    storage = null,
    referrer = "",
    apiTimeout = 15000,
    fetchFn = globalThis.fetch
  } = {}) {
    this.tag = tag;
    this.defaultEntity = defaultEntity;
    this.entity = defaultEntity;
    this.sendMessageAsJsObject = sendMessageAsJsObject;
    this.showHeader = showHeader;
    this.enableBackButton = enableBackButton;

    this.win = win;
    this.storage = storage;
    this.referrer = referrer;

    this.openParams = null;
    this.openData = null;
    this.allowedProcedures = {};
    this.applications = {};
    this.environment = null;

    this._targetOrigin = null;
    this._initialized = false;
    this._listeners = new Map();
    this._boundMessageListener = this._messageListener.bind(this);

    this.rpc = new OfsRpc({
      sendPostMessage: (data) => this.sendPostMessage(data),
      win: this.win,
      timeoutMs: apiTimeout,
      onTimeout: (data) => this._emit("timeout", data)
    });

    this.auth = new OfsAuth({
      rpc: this.rpc,
      getApplications: () => this.applications,
      fetchFn
    });
  }

  on(eventName, handler) {
    if (!this._listeners.has(eventName)) {
      this._listeners.set(eventName, []);
    }
    this._listeners.get(eventName).push(handler);
  }

  off(eventName, handler) {
    const handlers = this._listeners.get(eventName);
    if (!handlers) return;
    const idx = handlers.indexOf(handler);
    if (idx !== -1) handlers.splice(idx, 1);
  }

  _emit(eventName, payload) {
    const handlers = this._listeners.get(eventName) || [];
    for (const fn of handlers) {
      fn(payload);
    }
  }

  async _emitAsync(eventName, payload) {
    const handlers = this._listeners.get(eventName) || [];
    for (const fn of handlers) {
      await fn(payload);
    }
  }

  _captureEnvironment(data) {
    if (data?.environment && typeof data.environment === "object") {
      this.environment = { ...data.environment };
      this.auth.setEnvironment(this.environment);
    }
  }

  init(pluginName) {
    if (this._initialized) {
      console.warn(`[OFS] Plugin already initialized with tag: ${this.tag}`);
      return;
    }
    this._initialized = true;
    this.tag = pluginName || this.tag || "TEST_HELLO_OFSC";

    const expectedOrigin = resolveExpectedOrigin({
      referrer: this.referrer,
      win: this.win
    });
    this._targetOrigin = isTrustedOrigin(expectedOrigin, this.win) ? expectedOrigin : null;

    this.win.addEventListener("message", this._boundMessageListener, false);

    this.sendPostMessage({
      apiVersion: 1,
      method: "ready",
      sendInitData: true,
      sendMessageAsJsObject: this.sendMessageAsJsObject,
      showHeader: this.showHeader,
      enableBackButton: this.enableBackButton
    });
  }

  async _messageListener(event) {
    // 1. Frame Source Security Check
    if (this.win.parent && this.win.parent !== this.win) {
      if (!event.source || event.source !== this.win.parent) {
        console.warn("[OFS Security Warning] Blocked message from unexpected source window (not window.parent).");
        return;
      }
    }

    // 2. Origin Security Check
    if (this._targetOrigin) {
      if (event.origin !== this._targetOrigin) {
        console.warn(`[OFS Security Warning] Blocked message from unauthorized origin: ${event.origin}`);
        return;
      }
    } else {
      if (!isTrustedOrigin(event.origin, this.win)) {
        console.error(`[OFS Security Error] Rejected message from untrusted origin: ${event.origin}`);
        return;
      }
      this._targetOrigin = event.origin;
    }

    let data;
    try {
      data = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
    } catch (err) {
      console.error("[OFS] Failed to parse incoming postMessage JSON:", err);
      return;
    }

    if (!data || typeof data !== "object" || !data.method) {
      return;
    }

    // 1. Check if this is a response to an ongoing callProcedure RPC
    if (this.rpc.handleResponse(data)) {
      return;
    }

    // 2. Handle standalone OFS lifecycle methods
    switch (data.method) {
      case "init":
        await this._handleInit(data);
        break;
      case "open":
        await this._handleOpen(data);
        break;
      case "updateResult":
        this._captureEnvironment(data);
        await this._emitAsync("updateResult", data);
        break;
      case "wakeup":
        this._captureEnvironment(data);
        await this._emitAsync("wakeup", data);
        break;
      case "error":
        console.error(`[OFS Core Error]: ${formatOfsError(data)}`, data);
        await this._emitAsync("error", data);
        break;
      default:
        console.info(`[OFS] Received unhandled message method: ${data.method}`);
        this._emit("unhandled", data);
    }
  }

  async _handleInit(data) {
    try {
      this._captureEnvironment(data);
      if (this.storage) {
        await this.storage.setValue(`${this.tag}_metadata`, JSON.stringify(data));
      }
      if (data.applications) {
        this.applications = data.applications;
      }
    } catch (err) {
      console.warn("[OFS] Error saving init metadata:", err.message);
    } finally {
      this.sendPostMessage({ apiVersion: 1, method: "initEnd" });
      this._emit("init", data);
    }
  }

  async _handleOpen(data) {
    this.openData = data;
    this.entity = data.entity || this.defaultEntity || "activity";
    this.openParams = data.openParams || {};
    this.allowedProcedures = data.allowedProcedures || {};
    this.rpc.setAllowedProcedures(this.allowedProcedures);
    this._captureEnvironment(data);

    try {
      if (this.storage) {
        const metadataStr = await this.storage.getValue(`${this.tag}_metadata`);
        if (metadataStr) {
          try {
            const parsed = JSON.parse(metadataStr);
            this.applications = parsed.applications || parsed.data?.applications || this.applications;
          } catch (jsonErr) {
            console.warn("[OFS] Corrupted metadata in storage, resetting:", jsonErr.message);
          }
        }
      }

      const appKeys = Object.keys(this.applications);
      if (appKeys.length > 0) {
        await Promise.all(
          appKeys.map((key) =>
            this.auth.getAccessToken(key).catch((err) => {
              console.warn(`[OFS Auth] Could not pre-fetch token for "${key}":`, err.message);
            })
          )
        );
      }
    } catch (error) {
      console.error("[OFS] Error during open phase:", error);
    } finally {
      await this._emitAsync("open", data);
    }
  }

  sendPostMessage(data) {
    const isDiscovery = data && data.method === "ready";
    const targetOrigin = this._targetOrigin || (isDiscovery ? "*" : null);

    if (!targetOrigin) {
      console.error(`[OFS Security] Blocked privileged message dispatch (${data?.method || "unknown"}): parent origin is unverified.`);
      return false;
    }

    if (targetOrigin === "*") {
      console.warn("[OFS Security] Initial 'ready' handshake sent with wildcard '*' origin. Target origin will lock upon first verified host message.");
    }

    if (this.win.parent && this.win.parent !== this.win) {
      const wirePayload = this.sendMessageAsJsObject ? data : JSON.stringify(data);
      this.win.parent.postMessage(wirePayload, targetOrigin);
      return true;
    } else {
      console.info("[OFS Mock/Standalone] Outgoing message:", data);
      return false;
    }
  }

  sendUpdate(payload = {}) {
    this.sendPostMessage({
      apiVersion: 1,
      method: "update",
      ...payload
    });
  }

  sendClose(payloadOrOptions, backScreen) {
    if (Array.isArray(payloadOrOptions)) {
      const payload = {
        apiVersion: 1,
        method: "close",
        actions: payloadOrOptions
      };
      if (backScreen && backScreen !== "default") {
        payload.backScreen = backScreen;
      }
      return this.sendPostMessage(payload);
    }

    if (payloadOrOptions && typeof payloadOrOptions === "object") {
      const {
        entity,
        entityId,
        properties,
        actions,
        backScreen: navScreen,
        backPluginLabel,
        backPluginOpenParams
      } = payloadOrOptions;

      const payload = {
        apiVersion: 1,
        method: "close"
      };

      if (navScreen && navScreen !== "default") {
        payload.backScreen = navScreen;
      }

      const validId = Boolean(entityId && entityId !== "default");
      const hasProps = Boolean(properties && typeof properties === "object" && Object.keys(properties).length > 0);

      if (entity && validId && hasProps) {
        if (entity === "activityList") {
          payload.activityList = { [entityId]: { aid: entityId, ...properties } };
        } else if (entity === "inventoryList") {
          payload.inventoryList = { [entityId]: { invid: entityId, ...properties } };
        } else if (entity === "inventory") {
          payload.inventory = { invid: entityId, ...properties };
        } else if (entity === "resource") {
          payload.resource = { pid: entityId, ...properties };
        } else {
          payload.activity = { aid: entityId, ...properties };
        }
      }

      if (actions !== undefined) payload.actions = actions;
      if (backPluginLabel !== undefined) payload.backPluginLabel = backPluginLabel;
      if (backPluginOpenParams !== undefined) payload.backPluginOpenParams = backPluginOpenParams;

      return this.sendPostMessage(payload);
    }

    const payload = {
      apiVersion: 1,
      method: "close"
    };
    if (backScreen && backScreen !== "default") {
      payload.backScreen = backScreen;
    }
    return this.sendPostMessage(payload);
  }

  close(actions, backScreen = "default") {
    this.sendClose(actions, backScreen);
  }

  async scanBarcode() {
    if (!this.rpc.isProcedureAllowed("scanBarcode")) {
      throw new Error("Barcode scanner is not enabled in Allowed Procedures for this plugin.");
    }
    return await this.rpc.callProcedure("scanBarcode");
  }

  getAccessToken(appKey) {
    return this.auth.getAccessToken(appKey);
  }

  getAccessTokenByScope(scope) {
    return this.auth.getAccessTokenByScope(scope);
  }

  callRestApi(endpointUrl, appKey, options) {
    return this.auth.callRestApi(endpointUrl, appKey, options);
  }
}
