#!/usr/bin/env node
/*
 * Makes VAPID keys on this computer and adds them to an env file. No packages, no network.
 *   node make-keys.mjs --subject mailto:you@example.com [--file .env]
 * Only the public key is printed, so the private key does not end up in a chat or a log.
 */
import { generateKeyPairSync } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';

const HELP = `Makes the two keys for push messages and adds them to a file:
  --subject mailto:you@example.com   who is responsible for the messages: an email address, or a page with https://
  --file .env                        the file for the keys, counted from the folder you are in (default: .env)
It keeps what is in the file, and stops when there are VAPID keys already.`;
const args = process.argv.slice(2);
const options = {};
const stop = (text) => { console.error(text); process.exit(1); };
if (args.some((arg) => ['--help', '-h'].includes(arg))) { console.log(HELP); process.exit(0); }
for (let i = 0; i < args.length; i += 2) {
  if (!['--subject', '--file'].includes(args[i])) stop(`I do not know "${args[i]}".\n\n${HELP}`);
  if (!args[i + 1] || args[i + 1].startsWith('--')) stop(`${args[i]} needs a value.\n\n${HELP}`);
  options[args[i].slice(2)] = args[i + 1];
}
const { subject, file = '.env' } = options;
if (!subject || !/^(mailto:[^@\s]+@[^@\s]+\.[^@\s]+|https:\/\/\S+)$/.test(subject)) stop('Say who is responsible for the messages: --subject mailto:you@example.com');
let old = '';
try { if (existsSync(file)) old = readFileSync(file); } catch (error) { stop(`${file} cannot be read (${error.code}). Nothing was written.`); }
if (old.includes('\0')) stop(`${file} is not saved as UTF-8, so I cannot see whether it has VAPID keys. Nothing was written. Save it as UTF-8 and run this again.`);      // Windows PowerShell writes UTF-16
old = old.toString();
if (/^\s*(export\s+)?VAPID_/m.test(old)) stop(`${file} already has VAPID keys. Keep them: new keys cut off everyone who subscribed with the old ones.`);

const key = generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey.export({ format: 'jwk' });
const publicKey = Buffer.concat([Buffer.from([4]), Buffer.from(key.x, 'base64url'), Buffer.from(key.y, 'base64url')]).toString('base64url');
try { appendFileSync(file, `${old && !old.endsWith('\n') ? '\n' : ''}VAPID_SUBJECT=${subject}\nVAPID_PUBLIC_KEY=${publicKey}\nVAPID_PRIVATE_KEY=${key.d}\n`, { mode: 0o600 }); } catch (error) { stop(`${file} cannot be written (${error.code}).`); }
console.log(`Public key (goes in your page): ${publicKey}\nBoth keys are in ${file}. Keep that file on the server and out of git.`);
