const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('PWA navigation does not cache HTML from a different release', async () => {
  const root = path.resolve(__dirname, '..');
  const handlers = new Map();
  const writes = [];
  const cache = {
    match: async () => undefined,
    put: async (key, response) => writes.push([key, await response.text()])
  };
  const scope = 'https://example.test/low-latte/';
  let body;
  const context = vm.createContext({
    URL, Request, Response,
    self: {
      registration: { scope },
      addEventListener: (name, handler) => handlers.set(name, handler)
    },
    caches: { open: async () => cache },
    fetch: async () => new Response(body)
  });
  context.importScripts = () => vm.runInContext(
    fs.readFileSync(path.join(root, 'assets/pwa-release.js'), 'utf8'), context
  );
  vm.runInContext(fs.readFileSync(path.join(root, 'sw.js'), 'utf8'), context);
  const version = vm.runInContext('RELEASE.version', context);
  const navigate = async () => {
    let response;
    handlers.get('fetch')({
      request: { url: scope, method: 'GET', mode: 'navigate', cache: 'default' },
      respondWith: value => { response = value; }
    });
    return (await response).text();
  };
  body = '<meta name="rasterrelay-release" content="different-release">';
  expect(await navigate()).toBe(body);
  expect(writes).toHaveLength(0);
  body = '<meta name="rasterrelay-release" content="' + version + '">';
  expect(await navigate()).toBe(body);
  expect(writes).toEqual([[scope, body]]);
});
