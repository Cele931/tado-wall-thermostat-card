/**
 * Tado Wall Thermostat Card for Home Assistant
 * Standalone Web Component – no external dependencies or helpers required.
 */

const CARD_VERSION = "1.0.3";

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizeMaxWidth(value) {
  const num = parseFloat(String(value ?? ""));
  return Number.isFinite(num) && num > 0 ? `${num}px` : "none";
}

const BIG_DIGITS = {
  "0": ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  "3": ["01110", "10001", "00001", "00110", "00001", "10001", "01110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["01110", "10000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00001", "01110"],
  "O": ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  "F": ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
};

const SMALL_DIGITS = {
  "0": ["111", "101", "101", "101", "111"],
  "1": ["010", "110", "010", "010", "111"],
  "2": ["111", "001", "111", "100", "111"],
  "3": ["111", "001", "111", "001", "111"],
  "4": ["101", "101", "111", "001", "001"],
  "5": ["111", "100", "111", "001", "111"],
  "6": ["111", "100", "111", "101", "111"],
  "7": ["111", "001", "010", "010", "010"],
  "8": ["111", "101", "111", "101", "111"],
  "9": ["111", "101", "111", "001", "111"],
};

class TadoWallThermostatCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._config = {};
    this._hass = null;
    this._editMode = false;
    this._timeoutId = null;
    this._holdTimer = null;
    this._holdTriggered = false;
    this._lastRenderKey = null;
  }

  static getConfigElement() {
    return document.createElement("tado-wall-thermostat-card-editor");
  }

  static getStubConfig(hass) {
    const climateEntity = Object.keys(hass?.states || {}).find((id) =>
      id.startsWith("climate.")
    );
    return {
      entity: climateEntity || "climate.living_room",
      name: "",
      brand_label: "tado°",
      timeout: 12,
      step: 0.5,
      max_width: "265px",
    };
  }

  setConfig(config) {
    if (!config || !config.entity) {
      throw new Error("Bitte wähle eine Climate-Entität (entity) aus.");
    }
    this._config = {
      brand_label: "tado°",
      timeout: 12,
      step: 0.5,
      max_width: "265px",
      ...config,
    };
    this._lastRenderKey = null;
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    const stateObj = hass?.states?.[this._config.entity];
    const key = stateObj
      ? `${stateObj.state}|${stateObj.attributes.current_temperature}|${stateObj.attributes.temperature}|${stateObj.attributes.hvac_action}|${stateObj.attributes.friendly_name}|${this._editMode}`
      : `missing|${this._editMode}`;

    if (key !== this._lastRenderKey) {
      this._lastRenderKey = key;
      this._render();
    }
  }

  getCardSize() {
    return 4;
  }

  getGridOptions() {
    return {
      columns: 6,
      min_columns: 4,
      rows: 4,
      min_rows: 3,
    };
  }

  disconnectedCallback() {
    this._clearTimeout();
    this._clearHoldTimer();
  }

  _clearTimeout() {
    if (this._timeoutId) {
      clearTimeout(this._timeoutId);
      this._timeoutId = null;
    }
  }

  _clearHoldTimer() {
    if (this._holdTimer) {
      clearTimeout(this._holdTimer);
      this._holdTimer = null;
    }
  }

  _resetEditTimeout() {
    this._clearTimeout();
    const sec = Number(this._config.timeout) || 12;
    this._timeoutId = setTimeout(() => {
      this._editMode = false;
      this._lastRenderKey = null;
      this._render();
    }, sec * 1000);
  }

  _toggleEditMode() {
    this._editMode = !this._editMode;
    if (this._editMode) {
      this._resetEditTimeout();
    } else {
      this._clearTimeout();
    }
    this._lastRenderKey = null;
    this._render();
  }

  _togglePower() {
    if (!this._hass || !this._config.entity) return;
    const stateObj = this._hass.states[this._config.entity];
    if (!stateObj) return;
    const nextMode = stateObj.state === "off" ? "heat" : "off";
    this._hass.callService("climate", "set_hvac_mode", {
      entity_id: this._config.entity,
      hvac_mode: nextMode,
    });
  }

  _stepTemperature(delta) {
    if (!this._hass || !this._config.entity || !this._editMode) return;
    const stateObj = this._hass.states[this._config.entity];
    if (!stateObj) return;

    const minT = parseFloat(stateObj.attributes.min_temp);
    const maxT = parseFloat(stateObj.attributes.max_temp);
    const lo = isNaN(minT) ? 5 : minT;
    const hi = isNaN(maxT) ? 25 : maxT;

    const curTarget = parseFloat(stateObj.attributes.temperature);
    const curTemp = parseFloat(stateObj.attributes.current_temperature);
    const base = !isNaN(curTarget) ? curTarget : !isNaN(curTemp) ? curTemp : 20;
    const nextTemp = Math.min(hi, Math.max(lo, Math.round((base + delta) * 10) / 10));

    if (stateObj.state === "off") {
      this._hass.callService("climate", "set_hvac_mode", {
        entity_id: this._config.entity,
        hvac_mode: "heat",
      });
    }

    this._hass.callService("climate", "set_temperature", {
      entity_id: this._config.entity,
      temperature: nextTemp,
    });

    this._resetEditTimeout();
  }

  _openMoreInfo() {
    let targetEntity = this._config.entity;
    if (this._editMode && this._config.soll_sensor) {
      targetEntity = this._config.soll_sensor;
    } else if (!this._editMode && this._config.ist_sensor) {
      targetEntity = this._config.ist_sensor;
    }
    this.dispatchEvent(
      new CustomEvent("hass-more-info", {
        bubbles: true,
        composed: true,
        detail: { entityId: targetEntity },
      })
    );
  }

  _buildMatrixSvg(stateObj) {
    const edit = this._editMode;
    const isOff = stateObj?.state === "off";
    const rawVal = edit
      ? stateObj?.attributes?.temperature
      : stateObj?.attributes?.current_temperature;
    const val = parseFloat(rawVal);

    const shadow = [];
    const bloom = [];
    const core = [];
    const shadowCol = edit ? "rgba(24, 30, 28, 0.56)" : "rgba(28, 36, 34, 0.48)";
    const bloomCol = edit
      ? "rgba(255, 244, 226, 0.96)"
      : "rgba(255, 255, 255, 0.88)";

    const addDot = (x, y, r) => {
      shadow.push(
        `<circle cx="${x}" cy="${(Number(y) + 0.7).toFixed(2)}" r="${(
          r + 0.9
        ).toFixed(2)}" fill="${shadowCol}" />`
      );
      bloom.push(
        `<circle cx="${x}" cy="${y}" r="${(r + 0.55).toFixed(
          2
        )}" fill="${bloomCol}" />`
      );
      core.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="#FFFFFF" />`);
    };

    const drawGrid = (map, ch, x0, y0, step, r) => {
      const g = map[ch];
      if (!g) return;
      for (let row = 0; row < g.length; row++) {
        for (let col = 0; col < g[row].length; col++) {
          if (g[row][col] === "1") {
            addDot(
              (x0 + col * step).toFixed(1),
              (y0 + row * step).toFixed(1),
              r
            );
          }
        }
      }
    };

    if (edit && isOff) {
      drawGrid(BIG_DIGITS, "O", 10, 10, 6.8, 2.55);
      drawGrid(BIG_DIGITS, "F", 50, 10, 6.8, 2.55);
      drawGrid(BIG_DIGITS, "F", 90, 10, 6.8, 2.55);
    } else if (isNaN(val)) {
      drawGrid(BIG_DIGITS, "-", 28, 10, 7, 2.6);
      drawGrid(BIG_DIGITS, "-", 68, 10, 7, 2.6);
    } else {
      const rounded = Math.round(val * 10) / 10;
      const parts = rounded.toFixed(1).split(".");
      const intStr = parts[0].padStart(2, " ");
      const decChar = parts[1];

      drawGrid(BIG_DIGITS, intStr[0], 10, 10, 7, 2.65);
      drawGrid(BIG_DIGITS, intStr[1], 52, 10, 7, 2.65);
      addDot("92.5", "52.0", 2.5);
      [
        [106.5, 10],
        [112, 10],
        [106.5, 15.5],
        [112, 15.5],
      ].forEach(([x, y]) => {
        addDot(x.toFixed(1), y.toFixed(1), 2.05);
      });
      drawGrid(SMALL_DIGITS, decChar, 104, 30, 5.5, 2.1);
    }

    return `
      <svg viewBox="0 0 130 62" class="matrix-svg">
        <g style="filter:blur(1.0px);">${shadow.join("")}</g>
        <g style="filter:blur(2.0px);">${bloom.join("")}</g>
        <g>${core.join("")}</g>
      </svg>`;
  }

  _render() {
    if (!this.shadowRoot) return;
    const stateObj = this._hass?.states?.[this._config.entity];
    const roomName =
      this._config.name || stateObj?.attributes?.friendly_name || this._config.entity;
    const brandLabel = this._config.brand_label ?? "tado°";
    const maxWidth = normalizeMaxWidth(this._config.max_width || "265px");
    const step = Number(this._config.step) || 0.5;

    const edit = this._editMode;
    const heating = stateObj?.attributes?.hvac_action === "heating";
    const isOff = stateObj?.state === "off";

    let badgeHtml = "";
    if (edit) {
      badgeHtml = `<span class="badge badge-soll">SOLL</span>`;
    } else if (heating) {
      badgeHtml = `<span class="badge badge-heat"><span class="heat-dot"></span>HEIZT</span>`;
    } else if (isOff) {
      badgeHtml = `<span class="badge badge-off">AUS</span>`;
    }

    const cardShadow = edit
      ? "0 14px 30px rgba(0,0,0,0.46), 0 0 24px rgba(255,255,255,0.32), inset 0 2px 3px rgba(255,255,255,0.76), inset 0 -6px 12px rgba(0,0,0,0.16)"
      : heating
      ? "0 14px 30px rgba(0,0,0,0.44), 0 0 22px rgba(255,120,30,0.38), inset 0 2px 3px rgba(255,255,255,0.74), inset 0 -6px 12px rgba(0,0,0,0.16)"
      : "0 14px 28px rgba(0,0,0,0.40), inset 0 2px 3px rgba(255,255,255,0.72), inset 0 -6px 12px rgba(0,0,0,0.15)";

    this.shadowRoot.innerHTML = `
      <style>
        :host {
          display: block;
          width: 100%;
          max-width: ${maxWidth};
          margin: 0 auto;
        }
        .card {
          width: 100%;
          aspect-ratio: 1 / 1;
          min-height: 235px;
          box-sizing: border-box;
          background:
            radial-gradient(ellipse 72% 44% at 50% 45%, rgba(42, 50, 48, 0.24) 0%, rgba(42, 50, 48, 0.08) 58%, transparent 100%),
            linear-gradient(155deg, #D6DAD8 0%, #C1C7C4 54%, #B0B7B4 100%);
          border-radius: 30px;
          border: 1px solid rgba(255, 255, 255, 0.65);
          padding: 18px 18px 16px 18px;
          box-shadow: ${cardShadow};
          display: grid;
          grid-template-areas:
            "top top top top"
            "display display display display"
            "logo down up knob";
          grid-template-columns: 1.15fr 0.85fr 0.85fr 1.15fr;
          grid-template-rows: auto 1fr auto;
          align-items: center;
          justify-items: center;
          overflow: hidden;
          user-select: none;
          -webkit-tap-highlight-color: transparent;
          font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        }
        .top {
          grid-area: top;
          width: 100%;
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 6px;
        }
        .room-name {
          font-size: 12.5px;
          font-weight: 700;
          color: #3B413E;
          text-shadow: 0 1px 0 rgba(255, 255, 255, 0.45);
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .badge {
          font-size: 9.5px;
          font-weight: 800;
          flex: 0 0 auto;
        }
        .badge-soll {
          letter-spacing: 1px;
          color: #FFFFFF;
          background: #E8530A;
          padding: 2px 7px;
          border-radius: 999px;
          box-shadow: 0 0 8px rgba(232, 83, 10, 0.45);
        }
        .badge-heat {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          color: #D9480F;
        }
        .heat-dot {
          width: 6.5px;
          height: 6.5px;
          border-radius: 50%;
          background: #FF6B1A;
          box-shadow: 0 0 6px rgba(255, 107, 26, 0.85);
        }
        .badge-off {
          font-weight: 700;
          letter-spacing: 0.8px;
          color: #5A605D;
        }
        .display-btn {
          grid-area: display;
          width: 100%;
          background: transparent;
          border: none;
          padding: 8px 0;
          margin: 0;
          display: flex;
          justify-content: center;
          align-items: center;
          cursor: pointer;
        }
        .matrix-svg {
          width: 88%;
          max-width: 200px;
          height: auto;
          display: block;
          overflow: visible;
        }
        .logo {
          grid-area: logo;
          justify-self: start;
          align-self: end;
          padding-bottom: 6px;
          font-size: 17px;
          font-weight: 500;
          letter-spacing: -0.4px;
          color: #5A605D;
          text-shadow: 0 1px 0 rgba(255, 255, 255, 0.5);
        }
        .arrow-btn {
          background: transparent;
          border: none;
          padding: 8px 6px;
          cursor: pointer;
          transition: opacity 0.2s ease, transform 0.1s ease;
          opacity: ${edit ? "1" : "0"};
          pointer-events: ${edit ? "auto" : "none"};
        }
        .arrow-btn:active {
          transform: scale(0.9);
        }
        .arrow-down {
          grid-area: down;
        }
        .arrow-up {
          grid-area: up;
        }
        .arrow-svg {
          width: 28px;
          height: 20px;
          display: block;
          overflow: visible;
        }
        .knob {
          grid-area: knob;
          justify-self: end;
          align-self: end;
          width: 42px;
          height: 42px;
          border-radius: 50%;
          padding: 0;
          cursor: pointer;
          background: linear-gradient(145deg, #B5BBB8, #CDD2CF);
          transition: all 0.2s ease;
          border: ${edit ? "1.8px solid #FF6B1A" : "1.4px solid rgba(0,0,0,0.26)"};
          box-shadow: ${
            edit
              ? "inset 0 2px 5px rgba(0,0,0,0.2), 0 0 10px rgba(255,107,26,0.45)"
              : "inset 0 1px 2px rgba(255,255,255,0.68), 0 1px 3px rgba(0,0,0,0.14)"
          };
        }
        .knob:active {
          transform: scale(0.95);
        }
      </style>

      <div class="card">
        <div class="top">
          <span class="room-name">${escapeHtml(roomName)}</span>
          ${badgeHtml}
        </div>

        <button class="display-btn" id="displayBtn" title="Verlauf anzeigen">
          ${this._buildMatrixSvg(stateObj)}
        </button>

        <div class="logo">${escapeHtml(brandLabel)}</div>

        <button class="arrow-btn arrow-down" id="downBtn" aria-label="Temperatur verringern">
          <svg viewBox="0 0 32 22" class="arrow-svg">
            <path d="M5 7 L16 16.5 L27 7" fill="none" stroke="rgba(26,32,30,0.5)" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" style="filter:blur(1px);" />
            <path d="M5 6 L16 15.5 L27 6" fill="none" stroke="rgba(255,255,255,0.9)" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round" style="filter:blur(1.8px);" />
            <path d="M5 6 L16 15.5 L27 6" fill="none" stroke="#FFFFFF" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>

        <button class="arrow-btn arrow-up" id="upBtn" aria-label="Temperatur erhöhen">
          <svg viewBox="0 0 32 22" class="arrow-svg">
            <path d="M5 16.5 L16 7 L27 16.5" fill="none" stroke="rgba(26,32,30,0.5)" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" style="filter:blur(1px);" />
            <path d="M5 15.5 L16 6 L27 15.5" fill="none" stroke="rgba(255,255,255,0.9)" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round" style="filter:blur(1.8px);" />
            <path d="M5 15.5 L16 6 L27 15.5" fill="none" stroke="#FFFFFF" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>

        <button class="knob" id="knobBtn" aria-label="Ist/Soll umschalten (Langdruck: Ein/Aus)"></button>
      </div>
    `;

    this.shadowRoot.getElementById("displayBtn")?.addEventListener("click", () => {
      this._openMoreInfo();
    });

    this.shadowRoot.getElementById("downBtn")?.addEventListener("click", () => {
      this._stepTemperature(-step);
    });

    this.shadowRoot.getElementById("upBtn")?.addEventListener("click", () => {
      this._stepTemperature(step);
    });

    const knob = this.shadowRoot.getElementById("knobBtn");
    if (knob) {
      knob.addEventListener("pointerdown", () => {
        this._holdTriggered = false;
        this._clearHoldTimer();
        this._holdTimer = setTimeout(() => {
          this._holdTriggered = true;
          this._togglePower();
        }, 550);
      });

      const cancelHold = () => this._clearHoldTimer();
      knob.addEventListener("pointerleave", cancelHold);
      knob.addEventListener("pointercancel", cancelHold);

      knob.addEventListener("pointerup", () => {
        this._clearHoldTimer();
        if (!this._holdTriggered) {
          this._toggleEditMode();
        }
      });
    }
  }
}

class TadoWallThermostatCardEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._config = {};
    this._hass = null;
  }

  setConfig(config) {
    this._config = { ...config };
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    const form = this.shadowRoot?.querySelector("ha-form");
    if (form) form.hass = hass;
  }

  _render() {
    if (!this.shadowRoot) return;
    if (!this.shadowRoot.querySelector("ha-form")) {
      this.shadowRoot.innerHTML = `<ha-form></ha-form>`;
      const form = this.shadowRoot.querySelector("ha-form");
      form.schema = [
        {
          name: "entity",
          label: "Thermostat (Climate-Entität)",
          required: true,
          selector: { entity: { domain: "climate" } },
        },
        {
          name: "name",
          label: "Raumname (optional)",
          selector: { text: {} },
        },
        {
          name: "brand_label",
          label: "Schriftzug unten links (leer = ausblenden)",
          selector: { text: {} },
        },
        {
          name: "timeout",
          label: "Auto-Zurück zu Ist-Temperatur (Sekunden)",
          selector: { number: { min: 3, max: 60, mode: "box" } },
        },
        {
          name: "step",
          label: "Temperatur-Schritt (°C)",
          selector: { number: { min: 0.5, max: 2, step: 0.5, mode: "box" } },
        },
        {
          name: "max_width",
          label: "Maximale Breite (z. B. 265px)",
          selector: { text: {} },
        },
        {
          name: "ist_sensor",
          label: "Optionaler Ist-Sensor für Verlaufs-Popup",
          selector: { entity: { domain: "sensor" } },
        },
        {
          name: "soll_sensor",
          label: "Optionaler Soll-Sensor für Verlaufs-Popup",
          selector: { entity: { domain: "sensor" } },
        },
      ];
      form.computeLabel = (schema) => schema.label || schema.name;
      form.addEventListener("value-changed", (ev) => {
        this._config = { ...ev.detail.value };
        this.dispatchEvent(
          new CustomEvent("config-changed", {
            bubbles: true,
            composed: true,
            detail: { config: this._config },
          })
        );
      });
    }

    const form = this.shadowRoot.querySelector("ha-form");
    form.hass = this._hass;
    form.data = {
      brand_label: "tado°",
      timeout: 12,
      step: 0.5,
      max_width: "265px",
      ...this._config,
    };
  }
}

if (!customElements.get("tado-wall-thermostat-card")) {
  customElements.define("tado-wall-thermostat-card", TadoWallThermostatCard);
}
if (!customElements.get("tado-wall-thermostat-card-editor")) {
  customElements.define(
    "tado-wall-thermostat-card-editor",
    TadoWallThermostatCardEditor
  );
}

window.customCards = window.customCards || [];
window.customCards.push({
  type: "tado-wall-thermostat-card",
  name: "Tado Wall Thermostat Card",
  description:
    "Realistische Wandthermostat-Karte im LED-Punktmatrix-Design mit Ist/Soll-Taster und Pfeiltasten.",
  preview: true,
});

console.info(
  `%c TADO-WALL-THERMOSTAT-CARD %c v${CARD_VERSION} `,
  "color: white; background: #E8530A; font-weight: 700;",
  "color: #3B413E; background: #D6DAD8; font-weight: 700;"
);
