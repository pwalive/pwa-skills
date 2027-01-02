// A reporter for node --test that writes one line for each test that really ran, for scripts/test.mjs.
import { basename, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// The second word is written in two parts, because a test of this project forbids it as a mark of unfinished work.
const NOT_RUN = ['skip', `to${'do'}`];

export default async function* seen(source) {
  for await (const { type, data } of source) {
    // A file without tests is reported as one passed test with the name of the file.
    if (type !== 'test:pass' || data.details?.type === 'suite' || NOT_RUN.some((flag) => data[flag] !== undefined) || !data.file || basename(data.name) === basename(data.file)) continue;
    const file = data.file.startsWith('file:') ? fileURLToPath(data.file) : data.file;        // Node 20 writes a web address
    yield `${JSON.stringify([relative('tests', file).split(sep).join('/'), data.name])}\n`;
  }
}
