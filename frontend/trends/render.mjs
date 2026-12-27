import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export function render(snapshot, dir = new URL('./', import.meta.url)) {
  const { data, matched, last, unmapped } = snapshot;
  if (
    !data.Singapore ||
    !Number.isInteger(last) ||
    last < 8 ||
    last % 4 !== 0 ||
    !Number.isInteger(unmapped) ||
    Object.keys(data).some((a) => /[<>&]/.test(a))
  )
    throw new Error('Invalid Trends export');
  const json = (v) => JSON.stringify(v).replaceAll('<', '\\u003c');
  const year = 2021 + last / 4;
  const tags = {
    data: json(data),
    matched: json(matched),
    last,
    unmapped,
    end: `${year} Q3`,
    prior: `${year - 1} Q3`,
    start: `${year - 1} Q4`,
    priorStart: `${year - 2} Q4`,
  };
  const template = readFileSync(
    dir instanceof URL ? new URL('./index.html', dir) : resolve(dir, 'index.html'),
    'utf8',
  );
  return template.replace(/@@(\w+)@@/g, (_, key) => {
    if (!Object.hasOwn(tags, key)) throw new Error(`Unknown trends tag ${key}`);
    return tags[key];
  });
}

// Keep the snapshot out of the map bundle; serve the same document in dev and production.
export function trends() {
  let dir;
  function html() {
    return render(JSON.parse(readFileSync(resolve(dir, 'snapshot.json'), 'utf8')), dir);
  }
  function serve(server) {
    server.middlewares.use((req, res, next) => {
      if (!/^\/trends\/?(?:\?|$)/.test(req.url)) return next();
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.end(html());
    });
  }
  return {
    name: 'purepsf-trends',
    configResolved(config) {
      dir = resolve(config.root, 'trends');
    },
    configureServer: serve,
    configurePreviewServer: serve,
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'trends.html', source: html() });
    },
  };
}
