// Loaded before the audit in some tests: https://shop.example and http://shop.example lead to a server on this computer.
const real = globalThis.fetch;
globalThis.fetch = async (address, options = {}) => {
  let url = new URL(address);
  for (let i = 0; i < 5; i += 1) {
    if (url.hostname !== 'shop.example') throw new TypeError(`The test tried to reach ${url.href}`);
    const response = await real(`http://127.0.0.1:${process.env.FAKE_PORT}${url.pathname}${url.search}`, { ...options, redirect: 'manual', headers: { ...options.headers, 'x-scheme': url.protocol.slice(0, -1) } });
    const next = response.headers.get('location');
    if (options.redirect === 'manual' || !next || response.status < 300 || response.status > 399) { Object.defineProperty(response, 'url', { value: url.href }); return response; }
    url = new URL(next, url);
  }
  throw new TypeError('too many redirects');
};
