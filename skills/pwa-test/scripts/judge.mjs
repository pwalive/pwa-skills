/*
 * Decides what a page proves when it is opened without a connection. No browser and no network in here.
 * A view is what a person could see: { address, status, title, heading, words, parts, marked, controlled, ... }.
 * The answer is "works" (its own content is visible), "fails" (something else is), or "not proven" (nobody can tell from this).
 */
import { hideValues, isSignIn } from './routes.mjs';

const ENOUGH = 0.8;                          // so much of the page's own text must be visible again
const ALIKE = 0.95;                          // above this, two views show the same
const lower = (word) => word.toLowerCase();
/** The words that two texts have in common, each one as often as it is in both. */
export function common(a, b, key = lower) {
  const left = new Map();
  for (const word of b.map(key)) left.set(word, (left.get(word) || 0) + 1);
  return a.map(key).filter((word) => left.get(word) > 0 && left.set(word, left.get(word) - 1));
}
const like = (a, b) => (a.length && b.length ? (2 * common(a, b).length) / (a.length + b.length) : 0);
/** Many "not found" pages repeat the address, so its words do not count when two pages are compared. */
function rest(view) {
  let address = view.address.toLowerCase();
  try { address = decodeURI(address); } catch { /* it stays as it is */ }
  const own = address.match(/[\p{L}\p{M}\p{N}]+/gu) || [];
  return view.words.filter((word) => !own.includes(lower(word)));
}
export const alike = (a, b) => like(a.words, b.words) >= ALIKE || like(rest(a), rest(b)) >= ALIKE;
const without = (words, views) => { const known = new Set(views.flatMap((view) => view.words.map(lower))); return words.filter((word) => !known.has(lower(word))); };
const place = (address) => { const { pathname, search } = new URL(address); return hideValues(pathname + search); };
/** Long text that every page has can make two pages look alike. Then the words count that the other pages do not have. */
export function twins(a, b, others) {
  const [own, its] = [a, b].map((view) => without(rest(view), others));
  return alike(a, b) && (!own.length || like(own, its) >= 0.5);
}
/** An answer of the site itself or of a server that belongs to it. For www.example.com and app.example.com that is example.com and all below it. */
export function ofSite(address, site) {
  const { hostname } = new URL(address);
  const above = site.hostname.replace(/^[^.]+\./, '');
  const name = /^[\d.]+$|:|^[^.]+$|^(ac|co|com|edu|go|gov|ne|net|or|org)\.[a-z]{2}$/.test(above) ? site.hostname : above;      // not for 127.0.0.1, example.com and example.co.uk
  return hostname === site.hostname || hostname === name || hostname.endsWith(`.${name}`);
}
const kindOf = ({ text }) => text.replace(/\d+/g, '#');
const NO_ANSWER = /fetch|network|\bload|offline|connection|abort|time[d ]*out|ServiceWorker|^(\w*Event$|EncodingError)/i;       // how scripts say that a request failed. A file that does not load gives an Event
/**
 * What the scripts of a page miss without a connection. `gone`: data that came with a connection and does not come now.
 * `stopped`: an error that ended a script, and that did not come with a connection. `gaveUp`: a request failed and nobody
 * dealt with it, but the script itself went on. What a page only reports to a server brings no answer, so it does not count,
 * and neither does the check for a new worker.
 */
export function missed(was, now, site) {
  const key = ({ method, url }) => `${method} ${url.replace(/[?#].*$/, '')}`;
  const before = new Map((was.data || []).filter(({ works, empty }) => works && !empty).map((item) => [key(item), item]));
  const reports = new Set((was.data || []).filter(({ works, empty }) => works && empty).map(key));
  const works = (item) => item.works && !(item.html && before.get(key(item))?.html === false);      // a web page in place of the data
  const fine = new Set((now.data || []).filter(works).map(key));
  const gone = [...new Map((now.data || []).filter((item) => !works(item) && before.has(key(item)) && !fine.has(key(item)) && ofSite(item.url, site)).map((item) => [key(item), item.url])).values()];
  const known = new Set((was.errors || []).map(kindOf));
  const fresh = (now.errors || []).filter((error) => !known.has(kindOf(error)));
  const failed = (now.data || []).filter((item) => !works(item));
  const noAnswer = ({ promise, text }) => promise && (NO_ANSWER.test(text) || failed.length > 0 || now.foreign?.length > 0);
  const harmless = ({ text }) => /update a ServiceWorker/.test(text) || (failed.length > 0 && failed.every((item) => reports.has(key(item))));
  return { gone, stopped: fresh.find((error) => !noAnswer(error)), gaveUp: fresh.find((error) => noAnswer(error) && !harmless(error)) };
}
const tokensIn = (value) => { let text = value || ''; try { text = decodeURI(text); } catch { /* it stays as it is */ } return text.match(/[\p{L}\p{M}\p{N}]+/gu) || []; };
const wordsIn = (value) => tokensIn(value).map(lower);
/** A short page with a link to a sign-in, such as "Please sign in". A link that other pages have too says nothing. */
export const leadsToSignIn = ({ words, links = [] }, others, site) => words.length <= 40 && links.some((link) => /^https?:/.test(link) && isSignIn(new URL(link), site) && !others.some((view) => view?.links?.includes(link)));
const samePath = (a, b) => new URL(a).pathname.replace(/\/$/, '') === new URL(b).pathname.replace(/\/$/, '');

// What only counts visits or fools a cache says nothing about the page.
const NOISE = /^(utm_\w+|_+|_?ts|timestamp|cache_?bust(er)?|nonce|fbclid|gclid)$/i;
// A rotating record identifier is still an identifier. Never use a different record to explain a mismatch.
const identifies = (key) => /(?:^|[._-])(?:id|uuid|record|ticket|order|invoice|booking|seat)(?:\[\])?$/i.test(key) || /(?:Id|ID)$/.test(key);
// A repeated key can select a different record when its first value changes. Keep its order and distinguish ?id= from no id.
const valuesIn = (params, key) => params.has(key) ? JSON.stringify(params.getAll(key)) : null;
const routeIn = (view) => view.route || /^#!?\/.*/.exec(new URL(view.address).hash)?.[0] || '';
/** Is it another record of the same page, such as ?id=2 in place of ?id=1? Returns the name of what is different, and whether it is only missing. */
function otherRecord({ asked, was, now, server, later }) {
  // The same worker can select the wrong record on both visits. Compare with the independent visit as well.
  const route = routeIn(now);
  if (route !== routeIn(was) || (server && route !== routeIn(server))) {
    return { key: 'what is behind the "#"', missing: !route, definite: Boolean(route && routeIn(was)) };
  }
  const urls = [asked, was.address, now.address, server?.address || was.address].map((address) => new URL(address));
  const addresses = urls.map((url) => url.searchParams);
  for (const key of new Set(addresses.flatMap((params) => [...params.keys()]))) {
    if (NOISE.test(key)) continue;
    const [wanted, before, seen, direct] = addresses.map((params) => valuesIn(params, key));
    // A canonical redirect is fine when the server confirms it.
    if (seen === before && seen === direct && (wanted === null || seen === wanted || server)) continue;
    // Only independent visits can establish variation. Never excuse a missing or newly introduced key this way.
    const variable = !identifies(key) && wanted === null && before !== null && seen !== null && direct !== null;
    if (variable && server && later.some((view) => {
      const value = valuesIn(new URL(view.address).searchParams, key);
      return value !== null && value !== direct;
    })) continue;
    // URLSearchParams turns a bare value into a key. Never copy it into prose, even when it also occurs with "=".
    const bare = urls.some((url) => url.search.slice(1).split('&').some((part) => part && !part.includes('=')));
    const name = !bare && /^[a-z][a-z_-]{0,39}$/i.test(key) ? `the value of "${key}"` : 'a query parameter';
    return { key: name, missing: seen === null, definite: wanted !== null && seen !== wanted && (before === wanted || direct === wanted), variable };
  }
  return null;
}
// Form values are exact. In prose, preserve mixed case, letters with digits, and values following identifier labels.
const code = (word, i, words) => /\p{Ll}.*\p{Lu}/u.test(word) || (/\p{N}/u.test(word) && /\p{L}/u.test(word)) || /^(code|id|ref|reference|booking|ticket|order|invoice)$/i.test(words[i - 1]);
const comparable = (part) => (word, i, words) => part === 'fields' || code(word, i, words) ? word : lower(word);
/** A run records the original positions that disappeared and the tokens that replaced them. */
function changes(a, b, part) {
  const [left, right] = [a, b].map((words) => words.map(comparable(part)));
  let start = 0; while (start < left.length && start < right.length && left[start] === right[start]) start += 1;
  let end = 0; while (end < left.length - start && end < right.length - start && left.at(-1 - end) === right.at(-1 - end)) end += 1;
  const [n, m] = [left.length - start - end, right.length - start - end];
  // The longest text that both have in common, in the same order.
  const row = m + 1; const size = new Uint16Array((n + 1) * row);
  for (let i = n - 1; i >= 0; i -= 1) for (let j = m - 1; j >= 0; j -= 1) size[i * row + j] = left[start + i] === right[start + j] ? size[(i + 1) * row + j + 1] + 1 : Math.max(size[(i + 1) * row + j], size[i * row + j + 1]);
  const runs = []; let run = null;
  for (let i = 0, j = 0; i < n || j < m;) {
    if (i < n && j < m && left[start + i] === right[start + j]) { run = null; i += 1; j += 1; continue; }
    if (!run) runs.push(run = { at: start + i, gone: [], came: [] });
    if (j >= m || (i < n && size[(i + 1) * row + j] >= size[i * row + j + 1])) { run.gone.push(start + i); i += 1; } else { run.came.push(b[start + j]); j += 1; }
  }
  return runs;
}
/**
 * Words and figures that are others than they should be, although nothing failed to load. On a ticket or an invoice one of
 * them is enough to make it another one. `should` is the page as the server sends it, `later` the same page some more
 * times: what is different there changes at every visit, such as a clock, an offer or a quote of the day. `known`: words of the
 * offline page. Returns how many are left that nobody can explain, and what a person should look at.
 */
function unexplained(should, now, later, known, calm) {
  let count = 0; const notes = { message: 0, around: 0, fields: 0, clocks: 0 };
  // The name, how strict, and the list. "all": also what is only gone or only new. "other": something else stands there now.
  const parts = [['words', 'all', (view) => view.words], ['outside', 'other', (view) => view.outside || []], ['title', 'other', (view) => tokensIn(view.title)], ['figures', 'required', (view) => view.figures || []], ['fields', 'other', (view) => view.fields || []], ['around', 'look', (view) => view.around || []]];
  for (const [part, rule, of] of parts) {
    const [before, after] = [of(should), of(now)];
    if (part === 'figures') {
      const clocks = (values) => values.filter((value) => /^\d{1,2}:\d\d/.test(value)).length;
      notes.clocks = Math.max(0, clocks(after) - Math.max(clocks(before), ...later.map((view) => clocks(of(view)))));
    }
    if (rule !== 'all' && (!before.length || (!after.length && rule !== 'required' && part !== 'fields'))) continue;
    const runs = changes(before, after, part);
    if (!runs.length) continue;
    const isNumber = (i) => /\p{N}/u.test(before[i]);
    // Everything between two places that change at every visit belongs to the same offer or quote, also when a word is the same by chance.
    const moving = new Set(); const spots = new Set();
    for (const view of later) for (const { at, gone } of changes(before, of(view), part)) { spots.add(at); gone.forEach((i) => moving.add(i)); if (gone.length) spots.add(gone.at(-1) + 1); }
    // A list that the server mixes itself may stand in any order, but only between the first and the last place that it mixes.
    const same = (a, b) => a.length === b.length && common(a, b, comparable(part)).length === a.length;
    const span = later.some((view) => same(before, of(view)) && changes(before, of(view), part).length) && same(before, after) ? [...moving, ...spots].sort((a, b) => a - b) : [];
    if (span.length && runs.every(({ at, gone }) => at >= span[0] && Math.max(at, ...gone) <= span.at(-1))) continue;
    let last = -9; for (const i of [...moving].sort((a, b) => a - b)) { if (part !== 'fields' && i - last <= 3) for (let j = last + 1; j < i; j += 1) if (!isNumber(j) && !code(before[j], j, before)) moving.add(j); last = i; }
    // The app may say that there is no connection: with "offline" in it, with words that only the offline page has, or in a place for messages, when
    // most of it is new. A live region around the whole app is no such place.
    const [told, said] = [known.filter((word) => !common([word], before).length), (now.said || []).filter((words) => words.length <= after.length / 2 && common(words, before).length < words.length / 2).flat()];
    const isPair = (words) => words.some((word, i) => i > 0 && known.some((other, j) => j > 0 && lower(other) === lower(word) && lower(known[j - 1]) === lower(words[i - 1])));
    const isOffline = (words) => /(^| )off ?line( |$)/i.test(words.join(' ')) || (common(words, told).length >= Math.max(3, words.length / 2) && isPair(words));
    const buttons = [...(should.buttons || [])];
    for (const { at, gone, came } of runs) {
      const left = gone.filter((i) => !moving.has(i));
      // Times are omitted from ordinary words. Losing one can mean losing the only departure time on a ticket.
      if (rule === 'required') { count += left.length; continue; }
      if (part === 'fields') {
        // Losing even one stable value or choice matters. Removing an already empty text box alone does not.
        const changed = left.filter((i) => before[i] !== '-' || came.some((value) => value !== '-')).length;
        count += changed;
        notes.fields += changed;
        continue;
      }
      if (came.length && !gone.some(isNumber)) {
        // One or two words are no message: "open" in place of "paid", "not yet", or "Rejected" where "Approved" was.
        if (isOffline(came) || (common(came, said).length === came.length && came.length >= (gone.length ? Math.max(3, gone.length + 1) : 2))) { notes.message += came.length; continue; }
      }
      if (rule === 'look') { if (came.length) notes.around += left.length; continue; }
      // Two fields that have changed places: the value is gone here and stands somewhere else.
      const moved = rule === 'other' && !came.length ? common(left.map((i) => before[i]), runs.flatMap((other) => other.came)).length : 0;
      if (came.length) count += left.length; else if (moved) count += moved; else if (rule === 'all') count += left.filter((i) => isNumber(i) || (calm && !common([before[i]], buttons).length)).length;
      if (rule === 'all' && !gone.length && ![at - 1, at].some((i) => moving.has(i)) && !spots.has(at)) count += came.length;
    }
  }
  return { count, notes };
}

/**
 * asked: the address that was promised. was and now: the page with and without a connection. home: it is the start page.
 * strange: the offline page. unknown: what addresses in the same folder show that do not exist. others: the other pages of this check.
 * server: the page from the server itself, past the worker. guest and guestLater: the same for a visitor who was never here. later: the same once or twice more, needed when the answer has `differs`.
 * A page that works can have a `remark`: something that a person should look at. It is also a part of the text.
 */
export function judge({ asked, was, now, server = null, later = [], guest = null, guestLater = [], home = false, strange = null, unknown = [], others = [] }) {
  const result = (answer, text, more) => ({ answer, text, ...more });
  const open = (text) => result('not proven', text);
  const fails = (text, more) => result('fails', text, more);
  const site = new URL(asked);
  const file = (url) => `${new URL(url).origin === site.origin ? '' : new URL(url).hostname}${place(url)}`;
  const noAccount = 'This check has no account, so it never saw the page. Sign in and try it by hand without a connection.';

  // The person named the sign-in page itself, or the heading says what the address says, such as "Waitlist" at /waitlist.
  const signInPage = /((?<![a-z])(log|sign)[-_]?|log|sign)(in|on|up)|regist|passw|auth(?!or)/i.test(site.pathname);
  const itself = wordsIn(was.heading).length > 0 && wordsIn(was.heading).every((word) => wordsIn(site.pathname).includes(word));

  // First: did we see the page itself, with a connection? Without that there is nothing to compare.
  if (was.left) return isSignIn(new URL(was.left), site) ? open(`Asks for a sign-in on ${new URL(was.left).hostname}, also with a connection. ${noAccount}`) : open(`Leads to another site (${new URL(was.left).hostname}), also with a connection. Name a page of this site.`);
  if (was.errorPage) return open('Could not be read, also with a connection.');
  if (was.status >= 400) return fails(`The site itself answers with an error here (${was.status}), also with a connection. Name a page that exists.`);
  if (was.marked) return open('This is the offline page itself, or it carries the mark of the offline page also with a connection.');
  if (!home) {
    if (!samePath(was.address, asked) && isSignIn(new URL(was.address), site)) return open(`Leads to ${place(was.address)}, also with a connection. ${noAccount}`);
    // A sign-in box that every address has, also one that does not exist, says nothing about this page.
    if (was.password && !signInPage && !unknown.some((view) => view.password)) return open(`Asks for a password, also with a connection. ${noAccount}`);
    // The same small form beside another text is a newsletter, not a sign-in.
    if (was.asks?.only && !signInPage && !itself && ![...unknown, ...others].some((view) => view.asks?.text === was.asks.text && like(view.words, was.words) < 0.5)) return open(`Shows little more than a form for an email address or a name, also with a connection${was.heading ? `, with the heading "${was.heading}"` : ''}. That looks like a sign-in. If it is one, this check never saw the page behind it: sign in and try it by hand without a connection.`);
    if (!samePath(was.address, asked) && others.some((view) => view.home && view.address && samePath(view.address, was.address))) return open('Leads to the start page, also with a connection. Is the name right, or does the page need an account?');
    if (unknown.some((view) => twins(was, view, others))) return open('Shows the same as an address that does not exist, also with a connection. Is the name right?');
  }
  if (was.waiting && was.words.length < 30) return open(`Still waited for ${place(was.waiting)}, also with a connection, so its content was never seen.`);
  if (was.words.length < 4 && !was.heading) return open('Shows almost no text, also with a connection, so nothing tells this page from an empty one. Look at it yourself without a connection.');

  // Then: what is there without a connection?
  const name = (view) => `"${view.title || view.heading}"`;
  const instead = was.title === now.title && was.heading === now.heading ? ', not its own content' : ` ${was.title === now.title ? `"${now.heading}" instead of "${was.heading}"` : `${name(now)} instead of ${name(was)}`}`;
  const offlinePage = () => fails(`Shows the offline page${instead}. The page was not saved.`, { offlinePage: true });
  if (now.left) return fails(`Leads to another site (${new URL(now.left).hostname}).`);
  if (now.errorPage) return fails(/^no answer/.test(now.error) ? `Does not open: ${now.error}.` : 'Shows the browser\'s error page.');
  if (now.marked) return offlinePage();
  if (!now.controlled) return fails('Opens, but no service worker is in charge of it. The browser may lose it at any time.');
  if (now.status >= 400) return fails(`Answers with an error (${now.status}).`);
  if (![asked, was.address].some((address) => samePath(address, now.address))) return fails(`Leads to ${isSignIn(new URL(now.address), site) ? 'the sign-in page ' : ''}${place(now.address)} instead.`);
  // An error, a sign-in or half a page of the server is no measure and explains nothing.
  if (server?.address && server.status >= 200 && server.status < 300 && !samePath(server.address, was.address)) {
    return open('The server opens a different path when the worker is bypassed. Check the redirect and the saved record.');
  }
  const usable = (view, than) => view && !(view.status >= 400) && samePath(view.address, was.address) && view.words.length >= than.words.length / 2;
  const fresh = usable(server, was) ? server : null;
  const more = later.filter((view) => usable(view, fresh || was));
  const record = otherRecord({ asked, was, now, server: fresh, later: more });
  if (record) {
    const reason = record.missing ? `Opens without ${record.key} in its address, so it may be another page than the one that was asked for. Compare it yourself.`
      : `Opens another address: ${record.key} is not the same any more.`;
    return result(!record.missing && record.definite ? 'fails' : 'not proven', reason, { differs: !fresh || Boolean(record.variable) });
  }
  if (!now.words.length && was.words.length) return fails('Shows an empty page. Its text is missing.');
  const near = like(now.words, was.words);
  // Another page is shown when this one looks more like it, and has the words that only the other page has.
  const shows = (view) => {
    const its = without(rest(view), [was]);
    return its.length > 0 && like(now.words, view.words) > near && common(its, now.words).length >= its.length * ENOUGH;
  };
  if (strange && shows(strange)) return now.frames ? open('Opens, but a frame in it shows the offline page. What belongs into the frame was not saved.') : offlinePage();
  if (unknown.some(shows)) return fails(`Shows the page for addresses that do not exist${instead}.`);
  const other = others.find(shows);
  if (other) return fails(`Shows the page ${place(other.address)}${instead}.`);

  // The words that only this page has. When its whole text is also somewhere else, only the offline page and the page for unknown addresses count.
  const told = [strange, ...unknown].filter(Boolean);
  const signs = [without(was.words, [...told, ...others]), without(was.words, told)].filter((words) => words.length);
  if (!signs.length && home) signs.push(was.words);
  if (!signs.length) return open('Has no text that the offline page does not have too, so nobody can tell the two apart.');
  // Both have to be there. A list can show the same data as a page, and then only the heading of the page is left in the first one.
  const [own, again] = signs.map((words) => [words, common(words, now.words).length]).sort((a, b) => a[1] / a[0].length - b[1] / b[0].length)[0];
  if (was.waiting && !was.shared && own.length < 30) return open(`Still waited for ${place(was.waiting)}, also with a connection, so its content was never seen.`);
  const lost = now.missing[0] || now.lost?.[0];
  const bareOf = (url) => url.replace(/\?.*$/, '');
  const { gone, stopped, gaveUp } = missed(was, now, site);
  // Frames that people see. One of the same site is a part of the app, a video or a map of another company is not.
  const shut = (was.windows || []).filter((url) => was.opened?.includes(url) && now.shut?.some((other) => bareOf(other) === bareOf(url)));
  const ownWindow = shut.find((url) => ofSite(url, site));
  // Nothing failed, and there is as much to read as before: a quote of the day, or offers in another order.
  const keyOf = ({ method, url }) => `${method} ${bareOf(url)}`;
  const smaller = (was.data || []).find((item) => item.size > 20 && (now.data || []).some((other) => keyOf(other) === keyOf(item) && other.works && other.size < item.size / 2));
  const quiet = !lost && !smaller && !gone.length && !stopped && !gaveUp && !now.foreign?.length;
  const calm = quiet && Math.abs(now.words.length - was.words.length) <= was.words.length / 10;
  if (calm && again > 0 && again < own.length * ENOUGH) return open(`Opens with as much text as before, but ${own.length - again} of ${own.length} words are others, and nothing failed to load. The text may change at every visit. Compare it yourself.`);
  // Some words may change. When data did not load at the same time, they are more likely gone.
  if (again < own.length * ENOUGH || (again < own.length && now.lost?.length)) return result(again < own.length / 2 ? 'fails' : 'not proven', `Opens, but ${again ? 'a part of ' : ''}its own content is missing: ${again} of ${own.length} words that only this page has can be seen. ${lost ? `${file(lost)} did not load.` : ownWindow ? `The frame with ${file(ownWindow)} did not load.` : 'Is the data for it saved too?'}`);
  if (was.heading && was.heading !== now.heading) return open(`Shows its text, but the heading is "${now.heading}" and not "${was.heading}".`);
  if (now.parts < was.parts / 2) return open(`Shows its text, but only ${now.parts} of ${was.parts} pictures, links, buttons and fields are there.`);
  if (now.missing.length) return open(`Shows its text, but ${file(now.missing[0])}${now.missing.length > 1 ? ` and ${now.missing.length - 1} more` : ''} did not load, so a part of it may not work.`);
  if (was.clear >= 0.5 && now.clear < 0.2) return open('Its text is in the page, but something lies over it, or it is transparent. Look at it yourself without a connection.');
  // A list can stand outside of <main>, and then <main> alone looks complete.
  const around = (views) => without(was.outside || [], views.map((view) => ({ words: [...view.words, ...(view.outside || [])] })));
  const missingOf = (words) => words.length - common(words, [...now.words, ...(now.outside || [])]).length;
  const [beyond, absent] = [around([...told, ...others]), around(told)].map((words) => [words, missingOf(words)]).sort((a, b) => b[1] / (b[0].length || 1) - a[1] / (a[0].length || 1))[0];
  const most = absent > 2 && absent > beyond.length / 2;
  // Data that the page did not even ask for can be missing too. Without that it is a quote of the day, or a greeting for the first visit.
  const notAsked = (was.data || []).some((item) => item.works && !item.empty && !(now.data || []).some((other) => keyOf(other) === keyOf(item)));
  const changed = most && quiet && !notAsked && !(was.live && (now.outside || []).length < was.outside.length * ENOUGH);
  if (most && !changed && !now.foreign?.length) return open(`Shows its main text, but ${absent} of ${beyond.length} words outside of <main> are gone. ${lost ? `${file(lost)} did not load.` : 'Is the data for them saved too?'}`);
  const emptied = (was.filled || 0) - (now.filled || 0);
  if (emptied > 0 && (emptied >= was.filled / 2 || !was.fields?.length || was.fields.length >= 500)) return open(`Shows its text, but ${emptied} of ${was.filled} fields that were filled in are empty. Is the data for them saved too?`);
  if (ownWindow) return open(`Shows its text, but the frame with ${file(ownWindow)} did not load.`);
  const from = ({ url }) => (/^https?:/.test(url) && !samePath(url, was.address) ? `, in ${file(url)}` : '');
  if (stopped) return open(`Shows its text, but a script stopped with an error that does not come with a connection: "${stopped.text}"${from(stopped)}. A part of it may not work, so try its buttons yourself.`);

  // The worker can show the wrong page with a connection too, so the server itself is the measure.
  const { count: strangeWords, notes } = unexplained({ ...(fresh || was), buttons: [...(was.buttons || []), ...(fresh?.buttons || [])] }, now, more, strange?.words || [], quiet);
  // A bar for cookies or "New here?" is only there at the first visit, and the copy is from that visit. It has to be the visit of this check:
  // when every visitor gets a number of their own, the number of another visitor is a wrong one.
  const isFirst = strangeWords > 0 && usable(guest, was) && !unexplained(was, now, more, strange?.words || [], quiet).count && !unexplained({ ...guest, buttons: was.buttons || [] }, now, guestLater.filter((view) => usable(view, guest)), strange?.words || [], quiet).count;
  if (notes.fields && !isFirst) {
    const why = emptied > 0 ? `${emptied} of ${was.filled} fields that were filled in are empty.` : 'A saved field or choice has changed or disappeared.';
    return result('not proven', `The form is not the same as ${fresh ? 'the server sends' : 'with a connection'}. ${why}`, { differs: true });
  }
  const both = fresh && ['words', 'outside', 'figures', 'fields'].every((part) => !changes(was[part] || [], now[part] || [], part).length) ? ' Both with and without a connection.' : '';
  if (strangeWords && !isFirst) return result('not proven', `Shows nearly the same text, but ${strangeWords} ${strangeWords === 1 ? 'word or number is' : 'words or numbers are'} not the same as ${fresh ? 'the server sends' : 'with a connection'}.${both} It may be another record, such as another ticket or order. Compare it yourself. Is it only a message about the connection? Then give its element role="status".`, { differs: true });

  // It works. What is left for a person to look at?
  const remarks = [];
  if (notes.clocks) remarks.push('An extra clock time appears only offline. Check it against the original record.');
  const many = (count, one, more) => `${count} ${count === 1 ? one : more}`;
  const alsoOnline = [...(was.missing || []).map(file), ...(was.foreign || [])];
  if (!home && was.asks?.only && itself && !signInPage) remarks.push('It is little more than a form for an email address or a name. If that is a sign-in, this check never saw the page behind it.');
  else if (!home && !signInPage && leadsToSignIn(was, [...unknown, ...others], site)) remarks.push('It is short and leads to a sign-in. If people need an account here, this check never saw the page behind it.');
  if (was.asked && !fresh) remarks.push('The server did not send the page a second time, so nobody compared it with the server itself.');
  if (isFirst) remarks.push('The server does not send the same text at every visit, and the copy is like one from a first visit.');
  if (notes.message) remarks.push(`A message has ${many(notes.message, 'word', 'words')} that the page does not have with a connection. Read it.`);
  if (notes.around) remarks.push(`${many(notes.around, 'word', 'words')} in the menus, the head or the foot ${notes.around === 1 ? 'is another one' : 'are others'} than the server sends. Fine for a sign that there is no connection, not for a name.`);
  if (now.broken) remarks.push(`${many(now.broken, 'picture is', 'pictures are')} missing.`);
  if (now.silent > (was.silent || 0)) remarks.push(`${many(now.silent - (was.silent || 0), 'sound or video does', 'sounds or videos do')} not play.`);
  if (shut.length) remarks.push(`The frame from ${new URL(shut[0]).hostname} did not load, such as a video, a map or a calendar.`);
  const idle = (now.idle || []).filter((url) => !was.idle?.includes(url));
  if (idle.length) remarks.push(`The script ${file(idle[0])} of a web worker did not load. Try the buttons that need it.`);
  if (was.canvases && (smaller || gone.length)) remarks.push(`The page draws on a canvas, and ${file((smaller || { url: gone[0] }).url)} did not come as with a connection. Look whether the drawing is there.`);
  if (changed) remarks.push(`${absent} of ${beyond.length} words outside of <main> are not there at this visit, and nothing failed to load. Look whether something is missing.`);
  else if (most) remarks.push(`${absent} of ${beyond.length} words outside of <main> are gone. Fine when they come from another company, such as comments.`);
  else if (absent > 2 && smaller) remarks.push(`${absent} of ${beyond.length} words outside of <main> are gone, and ${file(smaller.url)} brought less than with a connection.`);
  if (emptied > 0) remarks.push(`${emptied} of ${was.filled} fields that were filled in are empty.`);
  if (again < own.length) remarks.push(`${own.length - again} of ${own.length} words that only this page has cannot be seen any more.`);
  if (gone.length) remarks.push(`${file(gone[0])}${gone.length > 1 ? ` and ${gone.length - 1} more` : ''} did not load without a connection. Look whether something is missing on the page, and try its buttons.`);
  else if (gaveUp) remarks.push(`A request failed and the script did not expect it: "${gaveUp.text}"${from(gaveUp)}. Try the buttons.`);
  if (alsoOnline.length) remarks.push(`A script or style does not load, also with a connection: ${alsoOnline[0]}${alsoOnline.length > 1 ? ` and ${alsoOnline.length - 1} more` : ''}. Try the buttons.`);
  const broke = (was.errors || []).find(({ promise, url }) => !promise && /^https?:/.test(url) && ofSite(url, site));
  if (broke) remarks.push(`A script stops with an error, also with a connection: "${broke.text}"${from(broke)}. Try the buttons.`);
  if (now.foreign?.length) remarks.push(`A script or style from ${now.foreign[0]} did not load. Fine for statistics, not for a part of the app.`);
  const heading = now.heading && lower(now.heading) !== lower(now.title || now.heading) ? ` with the heading "${now.heading}"` : '';
  return result('works', [`Opens as ${name(now)}${heading}.`, ...remarks].join(' '), remarks.length && { remark: remarks.join(' ') });
}
