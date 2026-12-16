'use strict';

const dns = require('node:dns').promises;
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const execFileAsync = promisify(execFile);
const PLUGIN_NAME = 'homebridge-internet-monitor';
const PLATFORM_NAME = 'InternetMonitor';

module.exports = (api) => {
  api.registerPlatform(PLUGIN_NAME, PLATFORM_NAME, InternetMonitorPlatform);
};

class InternetMonitorPlatform {
  constructor(log, config, api) {
    this.log = log;
    this.config = config || {};
    this.api = api;
    this.accessories = new Map();
    this.states = new Map();
    this.timer = null;
    this.running = false;
    this.stopped = false;

    this.intervalSeconds = clampNumber(this.config.intervalSeconds, 30, 5, 3600);
    this.failureThreshold = clampInteger(this.config.failureThreshold, 2, 1, 20);
    this.recoveryThreshold = clampInteger(this.config.recoveryThreshold, 1, 1, 20);
    this.timeoutMs = clampNumber(this.config.timeoutMs, 5000, 1000, 30000);
    this.internetTargets = normalizeTargets(this.config.internetTargets);
    this.dnsHostname = typeof this.config.dnsHostname === 'string' && this.config.dnsHostname.trim()
      ? this.config.dnsHostname.trim()
      : 'example.com';
    this.gatewayHost = typeof this.config.gatewayHost === 'string' && this.config.gatewayHost.trim()
      ? this.config.gatewayHost.trim()
      : '';

    this.api.on('didFinishLaunching', () => {
      this.publishAccessories();
      this.runChecks();
      this.timer = setInterval(() => this.runChecks(), this.intervalSeconds * 1000);
      this.timer.unref?.();
    });
    this.api.on('shutdown', () => {
      this.stopped = true;
      if (this.timer) clearInterval(this.timer);
    });
  }

  publishAccessories() {
    const definitions = [
      { key: 'internet', name: this.config.internetName || 'Internet Connection' },
      { key: 'dns', name: this.config.dnsName || 'DNS Resolution' },
    ];
    if (this.gatewayHost) {
      definitions.push({ key: 'gateway', name: this.config.gatewayName || 'WAN Gateway' });
    }

    for (const definition of definitions) {
      const uuid = this.api.hap.uuid.generate(PLUGIN_NAME + ':' + definition.key);
      let accessory = this.accessories.get(uuid);
      if (!accessory) {
        accessory = new this.api.platformAccessory(definition.name, uuid);
        accessory.context.monitorKey = definition.key;
        const service = accessory.addService(this.api.hap.Service.ContactSensor, definition.name);
        service.getCharacteristic(this.api.hap.Characteristic.ContactSensorState)
          .onGet(() => this.contactState(definition.key));
        service.getCharacteristic(this.api.hap.Characteristic.StatusActive).onGet(() => true);
        service.getCharacteristic(this.api.hap.Characteristic.StatusFault)
          .onGet(() => this.states.get(definition.key)?.fault ? 1 : 0);
        this.accessories.set(uuid, accessory);
        this.api.registerPlatformAccessories(PLUGIN_NAME, PLATFORM_NAME, [accessory]);
      } else {
        accessory.displayName = definition.name;
      }
      this.states.set(definition.key, this.states.get(definition.key) || {
        reachable: true, failures: 0, successes: 0, fault: false, checkedAt: null, detail: 'Waiting for first check',
      });
    }
  }

  contactState(key) {
    const state = this.states.get(key);
    // HomeKit ContactSensorState: 0 = contact detected (closed); 1 = not detected (open).
    return state && state.reachable ? 0 : 1;
  }

  async runChecks() {
    if (this.running || this.stopped) return;
    this.running = true;
    try {
      const checks = [
        ['internet', () => this.checkInternet()],
        ['dns', () => this.checkDns()],
      ];
      if (this.gatewayHost) checks.push(['gateway', () => this.checkGateway()]);
      await Promise.all(checks.map(async ([key, check]) => {
        try {
          const result = await check();
          this.recordResult(key, result.ok, result.detail);
        } catch (error) {
          this.recordResult(key, false, error.message || 'Check failed');
        }
      }));
    } finally {
      this.running = false;
    }
  }

  async checkInternet() {
    const results = await Promise.all(this.internetTargets.map((target) => this.checkHttpTarget(target)));
    const passed = results.filter((result) => result.ok);
    return {
      ok: passed.length > 0,
      detail: passed.length
        ? `Reachable via ${passed.map((result) => result.target).join(', ')}`
        : 'All configured internet targets failed',
    };
  }

  async checkHttpTarget(target) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await fetch(target, {
        method: 'HEAD',
        redirect: 'follow',
        signal: controller.signal,
        headers: { 'user-agent': 'homebridge-internet-monitor/1.0.0' },
      });
      return { ok: response.status >= 200 && response.status < 500, target };
    } catch {
      return { ok: false, target };
    } finally {
      clearTimeout(timeout);
    }
  }

  async checkDns() {
    const addresses = await Promise.race([
      dns.lookup(this.dnsHostname, { all: true }),
      timeoutReject(this.timeoutMs, 'DNS lookup timed out'),
    ]);
    return { ok: addresses.length > 0, detail: addresses.length ? `Resolved ${this.dnsHostname}` : 'No DNS addresses returned' };
  }

  async checkGateway() {
    const platform = process.platform;
    const args = platform === 'win32'
      ? ['-n', '1', '-w', String(this.timeoutMs), this.gatewayHost]
      : ['-c', '1', '-W', String(Math.max(1, Math.ceil(this.timeoutMs / 1000))), this.gatewayHost];
    try {
      await execFileAsync(platform === 'win32' ? 'ping.exe' : 'ping', args, { timeout: this.timeoutMs + 1000, windowsHide: true });
      return { ok: true, detail: `Ping successful: ${this.gatewayHost}` };
    } catch {
      return { ok: false, detail: `No ping response from ${this.gatewayHost}` };
    }
  }

  recordResult(key, ok, detail) {
    const state = this.states.get(key);
    if (!state) return;
    state.checkedAt = new Date().toISOString();
    state.detail = detail;

    if (ok) {
      state.failures = 0;
      state.successes += 1;
      if (!state.reachable && state.successes >= this.recoveryThreshold) {
        state.reachable = true;
        this.log.info('%s connectivity restored', key);
      }
    } else {
      state.successes = 0;
      state.failures += 1;
      if (state.reachable && state.failures >= this.failureThreshold) {
        state.reachable = false;
        this.log.warn('%s connectivity lost: %s', key, detail);
      }
    }
    this.updateAccessory(key);
  }

  updateAccessory(key) {
    const state = this.states.get(key);
    const accessory = [...this.accessories.values()].find((item) => item.context.monitorKey === key);
    if (!state || !accessory) return;
    const service = accessory.getService(this.api.hap.Service.ContactSensor);
    if (!service) return;
    service.updateCharacteristic(this.api.hap.Characteristic.ContactSensorState, this.contactState(key));
    service.updateCharacteristic(this.api.hap.Characteristic.StatusFault, state.fault ? 1 : 0);
  }
}

function normalizeTargets(value) {
  const defaults = ['https://www.google.com/generate_204', 'https://www.cloudflare.com/cdn-cgi/trace'];
  const targets = Array.isArray(value) ? value.filter((item) => typeof item === 'string' && /^https:\/\//i.test(item)) : [];
  return targets.length ? targets : defaults;
}

function clampNumber(value, fallback, min, max) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
}

function clampInteger(value, fallback, min, max) {
  return Math.round(clampNumber(value, fallback, min, max));
}

function timeoutReject(ms, message) {
  return new Promise((_, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    timer.unref?.();
  });
}

module.exports.InternetMonitorPlatform = InternetMonitorPlatform;
module.exports.helpers = { normalizeTargets, clampNumber, clampInteger };
