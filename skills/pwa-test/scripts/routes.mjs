/*
 * One rule for every address that the audit and the offline check get from a person or from a redirect, and one for what a sign-in is.
 * No packages and no network: it only decides. This file is in two skills, because each one is installed alone.
 *   account    belongs to the folder of the start page:  https://example.com/app/ gives /app/account
 *   /account   belongs to the root of the site:          https://example.com/app/ gives /account
 */
const folderOf = (within) => within.pathname.replace(/\/*$/, '/');
/** True when an address may be opened: the same site and, with a narrower border, the same folder. */
export const isInside = (url, within) => url.origin === within.origin && !url.username && !url.password && `${url.pathname}/`.startsWith(folderOf(within));

/** A session can stand in the path: /cart;jsessionid=5. The type text/html;charset=utf-8 is no address. */
const isWithSession = (word) => word.includes('/') && /(;|%3b)[^;=/?#]{1,60}(=|%3d)/i.test(word) && !/^\W*(text|application|image|font|audio|video|multipart)\//i.test(word);
const hidePath = (path) => path.replace(/(;|%3b)([^;=/?#]{1,60}?)(=|%3d)(?:(?!%3b)[^;/?#])*/gi, '$1$2$3[hidden]');
/** Hides the values in every address of a text. The names stay: /orders?view=[hidden]. Sign-in data and the part after # go too. */
export function hideValues(text) {
  return String(text).replace(/[^\s"'<>]+/g, (found) => {
    if (!/\?|\/\/|^[^#]*#.*=/.test(found) && !isWithSession(found)) return found;             // no address with values
    const address = found.replace(/[.,;:)]+$/, '');                  // the end of a sentence
    const [, front, query] = /^([^?#]*)(?:\?([^#]*))?/.exec(address);
    const parts = (query || '').split('&').filter(Boolean);
    // A part without "=" can be a name or a secret, so it is hidden as well.
    return hidePath(front.replace(/\/\/[^/]*@/, '//[hidden]@')) + (address[front.length] === '?' ? `?${parts.map((part) => (part.includes('=') ? `${part.split('=')[0]}=[hidden]` : '[hidden]')).join('&')}` : '') + found.slice(address.length);
  });
}
/** What a person typed, ready to be shown. */
export const shown = (given) => hidePath(hideValues(String(given).trim().replace(/[\s"'<>]+/g, '%20')));

/** Takes the disguise off a path, also when it was encoded several times: %252e becomes a dot. */
function plain(path) {
  for (let i = 0; i < 9; i += 1) {
    const next = path.replace(/%(25|2e|2f|5c|7f|[01][0-9a-f])/gi, (_, code) => String.fromCharCode(parseInt(code, 16)));
    if (next === path) return path;
    path = next;
  }
  return '\\';                                                       // nobody encodes an honest address so often
}
const steps = (path) => path.split('/').filter((part) => /^\.\.?$/.test(part)).length;

/** Reads an address that a person gave, and refuses what is wrong for every start page. */
export function addressOf(given, start) {
  const text = String(given).trim();
  const refuse = (why) => { throw new Error(`"${shown(text)}" ${why}`); };
  if (/^[a-z]:[\\/]/i.test(text)) refuse('is a folder of this computer. Git Bash turns a name with a slash at the start into one. Write the whole address, such as https://example.com/account');
  if (/[\\\u0000-\u001f\u007f]/.test(text)) refuse('has a \\ or a hidden character in it. Write the address with / only.');
  if (/^#|#!?\//.test(text)) refuse('is a place inside a page, not a page of its own. A server never sees the part after #.');
  if (text.startsWith('//')) refuse('starts with two slashes, which means another site. Write one slash for the root of this site.');
  const path = text.replace(/[?#][\s\S]*$/, '').replace(/^[a-z][a-z\d+.-]*:\/*[^/]*/i, '');
  const bare = plain(path);
  if (bare !== path && (/[\\\u0000-\u001f\u007f]/.test(bare) || steps(bare) > steps(path) || /^\/\//.test(bare) || (bare[0] === '/' && path[0] !== '/'))) refuse('hides a slash, dots or another character behind a % code. Write the address as people see it.');
  const base = new URL(start);
  base.username = base.password = '';                                // otherwise every name would inherit them
  let url;
  try { url = new URL(text, base); } catch { refuse('is not an address that can be read.'); }
  if (!/^https?:$/.test(url.protocol)) refuse('is not a web address.');
  if (url.username || url.password) refuse('has sign-in data in it. Leave that out.');
  url.hash = '';
  return url;
}

/**
 * The address that a person means, seen from the final address of the start page. `within` is the border: the whole
 * site, or a folder of it. Everything outside is refused here, before any request. The part after # is left out.
 */
export function routeOf(given, start, within = '/') {
  const url = addressOf(given, start);
  const border = new URL(within, start);
  const refuse = (why) => { throw new Error(`"${shown(given)}" ${why}`); };
  if (url.origin !== border.origin) refuse(`is not a path of this site (${border.origin}). Write account for a page next to the start page, or /account for one at the root.`);
  if (!isInside(url, border)) refuse(`is outside ${folderOf(border)}, where this check has to stay.`);
  return url;
}

/** Where a redirect leads. `open` is false when the address is outside: then only its text may be judged. */
export function stepTo(location, from, within = '/') {
  let url;
  try { url = new URL(location, from); } catch { return { url: null, open: false }; }
  url.hash = '';
  return { url, open: isInside(url, new URL(within, from)) };
}

/** Judged from the address alone. The name of the server and client_id count only on another site: here a client can be a customer. */
export function isSignIn(url, site) {
  // /userlogin and /weblogin are one, /blog-in-depth and /design-on-demand are none.
  const words = /((?<![a-z])(log|sign)[-_]?|log|sign)(in|on)\b|\bauth(?!(ors?|ored|orship|ority|orities|entic|enticated|enticity)(?![a-z]))|\boauth|\bsso\b|\bsaml|\bopenid/i;
  const has = (names) => [...url.searchParams.keys()].some((name) => names.test(name));
  if (words.test(url.pathname) || /[a-z](Log|Sign)[-_](In|On)\b/.test(url.pathname) || has(/^(redirect_uri|samlrequest)$/i)) return true;
  return url.hostname !== site.hostname && (has(/^client_id$/i) || words.test(url.hostname) || /(^|\.)(accounts?|id|idp|identity)\./i.test(url.hostname));
}

/** Names for a report. Two addresses that differ only in a hidden value get a number, in the order they were given. */
export function namesOf(urls) {
  const names = urls.map((url) => { const { pathname, search } = new URL(url); return hideValues(pathname + search); });
  return names.map((name, i) => (names.indexOf(name) === names.lastIndexOf(name) ? name : `${name} (${names.slice(0, i + 1).filter((other) => other === name).length})`));
}

/** True when a saved answer belongs to a private page: the page itself with any query, or something below it. */
export function belongsTo(saved, page, start) {
  const [copy, own] = [new URL(saved), new URL(page)];
  const path = own.pathname.replace(/\/$/, '');
  if (copy.origin !== own.origin || [...own.searchParams].some(([name, value]) => !copy.searchParams.getAll(name).includes(value))) return false;
  // Everything is below a start page, also the offline page, so there only the page itself counts.
  return copy.pathname.replace(/\/$/, '') === path || (own.pathname !== new URL(start).pathname && copy.pathname.startsWith(`${path}/`));
}

const attributes = (tag) => Object.fromEntries([...tag.matchAll(/([a-z:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)].map(([, name, a, b, c]) => [name.toLowerCase(), (a ?? b ?? c).replace(/&amp;/g, '&')]));
export const blank = (text) => text.replace(/[^\n]/g, ' ');
export const withoutComments = (html) => html.replace(/<!--[\s\S]*?-->/g, blank);
export const tags = (html, name) => [...withoutComments(html).matchAll(new RegExp(`<${name}\\b[^>]*>`, 'gi'))].map(([tag]) => attributes(tag));
/** The tags of a page, without comments and without what stands inside scripts, styles and templates. */
export const markup = (html) => withoutComments(html).replace(/(<(script|style|template)\b[^>]*>)[\s\S]*?(?=<\/\2\s*>|$)/gi, '$1');
export const readableText = (text) => text.replace(/&#(x?)([\da-f]+);/gi, (_, hex, number) => { const sign = parseInt(number, hex ? 16 : 10); return sign > 0 && sign < 0x110000 ? String.fromCodePoint(sign) : ' '; }).replace(/&quot;/gi, '"').replace(/&\w+;/g, ' ');
const words = new Intl.Segmenter('und', { granularity: 'word' });              // it knows languages without spaces too
export const wordsOf = (text) => [...new Set([...words.segment(readableText(text).slice(0, 300000).toLowerCase())].filter(({ isWordLike }) => isWordLike).map(({ segment }) => segment))];
/** What people see. */
export const textOf = (html) => markup(html).replace(/<[^>]+>/g, ' ');
export const seenIn = (html) => wordsOf(textOf(html));
/** Prices, dates, numbers of orders and cards: three digits or more. A year is none, also in 2015-2026, and a phone number is one. */
export const numbersIn = (html) => (readableText(textOf(html)).match(/\p{N}(?:[\s.,:/()+-]*\p{N})*/gu) || []).map((number) => number.replace(/[^\p{N}]/gu, '')).filter((number) => number.length > 2 && !/^((19|20)\d\d){1,2}$/.test(number));

export const LITTLE = 50;                           // a page with a sign-in and more different words than this shows something else too
/**
 * Is this page a sign-in? Its form decides and never a word, so that the answer is the same in every language.
 * "form": a name and one password, and little else. "maybe": it only looks like one. "password": a password alone. "": it is something else.
 * mine: the words that other pages of the site do not have. others: these pages, because a box that every page has says nothing.
 */
export function signIn(html, mine, others, url) {
  const tidy = markup(html);
  // A choice of languages or countries is long, also on a sign-in page.
  const short = tidy.split(/<select\b/i).map((part, i) => (i ? part.replace(/^[\s\S]*?<\/select\s*>/i, ' ') : part)).join(' ');
  const told = new Set(seenIn(short));
  const own = mine.filter((word) => told.has(word));
  const fields = (part) => tags(part, 'input').filter(({ type }) => !/^(hidden|submit|button|image|reset|checkbox|radio|search)$/i.test(type || ''));
  /** Every form with its fields, and what stands outside of all forms as one more. */
  const split = (page) => {
    const pattern = /<form\b[^>]*>[\s\S]*?(?:<\/form\s*>|$)/gi;
    return [...(page.match(pattern) || []), page.replace(pattern, ' ')].map((form) => {
      const all = fields(form);
      return { all, key: all.map(({ type, name, id }) => [type, name || id].join()).join('|'), secrets: all.filter(({ type }) => /^password$/i.test(type || '')), action: tags(form, 'form')[0]?.action || '', shows: all.some(({ value }) => value?.trim()) || /<textarea\b[^>]*>[^<]*[^<\s]/i.test(form) };
    }).filter(({ all, shows }) => all.length || shows);
  };
  const everywhere = others.flatMap((other) => split(markup(other))).map(({ key }) => key);
  const forms = split(tidy).filter(({ key }, i, list) => !everywhere.includes(key) && list.findIndex((other) => other.key === key) === i);
  if (forms.some(({ shows }) => shows)) return '';                                               // a field that is filled in shows data
  const single = ({ secrets: [secret, second] }) => secret && !second && !/new/i.test(secret.autocomplete || '') && !/new|\bold|current|change|confirm|repeat/i.test(`${secret.name || ''} ${secret.id || ''}`);
  const locked = forms.filter(({ secrets }) => secrets.length);
  const logins = locked.filter((form) => single(form) && [2, 3].includes(form.all.length));
  const saves = ({ action }) => { const { url: to } = stepTo(action, url); return to && to.pathname !== url.pathname && !isSignIn(to, url) && /new|change|update|delete|edit|save|setting|profile/i.test(to.pathname); };
  const known = others.flatMap(numbersIn);
  const numbers = new Set(numbersIn(short).filter((number) => !known.includes(number))).size;
  const little = own.length <= LITTLE && !numbers;
  if (little && logins.length === 1 && locked.length === 1 && !saves(logins[0])) return 'form';
  // A second form can be the one for new customers. More text can be advertising.
  if (logins.length && locked.every(({ all, secrets }) => all.length > secrets.length) && own.length <= 2 * LITTLE && numbers < 2) return 'maybe';
  if (!little) return '';
  // A password alone can also be the one for a change, and an email address the one for a newsletter.
  if (locked.length) return locked.length === 1 && single(locked[0]) ? 'password' : '';
  // A page that leads to the sign-in after some minutes shows something until then.
  const [, seconds, refresh] = /^\s*(\d*)[^'"]*?url\s*=\s*['"]?([^'"]+)/i.exec(tags(tidy, 'meta').find((tag) => tag['http-equiv']?.toLowerCase() === 'refresh')?.content || '') || [];
  const next = refresh && Number(seconds) < 10 && stepTo(refresh, url).url;
  return (next && isSignIn(next, url)) || forms.some(({ all }) => all.length === 1 && (/^(email|tel)$/i.test(all[0].type || '') || /user|login|e-?mail|phone/i.test([all[0].name, all[0].id, all[0].autocomplete].join()))) ? 'maybe' : '';
}
