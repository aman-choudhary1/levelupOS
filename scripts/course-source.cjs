/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS maintenance script */
// One-off refresh from a pinned MIT source. Read data only, never extract or execute archive paths.
const fs = require('node:fs'),
  zlib = require('node:zlib'),
  { Readable } = require('node:stream'),
  { pipeline } = require('node:stream/promises');
const commit = '97b75a53d682495a523a3512871be0c4fb8b2c4b';
const root = 'https://github.com/rohitg00/ai-engineering-from-scratch';
const phases = require('../data/ai-from-scratch.json').phases;
const expected = new Set(phases.flatMap((p) => p.lessons.map((l) => p.slug + '/' + l.slug)));
async function main() {
  const response = await fetch('https://codeload.github.com/rohitg00/ai-engineering-from-scratch/tar.gz/' + commit);
  if (!response.ok) throw Error(String(response.status));
  const extract = require('tar-stream').extract();
  const docs = {},
    unmatched = [];
  let license = '';
  extract.on('entry', (header, stream, next) => {
    const name = header.name.split('/').slice(1).join('/');
    const match = name.match(/^phases\/(\d+)-([^/]+)\/\d+-([^/]+)\/(docs\/en\.md|quiz\.json)$/);
    stream.on('end', next);
    if ((!match && name !== 'LICENSE') || header.type !== 'file' || header.size > 1200000) return stream.resume();
    let data = '';
    stream.setEncoding('utf8');
    stream.on('data', (s) => (data += s));
    stream.prependListener('end', () => {
      if (!match) {
        license = data;
        return;
      }
      const key = phases[Number(match[1])]?.slug + '/' + match[3];
      if (!expected.has(key)) {
        if (match[4] !== 'quiz.json') unmatched.push(name);
        return;
      }
      const doc = (docs[key] ??= { folder: name.replace(/(docs\/en\.md|quiz\.json)$/, '') });
      if (match[4] === 'quiz.json') doc.quiz = JSON.parse(data);
      else doc.body = data;
    });
  });
  await pipeline(Readable.fromWeb(response.body), zlib.createGunzip(), extract);
  if (!license.includes('MIT License') || !license.includes('Rohit Ghumare')) throw Error('Check license');
  const missing = [...expected].filter((k) => !docs[k]?.body);
  console.log({
    lessons: expected.size - missing.length,
    quizzes: Object.values(docs).filter((x) => x.quiz).length,
    missing: missing.slice(0, 10),
    unmatched: unmatched.slice(0, 8),
  });
  if (missing.length) throw Error('Incomplete update');
  fs.writeFileSync('data/ai-reader.json', JSON.stringify({ commit, root, license, docs }, null, 1) + '\n');
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
