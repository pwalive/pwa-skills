// Which programs of this computer came from a test run? For scripts/test.mjs, which stops them. The computer belongs to a person
// with many other programs, so a guess is not enough: what we cannot prove is not ours.
import { spawnSync } from 'node:child_process';

const windows = process.platform === 'win32';
/** "ps" tells the start of a program only in seconds. Windows is exact, and has to be: it uses a number again soon. */
const SLACK = windows ? 0 : 2000;

/** A date of PowerShell in milliseconds since 1970. Only with what a company computer with "constrained language" allows too. */
const ms = (date) => `$t = ${date}.ToUniversalTime().Ticks - 621355968000000000; $ms = ($t - $t % 10000) / 10000`;
const powershell = (command) => spawnSync('powershell', ['-NoProfile', '-Command', command], { encoding: 'utf8', maxBuffer: 2 ** 26 });

const ask = () => (windows
  ? powershell(`$ErrorActionPreference = 'Stop'; Get-CimInstance Win32_Process | Where-Object CreationDate | ForEach-Object { ${ms('$_.CreationDate')}; "$($_.ProcessId) $($_.ParentProcessId) - $ms $($_.CommandLine -replace '\\s+', ' ')" }`)
  : spawnSync('ps', ['-axww', '-o', 'pid=,ppid=,stat=,lstart=,args='], { encoding: 'utf8', maxBuffer: 2 ** 26, env: { ...process.env, LC_ALL: 'C' } }));
/** Every program: its number, the number of its parent, its start in milliseconds and its command. null: this computer gave no list, or one that we cannot read. */
export function programs({ status, stdout, pid: asked = process.pid } = ask()) {
  const list = status === 0 && stdout ? read(stdout) : [];
  return [process.pid, asked].every((number) => list.some(({ pid }) => pid === number)) ? list : null;     // we are running, and so is the program that makes the list. Without one of us it is wrong or cut short
}
/** The start is a number on Windows, and "Wed Dec 30 20:05:05 2026" from "ps". A program with the state Z has ended and only waits for its parent. */
export const read = (text) => text.split('\n').map((line) => /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(\d{12,}|\w+\s+\w+\s+\d+\s+[\d:]+\s+\d+)(?:\s+(.*))?$/.exec(line.trimEnd()))
  .filter((found) => found && !found[3].startsWith('Z'))
  .map(([, pid, parent, , start, command = '']) => ({ pid: Number(pid), parent: Number(parent), start: /^\d+$/.test(start) ? Number(start) : Date.parse(start), command }));

/** A browser with its profile in the folder of the run. Other programs may name this folder too, such as an editor that shows a file of it. */
const isOurBrowser = (command, folder) => /(?:chrom|edge|brave)[^\\/]*$/i.test(/^"([^"]+)"|^(.+?)(?= -|$)/.exec(command)?.slice(1).find(Boolean) || '')
  && [...command.matchAll(/(?:^|\s)(?:"--user-data-dir=([^"]*)"|--user-data-dir=(?:"([^"]*)"|(\S*)))/g)].some((found) => (found[1] ?? found[2] ?? found[3]).split(/[\\/]/).includes(folder));

/**
 * The programs of `list` that the run started. `notes` is what started.cjs wrote, `folder` the name of the folder of the run.
 *
 * A number proves nothing without the time. A program has a number of ours only when it had it already when we wrote it down.
 * It is a child of ours only when it began while ours was running: the parent that Windows names can be gone, and its number may have
 * belonged to others too. What a browser starts does not count, unless it names our folder: Chrome also wakes the updater of the computer.
 */
export function ours(list, notes, folder) {
  const counts = (item, byBrowser) => !byBrowser || item.command.includes(folder);
  const noted = ({ pid, start }) => notes.some((note) => note.pid === pid && start <= note.seen + SLACK);
  const orphan = (item) => notes.some(({ pid, from, seen, end = seen, browser }) => pid === item.parent && item.start >= from - SLACK && item.start <= end + SLACK && counts(item, browser));
  const found = new Set(list.filter((item) => noted(item) || orphan(item) || isOurBrowser(item.command, folder)));
  for (const parent of found) for (const item of list) if (item.parent === parent.pid && item.start >= parent.start - SLACK && counts(item, parent.command.includes('--user-data-dir='))) found.add(item);     // a Set also visits what is added on the way
  return [...found];
}

/**
 * Stops programs of a list from programs(). Since that list was made, one can have ended, and its number can belong to a program of the
 * person now. So the start is compared once more. Windows gives a number to nobody else while `Handle` holds the program open.
 */
export function stop(list) {
  if (windows) powershell(`foreach ($one in ${list.map(({ pid, start }) => `'${pid} ${start}'`).join(',')}) { $id, $start = -split $one; $p = Get-Process -Id $id -ErrorAction SilentlyContinue; if ($p.Handle) { ${ms('$p.StartTime')}; if ($ms - $start -in -1..1) { Stop-Process -InputObject $p -Force } } }`);
  else {
    const now = programs() ?? [];
    for (const { pid, start } of list) if (now.some((item) => item.pid === pid && Math.abs(item.start - start) <= SLACK)) try { process.kill(pid, 'SIGKILL'); } catch { /* it ended by itself */ }
  }
}
