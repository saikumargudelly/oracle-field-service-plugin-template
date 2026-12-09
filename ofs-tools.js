/**
 * Oracle Field Service (OFS) Plugin Tool Registry — Consolidated ES Module.
 * Contains all 7 opt-in, allowedProcedures-gated tool placements:
 *   - barcode, camera, location, signature, handoff, parts, restClient
 */

// =============================================================================
// 1. BARCODE SCANNER (scanBarcode)
// =============================================================================

const barcode = {
  id: "barcode",
  label: "Barcode Scanner",
  requiredProcedure: "scanBarcode",

  isAvailable(ctx) {
    return ctx.bridge.rpc.isProcedureAllowed("scanBarcode");
  },

  mount(container, ctx) {
    const available = this.isAvailable(ctx);

    container.innerHTML = `
      <div class="ofs-stack">
        <div class="ofs-row">
          <button type="button" class="ofs-btn ofs-btn--primary" data-role="scan-btn" ${available ? "" : "disabled"}>
            Scan Barcode
          </button>
          <input type="text" class="ofs-input" data-role="scan-result" placeholder="Scanned barcode text" readonly>
        </div>
        ${available ? "" : '<p class="ofs-hint">Requires <code>scanBarcode</code> in Allowed Procedures (OFS Mobile).</p>'}
      </div>
    `;

    const scanBtn = container.querySelector('[data-role="scan-btn"]');
    const input = container.querySelector('[data-role="scan-result"]');

    if (scanBtn) {
      scanBtn.addEventListener("click", async () => {
        ctx.setLoading(true);
        try {
          const result = await ctx.bridge.scanBarcode();

          if (result && (result.cancelled === true || result.cancelled === "true")) {
            ctx.showToast("Barcode scan cancelled", "info");
            return;
          }

          if (result && typeof result.text === "string" && result.text.trim()) {
            const text = result.text.trim();
            if (input) input.value = text;
            ctx.setToolValue?.("barcode", text);
            ctx.showToast(`Scanned: ${text}`, "success");
          } else {
            ctx.showToast("No barcode text detected in response", "warning");
          }
        } catch (error) {
          ctx.showToast(`Scan failed: ${error.message}`, "error");
        } finally {
          ctx.setLoading(false);
        }
      });
    }
  }
};

// =============================================================================
// 2. CAMERA / PHOTO CAPTURE (takePhoto + web file input fallback)
// NOTE: Captures & previews the photo only. To persist it to OFS on submit,
// bind the data URL to a [data-ofs-field="YOUR_PROPERTY"] input (file/image property)
// or include it in bridge.sendClose() actions.
// =============================================================================

const camera = {
  id: "camera",
  label: "Camera / Photo",
  requiredProcedure: "takePhoto",

  isAvailable(ctx) {
    return ctx.bridge.rpc.isProcedureAllowed("takePhoto") || typeof ctx.doc?.createElement === "function";
  },

  mount(container, ctx) {
    const nativeAllowed = ctx.bridge.rpc.isProcedureAllowed("takePhoto");
    const hasProp = Boolean(ctx.config?.propertyMap?.photo);

    container.innerHTML = `
      <div class="ofs-stack">
        <div class="ofs-row">
          <button type="button" class="ofs-btn ofs-btn--primary" data-role="photo-btn">
            ${nativeAllowed ? "Take Photo (Native)" : "Capture / Upload Photo"}
          </button>
          <input type="file" accept="image/*" capture="environment" data-role="photo-file" style="display:none;">
          <span class="ofs-hint" data-role="photo-status">${nativeAllowed ? "Native takePhoto ready" : "Web file fallback"}</span>
        </div>
        <img data-role="photo-preview" class="ofs-preview" alt="Captured preview" style="display:none;">
        ${hasProp ? "" : '<p class="ofs-hint">Captured locally — set <code>PLUGIN_CONFIG.propertyMap.photo</code> + OFSC Available Properties to save.</p>'}
      </div>
    `;

    const photoBtn = container.querySelector('[data-role="photo-btn"]');
    const fileInput = container.querySelector('[data-role="photo-file"]');
    const statusEl = container.querySelector('[data-role="photo-status"]');
    const previewEl = container.querySelector('[data-role="photo-preview"]');

    const showPreview = (dataUrl, label) => {
      if (previewEl && dataUrl) {
        previewEl.src = dataUrl;
        previewEl.style.display = "block";
      }
      if (statusEl) statusEl.textContent = label;
    };

    if (photoBtn) {
      photoBtn.addEventListener("click", async () => {
        if (ctx.bridge.rpc.isProcedureAllowed("takePhoto")) {
          ctx.setLoading(true);
          try {
            const result = await ctx.bridge.rpc.callProcedure("takePhoto", {
              quality: 80,
              targetWidth: 1024,
              targetHeight: 1024
            });
            if (result && (result.cancelled === true || result.cancelled === "true")) {
              ctx.showToast("Photo capture cancelled", "info");
              return;
            }
            if (result?.photo && typeof Blob !== "undefined" && result.photo instanceof Blob) {
              const fileName = `photo_${Date.now()}.jpg`;
              ctx.setToolValue?.("photo", { fileName, fileContents: result.photo });
              const previewUrl = typeof URL !== "undefined" && URL.createObjectURL ? URL.createObjectURL(result.photo) : "";
              showPreview(previewUrl, `Photo captured (${Math.round(result.photo.size / 1024)} KB)`);
              ctx.showToast("Photo captured", "success");
            } else {
              const imgData = result?.image || result?.dataUrl || result?.base64;
              if (imgData) {
                const src = imgData.startsWith("data:") ? imgData : `data:image/jpeg;base64,${imgData}`;
                showPreview(src, "Photo captured (native)");
                ctx.showToast("Photo captured", "success");
              } else {
                ctx.showToast("No image data returned", "warning");
              }
            }
          } catch (error) {
            ctx.showToast(`Photo failed: ${error.message}`, "error");
          } finally {
            ctx.setLoading(false);
          }
        } else if (fileInput) {
          fileInput.click();
        }
      });
    }

    if (fileInput) {
      fileInput.addEventListener("change", (event) => {
        const file = event.target.files?.[0];
        if (!file) return;
        ctx.setToolValue?.("photo", { fileName: file.name || `photo_${Date.now()}.jpg`, fileContents: file });
        const reader = new FileReader();
        reader.onload = () => {
          showPreview(String(reader.result || ""), `Selected: ${file.name}`);
          ctx.showToast(`Photo loaded: ${file.name}`, "success");
        };
        reader.readAsDataURL(file);
      });
    }
  }
};

// =============================================================================
// 3. GPS LOCATION (HTML5 navigator.geolocation)
// =============================================================================

function getCurrentCoordinates(nav) {
  return new Promise((resolve, reject) => {
    if (!nav?.geolocation) {
      reject(new Error("Geolocation is not supported by this browser/device."));
      return;
    }

    nav.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy
        });
      },
      (error) => {
        let msg = "Unknown location error";
        switch (error.code) {
          case error.PERMISSION_DENIED:
            msg = "Location permission was denied by the user.";
            break;
          case error.POSITION_UNAVAILABLE:
            msg = "Location information is unavailable.";
            break;
          case error.TIMEOUT:
            msg = "Location request timed out.";
            break;
        }
        reject(new Error(msg));
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  });
}

const location = {
  id: "location",
  label: "GPS Location",

  isAvailable(ctx) {
    return Boolean(ctx.nav?.geolocation);
  },

  mount(container, ctx) {
    const available = this.isAvailable(ctx);

    container.innerHTML = `
      <div class="ofs-stack">
        <div class="ofs-row">
          <button type="button" class="ofs-btn ofs-btn--primary" data-role="loc-btn" ${available ? "" : "disabled"}>
            Get GPS Location
          </button>
          <input type="text" class="ofs-input" data-role="loc-result" placeholder="Latitude, Longitude" readonly>
        </div>
        ${available ? "" : '<p class="ofs-hint">Geolocation API is not supported by this browser/device.</p>'}
      </div>
    `;

    const locBtn = container.querySelector('[data-role="loc-btn"]');
    const input = container.querySelector('[data-role="loc-result"]');

    if (locBtn) {
      locBtn.addEventListener("click", async () => {
        ctx.setLoading(true);
        try {
          const result = await getCurrentCoordinates(ctx.nav);
          if (input && result) {
            input.value = `${result.latitude.toFixed(6)}, ${result.longitude.toFixed(6)} (±${Math.round(result.accuracy)}m)`;
            ctx.setToolValue?.("location", `${result.latitude.toFixed(6)},${result.longitude.toFixed(6)}`);
            ctx.showToast("Location retrieved successfully", "success");
          }
        } catch (error) {
          ctx.showToast(`Location failed: ${error.message}`, "error");
        } finally {
          ctx.setLoading(false);
        }
      });
    }
  }
};

// =============================================================================
// 4. SIGNATURE PAD (Zero-dependency HTML5 <canvas>)
// NOTE: Exports a Base64 PNG data URL for preview only. To persist it to OFS on submit,
// add data-ofs-field="YOUR_SIGNATURE_PROPERTY" to the output input (or wire it into
// bridge.sendClose() actions) and ensure that property is configured in OFS.
// =============================================================================

const signature = {
  id: "signature",
  label: "Signature Pad",

  isAvailable(ctx) {
    return typeof ctx.doc?.createElement === "function";
  },

  mount(container, ctx) {
    const hasProp = Boolean(ctx.config?.propertyMap?.signature);

    container.innerHTML = `
      <div class="ofs-stack">
        <canvas class="ofs-canvas" data-role="sig-canvas" width="380" height="120"></canvas>
        <div class="ofs-row">
          <button type="button" class="ofs-btn ofs-btn--secondary ofs-btn--sm" data-role="sig-clear">Clear</button>
          <button type="button" class="ofs-btn ofs-btn--primary ofs-btn--sm" data-role="sig-save">Export Base64</button>
        </div>
        <input type="text" class="ofs-input" data-role="sig-output" placeholder="data:image/png;base64,..." readonly>
        ${hasProp ? "" : '<p class="ofs-hint">Captured locally — set <code>PLUGIN_CONFIG.propertyMap.signature</code> + OFSC Available Properties to save.</p>'}
      </div>
    `;

    const canvas = container.querySelector('[data-role="sig-canvas"]');
    const clearBtn = container.querySelector('[data-role="sig-clear"]');
    const saveBtn = container.querySelector('[data-role="sig-save"]');
    const output = container.querySelector('[data-role="sig-output"]');

    if (!canvas || typeof canvas.getContext !== "function") return;
    const g = canvas.getContext("2d");
    if (!g) return;

    g.lineWidth = 2;
    g.lineCap = "round";
    g.strokeStyle = "#2c2a29";

    let drawing = false;
    let hasInk = false;

    const getPos = (e) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) / (rect.width || 1)) * canvas.width,
        y: ((e.clientY - rect.top) / (rect.height || 1)) * canvas.height
      };
    };

    canvas.addEventListener("pointerdown", (e) => {
      drawing = true;
      hasInk = true;
      const pos = getPos(e);
      g.beginPath();
      g.moveTo(pos.x, pos.y);
      if (canvas.setPointerCapture) {
        try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
      }
    });

    canvas.addEventListener("pointermove", (e) => {
      if (!drawing) return;
      const pos = getPos(e);
      g.lineTo(pos.x, pos.y);
      g.stroke();
    });

    const stopDrawing = () => {
      drawing = false;
    };
    canvas.addEventListener("pointerup", stopDrawing);
    canvas.addEventListener("pointercancel", stopDrawing);

    if (clearBtn) {
      clearBtn.addEventListener("click", () => {
        g.clearRect(0, 0, canvas.width, canvas.height);
        hasInk = false;
        if (output) output.value = "";
      });
    }

    if (saveBtn) {
      saveBtn.addEventListener("click", () => {
        if (!hasInk) {
          ctx.showToast("Please draw a signature first", "warning");
          return;
        }
        const dataUrl = canvas.toDataURL("image/png");
        if (dataUrl.length > 102400) {
          ctx.showToast("Signature exceeds 200 KB (102,400 chars) Oracle limit. Please clear and draw a simpler signature.", "error");
          return;
        }
        if (output) output.value = dataUrl;
        ctx.setToolValue?.("signature", dataUrl);
        ctx.showToast("Signature exported as Base64 PNG", "success");
      });
    }
  }
};

// =============================================================================
// 5. HANDOFF & DEVICE ACTIONS (openLink, share, print)
// =============================================================================

const handoff = {
  id: "handoff",
  label: "Handoff & Actions",

  isAvailable(ctx) {
    const rpc = ctx.bridge.rpc;
    return (
      rpc.isProcedureAllowed("openLink") ||
      rpc.isProcedureAllowed("share") ||
      rpc.isProcedureAllowed("print") ||
      typeof ctx.win?.print === "function"
    );
  },

  mount(container, ctx) {
    const canOpenLink = ctx.bridge.rpc.isProcedureAllowed("openLink");
    const canShare = ctx.bridge.rpc.isProcedureAllowed("share");
    const canPrintProc = ctx.bridge.rpc.isProcedureAllowed("print");
    const canPrintFallback = typeof ctx.win?.print === "function";

    container.innerHTML = `
      <div class="ofs-stack">
        <div class="ofs-row">
          <input type="text" class="ofs-input" data-role="handoff-url" value="https://docs.oracle.com" placeholder="https://...">
          <button type="button" class="ofs-btn ofs-btn--primary" data-role="open-link-btn" ${canOpenLink ? "" : "disabled"}>Open Link</button>
        </div>
        <div class="ofs-row">
          <button type="button" class="ofs-btn ofs-btn--secondary ofs-btn--sm" data-role="share-btn" ${canShare ? "" : "disabled"}>Share Summary</button>
          <button type="button" class="ofs-btn ofs-btn--secondary ofs-btn--sm" data-role="print-btn" ${canPrintProc || canPrintFallback ? "" : "disabled"}>
            ${canPrintProc ? "Print (Native)" : "Print (Browser)"}
          </button>
        </div>
      </div>
    `;

    const urlInput = container.querySelector('[data-role="handoff-url"]');
    const openLinkBtn = container.querySelector('[data-role="open-link-btn"]');
    const shareBtn = container.querySelector('[data-role="share-btn"]');
    const printBtn = container.querySelector('[data-role="print-btn"]');

    if (openLinkBtn) {
      openLinkBtn.addEventListener("click", async () => {
        const url = urlInput?.value?.trim();
        if (!url) return;
        ctx.setLoading(true);
        try {
          await ctx.bridge.rpc.callProcedure("openLink", { url });
          ctx.showToast("External link opened", "success");
        } catch (error) {
          ctx.showToast(`openLink failed: ${error.message}`, "error");
        } finally {
          ctx.setLoading(false);
        }
      });
    }

    if (shareBtn) {
      shareBtn.addEventListener("click", async () => {
        ctx.setLoading(true);
        try {
          await ctx.bridge.rpc.callProcedure("share", {
            title: `OFS ${ctx.bridge.entity || "activity"}`,
            text: `Plugin ${ctx.bridge.tag} update`
          });
          ctx.showToast("Shared via OFS host", "success");
        } catch (error) {
          ctx.showToast(`share failed: ${error.message}`, "error");
        } finally {
          ctx.setLoading(false);
        }
      });
    }

    if (printBtn) {
      printBtn.addEventListener("click", async () => {
        if (ctx.bridge.rpc.isProcedureAllowed("print")) {
          ctx.setLoading(true);
          try {
            await ctx.bridge.rpc.callProcedure("print", {});
            ctx.showToast("Print job dispatched", "success");
          } catch (error) {
            ctx.showToast(`print failed: ${error.message}`, "error");
          } finally {
            ctx.setLoading(false);
          }
        } else if (typeof ctx.win?.print === "function") {
          ctx.win.print();
        }
      });
    }
  }
};

// =============================================================================
// 6. PARTS CATALOG (searchParts & getPartsCatalogStructure)
// =============================================================================

const parts = {
  id: "parts",
  label: "Parts Catalog",
  requiredProcedure: "searchParts",

  isAvailable(ctx) {
    return ctx.bridge.rpc.isProcedureAllowed("searchParts");
  },

  mount(container, ctx) {
    const available = this.isAvailable(ctx);

    container.innerHTML = `
      <div class="ofs-stack">
        <div class="ofs-row">
          <input type="text" class="ofs-input" data-role="parts-query" placeholder="Search part SKU or name..." ${available ? "" : "disabled"}>
          <button type="button" class="ofs-btn ofs-btn--primary" data-role="parts-search-btn" ${available ? "" : "disabled"}>Search</button>
        </div>
        <div class="ofs-row">
          <button type="button" class="ofs-btn ofs-btn--secondary ofs-btn--sm" data-role="parts-catalog-btn" ${available ? "" : "disabled"}>Catalog Structure</button>
        </div>
        <pre class="ofs-pre" data-role="parts-output" style="display:none;"></pre>
        ${available ? "" : '<p class="ofs-hint">Requires <code>searchParts</code> in Allowed Procedures.</p>'}
      </div>
    `;

    const queryInput = container.querySelector('[data-role="parts-query"]');
    const searchBtn = container.querySelector('[data-role="parts-search-btn"]');
    const catalogBtn = container.querySelector('[data-role="parts-catalog-btn"]');
    const outputEl = container.querySelector('[data-role="parts-output"]');

    const renderResult = (res) => {
      if (outputEl) {
        outputEl.style.display = "block";
        outputEl.textContent = JSON.stringify(res, null, 2);
      }
    };

    if (searchBtn) {
      searchBtn.addEventListener("click", async () => {
        ctx.setLoading(true);
        try {
          const res = await ctx.bridge.rpc.callProcedure("searchParts", {
            query: queryInput?.value?.trim() || ""
          });
          renderResult(res);
          ctx.showToast("Parts search completed", "success");
        } catch (error) {
          ctx.showToast(`searchParts failed: ${error.message}`, "error");
        } finally {
          ctx.setLoading(false);
        }
      });
    }

    if (catalogBtn) {
      catalogBtn.addEventListener("click", async () => {
        ctx.setLoading(true);
        try {
          const res = await ctx.bridge.rpc.callProcedure("getPartsCatalogStructure");
          renderResult(res);
          ctx.showToast("Loaded parts catalog structure", "success");
        } catch (error) {
          ctx.showToast(`Catalog failed: ${error.message}`, "error");
        } finally {
          ctx.setLoading(false);
        }
      });
    }
  }
};

// =============================================================================
// 7. REST API CLIENT (getAccessTokenByScope / getAccessToken + CORS note)
// =============================================================================

const restClient = {
  id: "restClient",
  label: "REST API Client",

  isAvailable(ctx) {
    return (
      ctx.bridge.rpc.isProcedureAllowed("getAccessTokenByScope") ||
      Object.keys(ctx.bridge.applications || {}).length > 0
    );
  },

  mount(container, ctx) {
    const scopeAllowed = ctx.bridge.rpc.isProcedureAllowed("getAccessTokenByScope");
    const appKeys = Object.keys(ctx.bridge.applications || {});
    const defaultApp = appKeys[0] || "ofs_rest_api";

    container.innerHTML = `
      <div class="ofs-stack">
        <p class="ofs-hint">CORS Notice: Target REST endpoints must allow the plugin origin in OFS Configuration &rarr; Applications or proxy via OIC.</p>
        <input type="text" class="ofs-input" data-role="rest-url" placeholder="https://<instance>.fs.ocs.oraclecloud.com/rest/ofscCore/v1/...">
        <div class="ofs-row">
          <input type="text" class="ofs-input" data-role="rest-auth-key" value="${scopeAllowed ? "ofsc:activity:read" : defaultApp}" placeholder="${scopeAllowed ? "OAuth scope" : "Application key"}">
          <button type="button" class="ofs-btn ofs-btn--primary" data-role="rest-send-btn">GET</button>
        </div>
        <pre class="ofs-pre" data-role="rest-output" style="display:none;"></pre>
      </div>
    `;

    const urlInput = container.querySelector('[data-role="rest-url"]');
    const authKeyInput = container.querySelector('[data-role="rest-auth-key"]');
    const sendBtn = container.querySelector('[data-role="rest-send-btn"]');
    const outputEl = container.querySelector('[data-role="rest-output"]');

    if (sendBtn) {
      sendBtn.addEventListener("click", async () => {
        const url = urlInput?.value?.trim();
        const keyOrScope = authKeyInput?.value?.trim();
        if (!url) {
          ctx.showToast("Enter a REST endpoint URL", "warning");
          return;
        }
        ctx.setLoading(true);
        try {
          const useScope = ctx.bridge.rpc.isProcedureAllowed("getAccessTokenByScope");
          const data = useScope
            ? await ctx.bridge.callRestApi(url, undefined, { scope: keyOrScope })
            : await ctx.bridge.callRestApi(url, keyOrScope);
          if (outputEl) {
            outputEl.style.display = "block";
            outputEl.textContent = JSON.stringify(data, null, 2);
          }
          ctx.showToast("REST request succeeded", "success");
        } catch (error) {
          if (outputEl) {
            outputEl.style.display = "block";
            outputEl.textContent = error.message;
          }
          ctx.showToast(`REST failed: ${error.message}`, "error");
        } finally {
          ctx.setLoading(false);
        }
      });
    }
  }
};

export const TOOL_REGISTRY = {
  barcode,
  camera,
  location,
  signature,
  handoff,
  parts,
  restClient
};
