// scripts/test.mjs copies this into the folder of a run, and every Node program of the run loads it. It writes down which numbers belong
// to programs of the run, and when: from the start until it was `seen`, and until its `end`, when somebody waited for it.
// Later nobody can tell: Windows does not name the parent of an orphan any more, and old numbers go to new programs.
const programs = require('node:child_process');
const { appendFileSync } = require('node:fs');
const { syncBuiltinESMExports } = require('node:module');
const { join } = require('node:path');

// On Windows another program can hold the file for a moment. A lost note would leave a program running, so we try for one second.
function note(what) {
  for (let i = 0; i < 50; i += 1) {
    try { appendFileSync(join(__dirname, 'started.txt'), `${JSON.stringify(what)}\n`); return; } catch (error) {
      if (error.code === 'ENOENT') return;                                                   // the run is over and its folder is gone
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
    }
  }
}
note({ pid: process.pid, from: Math.floor(performance.timeOrigin), seen: Date.now() });
const isBrowser = (args) => Array.isArray(args) && args.some((text) => /^--user-data-dir=/.test(text));
// When this program ends, Windows also ends what it started, and nobody is there to write that down.
const open = new Set();
process.on('exit', () => { for (const program of open) note({ ...program, end: Date.now() }); });
const { spawn } = programs.ChildProcess.prototype;
programs.ChildProcess.prototype.spawn = function spawnAndNote(options) {
  const from = Date.now();
  const result = spawn.call(this, options);
  const program = { pid: this.pid, from, seen: Date.now(), browser: isBrowser(options?.args) };
  if (program.pid) { note(program); open.add(program); this.once('exit', () => { open.delete(program); note({ ...program, end: Date.now() }); }); }
  return result;
};
// This one waits until the program has ended. Only what that program started can still be there.
const { spawnSync } = programs;
programs.spawnSync = function spawnSyncAndNote(...all) {
  const from = Date.now();
  const result = spawnSync.apply(this, all);
  if (result.pid) note({ pid: result.pid, from, seen: from, end: Date.now(), browser: isBrowser(all[1]) });
  return result;
};
syncBuiltinESMExports();                       // for "import { spawnSync }"
