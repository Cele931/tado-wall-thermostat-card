# Tado Wall Thermostat Card

A realistic LED dot-matrix wall thermostat card for Home Assistant, inspired by physical smart wall thermostats. Works out of the box with HomeKit, Matter, Cloud, or any standard `climate` entity — no helpers, scripts, or extra template sensors required.

![Tado Wall Thermostat Card Preview](preview.png)

> **Disclaimer:** This is an unofficial community project and is not affiliated with, endorsed by, or connected to tado° GmbH.

## Features

- **Dot-matrix LED look** with high-contrast white LEDs on a matte housing
- **Tactile button behavior:**
  - **Short press** on the bottom-right button toggles between current and target temperature and reveals the `˅` / `˄` arrows
  - **Long press** toggles power (`heat` / `off`)
  - **Auto-timeout** returns to current temperature automatically (default: 12 seconds)
- **Built-in history popup:** Tap the LED temperature display to inspect the current or target temperature graph (24h / 48h / 7d)
- **Visual UI Editor:** Full configuration directly via the Home Assistant card editor

## Installation

### Home Assistant Marketplace / HACS (Recommended)

[![Open your Home Assistant instance and open a repository inside the Home Assistant Community Store.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=Cele931&repository=tado-wall-thermostat-card&category=plugin)

Or manually:
1. Open **Settings → Marketplace** (or **HACS**) in Home Assistant.
2. Add `https://github.com/Cele931/tado-wall-thermostat-card` as a custom repository (Category: **Dashboard / Frontend**).
3. Click **Install** and reload your browser (`Ctrl + F5`).

## Usage

Add the card via **+ Add Card → Tado Wall Thermostat Card** and pick your `climate` entity in the visual editor, or configure it in YAML:

```yaml
type: custom:tado-wall-thermostat-card
entity: climate.living_room
name: Wohn-/Esszimmer
