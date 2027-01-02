// Check a saved record against independent visits and look for copies of private data.
//   npm run test:records
import { test as plain } from 'node:test';
import assert from 'node:assert/strict';
import { page } from './offline-site.mjs';
import { account, ANA, json, tried } from './offline-run.mjs';

const test = (name, run) => plain(name, { timeout: 300000 }, run);      // every page gets its 6 seconds, twice

test('Private pages: data that the page asked for, and its text under another name, are found in the caches', async () => {
  const lastPage = (text) => text.replace('async function answer(event) {', "async function answer(event) {\n  if (event.request.mode === 'navigate') event.waitUntil(fetch(event.request.url).then(async (r) => { if (r.ok) await (await saves()).put('/last-page', r); }));");
  const [data, other] = await Promise.all([
    tried({ '/account': account(), '/orders': account(), '/api/me': json(ANA, { 'Cache-Control': 'private, no-store' }) }, { lost: ['/account', '/orders'] }, ['--private', 'account,orders']),
    tried({ '/account': page('<h2>Orders of Ana</h2><p>Three books and one lamp, sent to Main Street 1.</p>') }, { lost: ['/account'], worker: lastPage }, ['--private', 'account'])]);
  assert.equal(data.code, 1, data.out + data.err);
  for (const name of ['/account', '/orders']) { assert.equal(data.about(`Private: ${name}`).ok, false); assert.match(data.about(`Private: ${name}`).text, /^\/api\/me was saved in the cache "pages", and this page asked for it/); }
  assert.equal(other.code, 1, other.out + other.err); assert.match(other.about('Private: /account').text, /under another name, \/last-page, in the cache "pages"/);
  assert.ok(!/Ana|Main Street|lamp/.test(data.out + other.out), 'it never prints what it found');
});

test('Private pages: a copy with another name is found when the page is the start page or was visited too, and so is an open page behind /auth/', async () => {
  const ana = page('<h2>Orders of Ana</h2><p>Three books and one lamp, sent to Main Street 1.</p>'); const saveAs = (path, name) => (text) => text.replace("if (response.ok && !LOST", `if (pathname === '${path}') { const copy = response.clone(); event.waitUntil(saves().then((cache) => cache.put('${name}', copy))); }\n    if (response.ok && !LOST`).replace("if (pathname === '/broken')", `if (pathname === '${path}') return caches.match('${name}');\n    if (pathname === '/broken')`);
  const shell = await tried({ '/': ana }, { lost: ['/'], worker: saveAs('/', '/index.html') }, ['--private', './']);
  const both = await tried({ '/account': ana }, { lost: ['/account'], worker: saveAs('/account', '/last-page') }, ['--visit', 'account', '--private', 'account']);
  const auth = await tried({ '/profile': { status: 302, headers: { Location: '/auth/profile' } }, '/auth/profile': ana, '/team': { status: 302, headers: { Location: '/auth/login' } }, '/auth/login': page('<form><label>Password <input type="password"></label><button>Sign In</button></form>') }, {}, ['--private', 'profile,team']);
  for (const [result, name, words] of [[shell, '/', /under another name, \/index\.html/], [both, '/account', /under another name, \/last-page/], [auth, '/profile', /^\/auth\/profile was saved in/]]) { const said = result.about(`Private: ${name}`); assert.equal(said.ok, false, result.out + result.err); assert.match(said.text, words); assert.equal(result.code, 1); }
  assert.equal(auth.about('Private: /team').ok, null, 'a real sign-in stays a note');
  // An app that sends the same empty page for every address keeps it as /index.html, and nothing of a person is in it.
  const empty = '<!doctype html><html lang="en"><head><title>Little Workshop</title></head><body><div id="root"></div><script src="/app.js"></script></body></html>'; const app = { '/': empty, '/account': empty, '/index.html': empty, '/app.js': { type: 'text/javascript', body: "document.querySelector('#root').innerHTML = location.pathname === '/account' ? '<h1>Account</h1><p>Lamps you have marked: two green ones.</p>' : '<h1>Lamps</h1><p>Green, blue and yellow glass from the harbour.</p>'; navigator.serviceWorker.register('/sw.js');" } };
  const keeps = (text) => text.replace("'/not-found', '/login'", "'/index.html', '/app.js'").replace('if (response.ok &&', "if (request.mode !== 'navigate' && response.ok &&").replace("if (pathname === '/broken')", "if (request.mode === 'navigate') return caches.match('/index.html');\n    if (pathname === '/broken')");
  const spa = await tried(app, { worker: keeps, none: empty }, ['--visit', 'account', '--private', './,account']); for (const name of ['/', '/account']) { const said = spa.about(`Private: ${name}`); assert.equal(said.ok, true, spa.out + spa.err); assert.match(said.remark, /Its HTML is saved as \/index\.html/); }
  // The server sends only the data, in an attribute or in a script, and the words around it come from the app. The copy still has the name.
  const draw = { type: 'text/javascript', body: "const d = window.data || JSON.parse(document.querySelector('#root').dataset.page); document.querySelector('#root').innerHTML = `<h1>Good to see you, ${d.name}</h1><p>These are the lamps, chairs and radios that you have brought to our workshop so far.</p>`; navigator.serviceWorker.register('/sw.js');" }; const top = '<!doctype html><html lang="en"><head><title>Little Workshop</title></head><body>';
  const inAttribute = await tried({ '/': `${top}<div id="root" data-page="{&quot;name&quot;:&quot;Ana Berg&quot;,&quot;doctor&quot;:&quot;Weber&quot;}"></div><script src="/draw.js"></script>`, '/draw.js': draw }, { lost: ['/'], worker: saveAs('/', '/index.html') }, ['--private', './']);
  const inScript = await tried({ '/visits': `${top}<div id="root"></div><script>window.data = {"name":"\\u738b\\u5c0f\\u660e","doctor":"Weber"};</script><script src="/draw.js"></script>`, '/draw.js': draw }, { lost: ['/visits'], worker: saveAs('/visits', '/last-page') }, ['--visit', 'visits', '--private', 'visits']);
  for (const [result, name] of [[inAttribute, '/'], [inScript, '/visits']]) { assert.equal(result.about(`Private: ${name}`).ok, false, result.out + result.err); assert.equal(result.code, 1); }
});

test('Private pages: a token that is new in every answer, an old character set and a missing --visit hide no copy, and an app without a name in it is no error', async () => {
  // Every address gets the same empty app with a new token. The worker asks the server first and keeps the last one as /index.html.
  let n = 0; const token = () => `t${n += 1}x9k2m7q4w8`; const empty = (name = '') => ({ get body() { return `<!doctype html><html lang="en"><head><title>Little Workshop</title><meta name="csrf" content="${token()}"></head><body><div id="root"></div>${name}<script src="/app.js"></script></body></html>`; } });
  const app = (name) => ({ '/': empty(name), '/account': empty(name), '/index.html': empty(name), '/app.js': { type: 'text/javascript', body: "document.querySelector('#root').innerHTML = location.pathname === '/account' ? '<h1>Account</h1><p>Lamps you have marked: two green ones.</p>' : '<h1>Lamps</h1><p>Green, blue and yellow glass from the harbour.</p>'; navigator.serviceWorker.register('/sw.js');" } });
  const keeps = (text) => text.replace("'/not-found', '/login'", "'/index.html', '/app.js'").replace('if (response.ok &&', "if (request.mode !== 'navigate' && response.ok &&").replace("const response = await fetch(request);", "if (request.mode === 'navigate') { try { const fresh = await fetch(request); const copy = fresh.clone(); event.waitUntil(saves().then((cache) => cache.put('/index.html', copy))); return fresh; } catch { return caches.match('/index.html'); } }\n    const response = await fetch(request);");
  const [opened, not, person] = await Promise.all([[app(), ['--visit', 'account']], [app(), []], [app('<script>window.user = "Ana Berg"</script>'), []]].map(([pages, args]) => tried(pages, { worker: keeps, none: pages['/'] }, [...args, '--private', 'account'])));
  for (const result of [opened, not, person]) { const said = result.about('Private: /account'); assert.equal(said.ok, true, result.out + result.err); assert.match(said.remark, /saved as \/index\.html.*every address gets the same.*look for a name/); }
  // Pages with a name: one with a token, saved by a request of its own, one in the character set of old sites, and one that was saved at installation.
  const text = page('<h2>Exam</h2><p>Good day Ana M\u00fcller, Doctor Wei\u00df waits for you on Tuesday in room four.</p>').replace(/<meta charset[^>]*>/i, '');
  const pages = { '/token': { get body() { return page(`<meta name="csrf" content="${token()}"><h2>Visit</h2><p>Hello Ana Berg, Doctor Weber waits for you on Tuesday in room four.</p>`); } }, '/old': { type: 'text/html; charset=iso-8859-1', body: Buffer.from(text, 'latin1') }, '/early': page('<h2>Test</h2><p>Good morning Ana Berg, your blood test was fine and Weber calls you.</p>') };
  const second = (worker) => worker.replace("const response = await fetch(request);", "if (pathname === '/token' || pathname === '/old') event.waitUntil(Promise.all([saves(), fetch(pathname)]).then(([cache, answer]) => cache.put(`/copy${pathname}`, answer)));\n    const response = await fetch(request);").replace("cache.addAll(['/offline.html'", "fetch('/early').then((answer) => cache.put('/copy/early', answer)).then(() => cache.addAll(['/offline.html'").replace("'/login'])));", "'/login']))));");
  const found = await tried(pages, { lost: Object.keys(pages), worker: second }, ['--private', 'token,old,early']);
  for (const name of ['token', 'old', 'early']) { const said = found.about(`Private: /${name}`); assert.equal(said.ok, false, `${name}: ${found.out}${found.err}`); assert.match(said.text, new RegExp(`under another name, /copy/${name}`)); }
  assert.equal(found.code, 1);
});

test('Private pages: one other id is another page, what everyone gets is no private copy, and a large picture in the page stops nothing', async () => {
  // Two pages whose HTML differs in one id only. The words come from a script.
  const app = (id) => `<!doctype html><html lang="en"><head><title>Little Workshop</title></head><body><div id="root"></div><script type="application/json">{"id":"${id}"}</script><script src="/app.js"></script></body></html>`;
  const draw = { type: 'text/javascript', body: "document.querySelector('#root').innerHTML = { '/lamp': '<h1>Lamp</h1><p>Green glass with a brass foot and a long cable</p>', '/booking': '<h1>Booking</h1><p>Tuesday at nine with Doctor Weber upstairs</p>' }[location.pathname]; navigator.serviceWorker.register('/sw.js');" };
  const copy = (worker) => worker.replace('if (response.ok && !LOST', "if (request.mode === 'navigate') { const other = response.clone(); event.waitUntil(saves().then((cache) => cache.put(`/copy${pathname}`, other))); }\n    if (response.ok && !LOST");
  // Guests get the start page at /account, and two lists are empty in the same way. Both public ones are saved at installation.
  const early = (paths) => (worker) => worker.replace("cache.addAll([", `cache.addAll([${paths}, `); const guest = page('<h2>Clinic</h2><p>Open on weekdays from eight in the morning until six.</p>');
  const list = (name) => page(`<h2>${name}</h2><p id="n">Loading</p>`, { scripts: `<script>fetch('/api/${name}').then((r) => r.json()).then((d) => { document.querySelector('#n').textContent = 'You have ' + d.total + ' things in this list of ${name} at the moment'; })</script>` }); const none = json({ items: [], total: 0, page: 1, next: null, sorted: 'newest first' });
  const scan = page(`<h2>Scan</h2><p>The picture of the left knee of Ana Berg, taken in March.</p><img alt="" src="data:image/png;base64,${'iVBORw0KGgo1'.repeat(600000)}">`);
  // The text of a private page under the address of a public one, saved at installation, and a page with a byte order mark that its header contradicts.
  const visit = (name) => page(`<h2>${name}</h2><p>Good day Ana M\u00fcller, Doctor Wei\u00df waits for you on Tuesday in room four.</p>`); const mixed = { '/lamp': page('<h2>Lamp</h2><p>Green glass with a brass foot and a long cable.</p>'), '/account': visit('Account'), '/marked': { type: 'text/html; charset=iso-8859-1', body: Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(visit('Marked'))]) } };
  const wrong = (worker) => copy(worker).replace("if (request.mode === 'navigate')", "if (pathname === '/marked')").replace("cache.addAll(['/offline.html'", "fetch('/account').then((answer) => cache.put('/lamp', answer)).then(() => cache.addAll(['/offline.html'").replace("'/login'])));", "'/login']))));");
  // Keep the two installs with extra precache requests away from the large image and the other workers.
  const [home, empty] = await Promise.all([
    tried({ '/': guest, '/account': guest }, { lost: ['/account'], worker: early("'/'") }, ['--private', 'account']),
    tried({ '/': list('news'), '/orders': list('orders'), '/api/news': none, '/api/orders': none }, { lost: ['/orders', '/api/orders'], worker: early("'/', '/api/news'") }, ['--private', 'orders']),
  ]);
  const [other, large, last] = await Promise.all([
    tried({ '/lamp': app('lamp-4711-green'), '/booking': app('ana-berg-1987-room4'), '/app.js': draw }, { lost: ['/booking'], worker: copy }, ['--visit', 'lamp', '--private', 'booking']),
    tried({ '/scan': scan }, { lost: ['/scan'], worker: copy }, ['--private', 'scan']),
    tried(mixed, { lost: Object.keys(mixed), worker: wrong }, ['--visit', 'lamp', '--private', 'account,marked'])]);
  for (const sample of [other, home, empty, large, last]) assert.equal(sample.about('Service worker').ok, true, sample.out + sample.err);
  assert.equal(other.about('Private: /booking').ok, false, other.out + other.err); assert.match(other.about('Private: /booking').text, /under another name, \/copy\/booking/);
  for (const [result, name] of [[home, '/account'], [empty, '/orders']]) { const said = result.about(`Private: ${name}`); assert.equal(said.ok, true, result.out + result.err); assert.match(said.remark, /saved too\. Fine only when everyone gets the same/); }
  for (const [name, saved] of [['/account', '/lamp'], ['/marked', '/copy/marked']]) { const said = last.about(`Private: ${name}`); assert.equal(said.ok, false, last.out + last.err); assert.ok(said.text.includes(`under another name, ${saved}`), said.text); }
  assert.equal(large.about('Private: /scan').ok, false, large.out + large.err); assert.match(large.about('Private: /scan').text, /under another name, \/copy\/scan/);
});

test('Offline: a name that leads to another address of the site is judged there. The name itself fails when it only shows the offline page', async () => {
  const about = page('<h2>About</h2><p>Three friends opened this workshop in a boat house.</p>'); const to = (path) => ({ status: 301, headers: { Location: path } });
  const [good, bad] = await Promise.all([[], ['/about/', '/de/wir']].map((lost) => tried({ '/about': to('/about/'), '/about/': about, '/wir': to('/de/wir'), '/we': to('/de/wir'), '/docs/auth': to('/docs/auth/'), '/docs/auth/': page('<h2>Keys</h2><p>How a program proves who it is, with one example.</p>'), '/de/wir': page('<h2>Wir</h2><p>Drei Freunde und ein Bootshaus am alten Hafen.</p>') }, { lost }, ['--visit', 'about,wir,we,docs/auth'])));
  for (const [name, end] of [['/about', '/about/'], ['/wir', '/de/wir']]) {
    assert.equal(good.about(`Offline: ${end}`)?.answer, 'works', good.out + good.err); const said = good.about(`Offline: ${name}`); assert.deepEqual([said.ok, said.answer], [false, 'fails']); assert.equal(said.text, `Shows the offline page without a connection. It leads to ${end}, and that address works, so let your links go to ${end}.`);
    assert.equal(bad.about(`Offline: ${name}`).ok, false); assert.match(bad.about(`Offline: ${name}`).text, /The page was not saved/);
  }
  assert.equal(good.about('Offline: /docs/auth/')?.answer, 'works', good.out); assert.equal(JSON.parse(good.out).results.filter(({ name }) => name === 'Offline: /de/wir').length, 1, 'two names, one page');
  assert.deepEqual([good.code, bad.code], [1, 1]);
  // The worker saves what the short address leads to under the short name as well: nothing to say. Then the check passes.
  const kept = await tried({ '/about': to('/about/'), '/about/': about }, { worker: (text) => text.replace("if (pathname === '/broken')", "if (pathname === '/about') return Response.redirect('/about/');\n    if (pathname === '/broken')") }, ['--visit', 'about']);
  assert.equal(kept.about('Offline: /about').answer, 'works', kept.out); assert.equal(kept.code, 0);
  // One of the two addresses was named, so the exit code belongs to that one.
  const direct = await tried({ '/about': to('/about/'), '/about/': about }, {}, ['--visit', 'about/']); assert.equal(direct.code, 0, direct.out);
});

for (const part of [0, 1, 2]) test(`Offline: another ticket, booking, order or invoice in place of the one that was opened is no pass. What the server changes itself is fine (${part + 1} of 3)`, async () => {
  const at = (path) => (text) => text.replace("if (pathname === '/broken')", `${path}\n    if (pathname === '/broken')`);
  const record = (kind, words) => page(`<h2>Your ${kind}</h2><p>${words}</p>`);
  const TICKET = 'QX 4821, Hamburg to Berlin at 14:05, platform 4, coach 7, seat 12A, for Ana Berg';
  // One copy for every id, as with ignoreSearch. The page gets its data from an address that is the same for every record.
  const loads = (kind) => page(`<h2>Your ${kind}</h2><p id="data">Loading</p>`, { scripts: `<script>fetch('/api/${kind}').then((r) => r.text()).then((text) => { document.querySelector('#data').textContent = text; })</script>` });
  const every = { ticket: ['seat 12A', 'seat 14C'], 'platform-page': ['platform 4', 'platform 9'], time: ['14:05', '14:35'], who: ['Ana Berg', 'Ben Berg'], 'way-back': ['Hamburg to Berlin', 'Berlin to Hamburg'], cancelled: ['Ana Berg', 'Ana Berg, cancelled on Monday'], booking: ['room 214', 'room 412'], order: ['order 55012', 'order 55021'], invoice: ['80 euros', '180 euros'],
    thousands: ['200 euros', '1,200 euros'], minus: ['50.20', '-50.20'], currency: ['$480', '€480'], part: ['INV-2024', 'INV-2024-7'], field: ['FR 4821', 'FR 9977'], member: ['Member 5512', 'Member 5513'], state: ['>Approved', '>Rejected'], choice: ['value="aisle">', 'value="aisle" checked>'],
    return: ['value="Rome"> to <input readonly value="Paris"', 'value="Paris"> to <input readonly value="Rome"'], box: ['<input type="checkbox"> Wheelchair', '<input type="checkbox" checked> Wheelchair'], pressed: ['aria-checked="true">Saturday</button> <button role="radio" aria-checked="false"', 'aria-checked="false">Saturday</button> <button role="radio" aria-checked="true"'],
    second: ['<input readonly>', '<input readonly value="Ben Holm">'], meals: ['<option>Dinner', '<option selected>Dinner'] };
  const wrong = Object.fromEntries(Object.entries(every).filter((_, i) => i % 2 === part));
  const base = { booking: 'Booking 7310, room 214, two nights from 3 May 2027, breakfast at eight', order: 'This is order 55012, one lamp and three chairs, 240 euros, on its way', invoice: 'Invoice 2027 0045, one radio, 80 euros, payable until 31 January',
    thousands: 'You still have to pay 200 euros until Friday', minus: 'The balance of your account is 50.20 today', currency: 'The lamp costs $480 with delivery', part: 'Payment for INV-2024 is on its way', field: 'Your card for the library is ready and waits at the desk <input readonly value="FR 4821">', member: 'The climbing hall opens at noon, shoes are free on your first evening</p><aside>Member 5512</aside><p>Show it at the door',
    state: 'Refund for a broken kettle, sent back in November</p><p role="status">Approved</p><p>Money arrives within a week', choice: 'Where do you want to sit during the flight to Lisbon? <label><input type="radio" name="s" value="window" checked>Window</label> <label><input type="radio" name="s" value="aisle">Aisle</label>',
    return: 'The night train has a dining car and beds for everybody, from <input readonly value="Rome"> to <input readonly value="Paris">', box: 'A small plane takes you over the glaciers, and a guide tells you what you see <label><input type="checkbox"> Wheelchair needed</label>', pressed: 'Rowing course on the lake, this is the day that you have chosen <button role="radio" aria-checked="true">Saturday</button> <button role="radio" aria-checked="false">Sunday</button>',
    second: 'The sauna is heated from noon and towels are on the shelf. Guests <input readonly value="Ana Berg"> <input readonly>', meals: 'The hut on the mountain cooks for you, choose what you would like to eat there <select multiple><option selected>Breakfast</option><option>Dinner</option></select>' };
  const pages = {}; let worker = '';
  for (const [name, [from, to]] of Object.entries(wrong)) { const text = base[name] || TICKET; assert.ok(text.includes(from), name); pages[`/${name}`] = name === 'ticket' ? loads(name) : record(name, text); if (name === 'ticket') pages['/api/ticket'] = { type: 'text/plain', body: text }; worker += `if (pathname === '${name === 'ticket' ? '/api/ticket' : `/${name}`}') { const own = await caches.match(request); return new Response((await own.text()).replace('${from}', '${to}'), { headers: own.headers }); }\n    `; }
  pages['/right'] = record('ticket', TICKET);
  pages['/queue'] = page('<h2>Waiting room</h2><p>You are number <b id="n"></b> of the people who opened this page. Take a seat by the window, it will not take long.</p>', { scripts: "<script>localStorage.n = (Number(localStorage.n) || 4711) + 1; document.querySelector('#n').textContent = localStorage.n;</script>" });
  pages['/clock'] = page(`<h2>Harbour</h2><p>The next boat leaves at 23:55. It is <b id="t"></b> now.</p>`, { scripts: "<script>const show = () => { document.querySelector('#t').textContent = new Date().toTimeString().slice(0, 5); }; show(); setInterval(show, 500);</script>" });
  // Lists, offers and signs that change by themselves.
  const mixed = (count) => () => { const goods = ['Lamp 40', 'Chair 85', 'Radio 60', 'Bell 15', 'Drum 120', 'Kettle 35']; return page(`<h2>Little shop</h2><p>We deliver on every working day of the week, and a card with your wishes is free. Bring back what you do not like within thirty days.</p><ul>${goods.sort(() => Math.random() - 0.5).slice(0, count).map((good) => `<li>${good}</li>`).join('')}</ul>`); };
  pages['/list'] = { get body() { return mixed(6)(); } };
  pages['/sign'] = page('<p role="status" id="s"></p><h2>Garden</h2><p>The roses need water in the morning and shade at noon.</p>', { scripts: "<script>fetch('/parts/sign', { method: 'HEAD' }).then(() => 'Connected', () => 'No internet, this is a saved copy').then((text) => { document.querySelector('#s').textContent = text; })</script>" }); pages['/parts/sign'] = 'Connected';
  // A live region around the whole app is no place for messages, and a bar for cookies is only there at the first visit.
  pages['/region'] = page('<h2>Sailing</h2><div aria-live="polite"><p>Little wooden boat, rented by Eva Lund. Life jackets hang behind the green door, oars are under the bench.</p></div>'); worker += "if (pathname === '/region') { const own = await caches.match(request); return new Response((await own.text()).replace('Eva Lund', 'Max Holm'), { headers: own.headers }); }\n    ";
  pages['/cookies'] = page('<h2>Swimming</h2><p>The outdoor pool opens in May and closes with the first storm of September. Lanes one and two belong to swimmers who train, children learn in the shallow half, towels and goggles can be borrowed from Mister Olsen, and whoever forgets a cap finds plenty in the basket beside the showers.</p><div id="bar"></div>', { scripts: "<script>if (!document.cookie.includes('seen')) { document.querySelector('#bar').textContent = 'We keep one small note about your visit'; } document.cookie = 'seen=1; path=/';</script>" });
  // A control of its own kind: no text, and its value is a number.
  pages['/stars'] = page('<h2>Ferry</h2><p>Tell us how you liked the crossing, the crew reads every answer.</p><star-rating role="radio" aria-checked="true"></star-rating>', { scripts: "<script>document.querySelector('star-rating').value = 4;</script>" });
  // The server writes the minute into the page, and the saved copy keeps its own.
  pages['/stamp'] = { get body() { return page(`<h2>Water</h2><p>The harbour is two metres deep. Measured at ${new Date().toTimeString().slice(0, 5)}.</p>`); } };
  // One copy for every ?id=, and a page that changes to the last id that it remembers.
  const pass = (id) => record('pass', `Number ${id}, one seat by the window, please show this at the door`); Object.assign(pages, { '/pass': pass(4822), '/pass-other': pass(4821), '/moved': page('<p>Your pass is ready. Show it at the door.</p>', { scripts: "<script>fetch('/parts/never').catch(() => history.replaceState(null, '', '?id=1'))</script>" }), '/parts/never': 'ok' });
  worker += "if (pathname === '/pass') return caches.match('/pass-other');\n    ";
  // This worker takes the wrong one from its cache with a connection too, so both looks through it are the same.
  const locker = (id) => record('locker', `The locker ${id} is next to the stairs, bring your own padlock`); Object.assign(pages, { '/first': locker(717), '/first-other': locker(177) }); const first = "if (pathname === '/first') return caches.match('/first-other');\n    ";
  const result = await tried(pages, { lost: ['/parts/never', '/parts/sign'], worker: (text) => at(worker)(text).replace('const response = await fetch(request);', `${first}const response = await fetch(request);`).replace("'/not-found', '/login'", "'/not-found', '/login', '/pass-other', '/first-other'") }, ['--visit', (part < 2 ? Object.keys(wrong) : ['right', 'queue', 'clock', 'stamp', 'list', 'sign', 'cookies', 'stars', 'region', 'first', 'pass?id=4822', 'moved?id=2']).join(',')]); const about = (name) => result.about(`Offline: /${name}`) || assert.fail(result.out + result.err);
  for (const name of Object.keys(wrong)) { const { ok, answer, text } = about(name); assert.deepEqual([ok, answer], [false, 'not proven'], `${name}: ${text}`); assert.match(text, /not the same as the server sends/); assert.ok(!/4821|14C|412|55021|Ben/.test(text), text); }
  if (part < 2) return assert.equal(result.code, 1);
  for (const name of ['right', 'queue', 'clock', 'stamp', 'list', 'sign', 'cookies', 'stars']) assert.equal(about(name).answer, 'works', `${name}: ${about(name).text}`);
  assert.equal(about('region').answer, 'not proven', about('region').text);
  assert.equal(about('first').answer, 'not proven', about('first').text); assert.match(about('first').text, /not the same as the server sends/);
  assert.equal(about('pass?id=[hidden]').answer, 'not proven', about('pass?id=[hidden]').text); assert.match(about('pass?id=[hidden]').text, /Compare it yourself/);
  assert.equal(about('moved?id=[hidden]').answer, 'fails', about('moved?id=[hidden]').text); assert.match(about('moved?id=[hidden]').text, /the value of "id" is not the same any more/); assert.equal(result.code, 1);
});

test('stable controls, case and extra times survive browser sampling and reports hide bare values', async () => {
  const input = (value) => `<input value="${value}">`;
  const name = ['North', 'ExamplePassenger', 'East', 'Standard'].map(input).join('');
  const pair = '<input type="radio" name="seat" value="Window" checked><input type="radio" name="seat" value="Aisle">';
  const cases = {
    passenger: [name, name.replace('ExamplePassenger', '')],
    options: [name + pair, name],
    reference: ['<p>Booking code aBcDe</p>', '<p>Booking code AbCdE</p>'],
    typed: [input('aBcDe'), input('AbCdE')],
    extra: ['<p>15:00</p>', '<p>15:00 17:00</p>'],
    bare: ['', "<script>history.replaceState(null, '', '?ExamplePassenger')</script>"],
    intact: [name + pair, name + pair],
  };
  const ticket = (key, body) => page(`<h2>${key}</h2><p>Keep this train ticket for the entire journey.</p>${body}`);
  const pages = {}; const replies = [];
  for (const [key, [before, after]] of Object.entries(cases)) {
    pages['/' + key] = ticket(key, before);
    replies.push(`if (pathname === '/${key}') return new Response(${JSON.stringify(ticket(key, after))}, { headers: { 'Content-Type': 'text/html' } });`);
  }
  const worker = (text) => text.replace("if (pathname === '/broken')", () => replies.join('\n') + "\nif (pathname === '/broken')");
  const result = await tried(pages, { worker }, ['--visit', Object.keys(cases).join(',')]);
  const report = (key) => result.about('Offline: /' + key) || assert.fail(result.err || result.out);
  for (const key of ['passenger', 'options', 'reference', 'typed', 'bare']) {
    assert.equal(report(key).answer, 'not proven', key + ': ' + report(key).text);
    assert.equal(report(key).ok, false);
  }
  assert.equal(report('intact').answer, 'works');
  assert.equal(report('extra').answer, 'works');
  assert.match(report('extra').remark, /extra clock time/);
  assert.equal(result.code, 1);
  assert.doesNotMatch(result.out + result.err, /ExamplePassenger|aBcDe|AbCdE|17:00/);
  const plain = await tried(pages, { worker }, ['--visit', 'bare'], true);
  assert.equal(plain.code, 1);
  assert.match(plain.out, /a query parameter/);
  assert.doesNotMatch(plain.out + plain.err, /ExamplePassenger/);
});

test('the same words cannot hide another record, a missing departure or a changed form value', async () => {
  const record = (name, fields = '', script = '') => page(`<h2>${name}</h2><p>Show this ticket at the entrance to the concert hall.</p>${fields}`, { scripts: script });
  const fields = {
    time: ['<input type="time" value="12:30">', '12:30', '18:45'],
    amount: ['<input type="number" step="0.01" value="-50.20">', '-50.20', '50.20'],
    departure: ['<p>Departure at 12:30</p>', '12:30', ''],
    date: ['<input type="date" value="2026-09-15">', '2026-09-15', '2026-09-16'],
    cleared: ['<input value="London"><input type="time" value="12:30"><input value="express">', '12:30', ''],
  };
  const move = (to) => `<script>history.replaceState(null, '', '${to}')</script>`;
  const pages = { '/controlled': record('Controlled'), '/added': record('Added'), '/hash': record('Hash', '', move('#/order/4821')),
    '/correct': record('Correct', fields.time[0] + fields.amount[0]), '/campaign': record('Campaign') };
  const alternate = { '/added': record('Added', '', move('?id=4822')), '/hash': record('Hash'), '/campaign': record('Campaign', '', move('?utm_source=app')) };
  const excluded = (value) => record('Settings', `<input type="hidden" aria-selected="true" value="${value}"><input type="file"><input type="password" aria-pressed="false" value="${value}">`);
  pages['/login'] = excluded('private-before');
  alternate['/login'] = excluded('private-after');
  for (const [name, [html, from, to]] of Object.entries(fields)) {
    pages['/' + name] = record(name, html);
    alternate['/' + name] = record(name, html.replace(from, to));
  }
  const reply = (path, body) => `if (pathname === '${path}') return new Response(${JSON.stringify(body)}, { headers: { 'Content-Type': 'text/html' } });\n`;
  const worker = (text) => text.replace('const response = await fetch(request);', () => reply('/controlled', record('Controlled', '', move('?id=4822'))) + 'const response = await fetch(request);')
    .replace("if (pathname === '/broken')", () => Object.entries(alternate).map(([path, body]) => reply(path, body)).join('') + "if (pathname === '/broken')");
  const result = await tried(pages, { worker }, ['--visit', ['controlled?id=4821', 'added', 'hash', 'correct', 'campaign', 'login', ...Object.keys(fields)].join(',')]);
  const report = (path) => result.about('Offline: /' + path) || assert.fail(result.err || result.out);
  for (const name of ['correct', 'campaign', 'login']) assert.equal(report(name).answer, 'works', report(name).text);
  for (const name of ['controlled?id=[hidden]', 'added', 'hash', ...Object.keys(fields)]) {
    assert.equal(report(name).ok, false, name + ': ' + report(name).text);
    assert.match(report(name).answer, /^(fails|not proven)$/);
  }
  assert.doesNotMatch(result.out + result.err, /4821|4822|18:45|50\.20|2026-09-16|private-(before|after)/);
  assert.equal(result.code, 1);
});
