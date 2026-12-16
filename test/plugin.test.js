'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const plugin = require('../index');

test('uses independent HTTPS targets when configured targets are absent or invalid', () => {
  const defaults = plugin.helpers.normalizeTargets([]);
  assert.deepEqual(defaults, [
    'https://www.google.com/generate_204',
    'https://www.cloudflare.com/cdn-cgi/trace',
  ]);
  assert.deepEqual(plugin.helpers.normalizeTargets(['http://insecure.test', 'not-a-url']), defaults);
});

test('accepts only HTTPS targets from configuration', () => {
  assert.deepEqual(
    plugin.helpers.normalizeTargets(['https://one.example/check', 'http://two.example', 'https://three.example']),
    ['https://one.example/check', 'https://three.example'],
  );
});

test('clamps numeric configuration values to supported ranges', () => {
  assert.equal(plugin.helpers.clampNumber(1, 30, 5, 3600), 5);
  assert.equal(plugin.helpers.clampNumber(5000, 30, 5, 3600), 3600);
  assert.equal(plugin.helpers.clampNumber('invalid', 30, 5, 3600), 30);
  assert.equal(plugin.helpers.clampInteger(2.7, 2, 1, 20), 3);
});

test('reports an outage only after the configured consecutive failures', () => {
  const platform = Object.create(plugin.InternetMonitorPlatform.prototype);
  platform.states = new Map([['internet', {
    reachable: true, failures: 0, successes: 0, fault: false, checkedAt: null, detail: '',
  }]]);
  platform.log = { info() {}, warn() {} };
  platform.updateAccessory = () => {};
  platform.failureThreshold = 2;
  platform.recoveryThreshold = 2;

  platform.recordResult('internet', false, 'probe failed');
  assert.equal(platform.states.get('internet').reachable, true);
  platform.recordResult('internet', false, 'probe failed');
  assert.equal(platform.states.get('internet').reachable, false);
});

test('requires consecutive successes to mark a failed monitor recovered', () => {
  const platform = Object.create(plugin.InternetMonitorPlatform.prototype);
  platform.states = new Map([['internet', {
    reachable: false, failures: 2, successes: 0, fault: false, checkedAt: null, detail: '',
  }]]);
  platform.log = { info() {}, warn() {} };
  platform.updateAccessory = () => {};
  platform.failureThreshold = 2;
  platform.recoveryThreshold = 2;

  platform.recordResult('internet', true, 'probe passed');
  assert.equal(platform.states.get('internet').reachable, false);
  platform.recordResult('internet', true, 'probe passed');
  assert.equal(platform.states.get('internet').reachable, true);
});
