import * as fs from 'fs';
import * as http from 'http';
import * as os from 'os';
import * as path from 'path';
import { AddressInfo } from 'net';
import { WhatapSourcemapUploadPlugin, uploadSourcemap } from '../src';

interface Captured {
  method: string;
  url: string;
  token?: string;
  contentType?: string;
  body: Buffer;
}

function startMockServer(): Promise<{
  server: http.Server;
  url: string;
  captured: Captured[];
}> {
  const captured: Captured[] = [];
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      captured.push({
        method: req.method || '',
        url: req.url || '',
        token: req.headers['x-whatap-token'] as string | undefined,
        contentType: req.headers['content-type'] as string | undefined,
        body: Buffer.concat(chunks),
      });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo;
      resolve({ server, url: `http://127.0.0.1:${addr.port}`, captured });
    });
  });
}

function mkTmpDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'whatap-plugin-'));
}

function makeCompilation(outputDir: string) {
  const warnings: Error[] = [];
  return { warnings, outputOptions: { path: outputDir } };
}

function makeCompiler(outputDir: string) {
  type Handler = (compilation: any) => Promise<void>;
  const handlers: Handler[] = [];
  return {
    compiler: {
      options: { output: { path: outputDir } },
      hooks: {
        afterEmit: {
          tapPromise: (_name: string, fn: Handler) => {
            handlers.push(fn);
          },
        },
      },
    },
    run: async (compilation: any) => {
      for (const h of handlers) await h(compilation);
    },
  };
}

describe('WhatapSourcemapUploadPlugin', () => {
  let server: http.Server;
  let url: string;
  let captured: Captured[];

  beforeEach(async () => {
    const s = await startMockServer();
    server = s.server;
    url = s.url;
    captured = s.captured;
  });

  afterEach((done) => {
    server.close(() => done());
  });

  test('validates required options', () => {
    expect(() => new (WhatapSourcemapUploadPlugin as any)()).toThrow();
    expect(
      () =>
        new WhatapSourcemapUploadPlugin({
          apiUrl: '',
          pcode: 1,
          apiToken: 't',
          version: '1',
          host: 'h',
        } as any)
    ).toThrow();
  });

  test('uploadSourcemap posts multipart with token and correct URL', async () => {
    const dir = mkTmpDir();
    const file = path.join(dir, 'a.js.map');
    fs.writeFileSync(file, '{"version":3,"sources":[],"mappings":""}');

    const res = await uploadSourcemap({
      apiUrl: url,
      pcode: 4,
      apiToken: 'test-token',
      version: '1.2.3',
      host: 'localhost:3030',
      filePath: file,
    });

    expect(res.statusCode).toBe(200);
    expect(captured).toHaveLength(1);
    const c = captured[0];
    expect(c.method).toBe('POST');
    expect(c.url).toBe(
      '/open/api/pcode/4/sourcemap/data/upload?version=1.2.3&host=localhost%3A3030'
    );
    expect(c.token).toBe('test-token');
    expect(c.contentType).toMatch(/multipart\/form-data/);
    expect(c.body.toString('utf8')).toContain('a.js.map');
    expect(c.body.toString('utf8')).toContain('"version":3');
  });

  test('plugin uploads .map files after emit', async () => {
    const dir = mkTmpDir();
    fs.writeFileSync(path.join(dir, 'main.js'), 'console.log(1)');
    fs.writeFileSync(path.join(dir, 'main.js.map'), '{"v":3}');
    fs.writeFileSync(path.join(dir, 'vendor.js.map'), '{"v":3}');

    const plugin = new WhatapSourcemapUploadPlugin({
      apiUrl: url,
      pcode: 4,
      apiToken: 'tok',
      version: 'v1',
      host: 'localhost:3030',
      silent: true,
    });

    const { compiler, run } = makeCompiler(dir);
    plugin.apply(compiler as any);
    const compilation = makeCompilation(dir);
    await run(compilation);

    expect(captured).toHaveLength(2);
    expect(compilation.warnings).toHaveLength(0);
    expect(fs.existsSync(path.join(dir, 'main.js.map'))).toBe(true);
  });

  test('deleteAfterUpload removes .map files', async () => {
    const dir = mkTmpDir();
    const f = path.join(dir, 'app.js.map');
    fs.writeFileSync(f, '{"v":3}');

    const plugin = new WhatapSourcemapUploadPlugin({
      apiUrl: url,
      pcode: 4,
      apiToken: 'tok',
      version: 'v1',
      host: 'h',
      deleteAfterUpload: true,
      silent: true,
    });

    const { compiler, run } = makeCompiler(dir);
    plugin.apply(compiler as any);
    await run(makeCompilation(dir));

    expect(captured).toHaveLength(1);
    expect(fs.existsSync(f)).toBe(false);
  });

  test('include/exclude filters apply', async () => {
    const dir = mkTmpDir();
    fs.writeFileSync(path.join(dir, 'keep.js.map'), '{}');
    fs.writeFileSync(path.join(dir, 'skip.js.map'), '{}');

    const plugin = new WhatapSourcemapUploadPlugin({
      apiUrl: url,
      pcode: 4,
      apiToken: 'tok',
      version: 'v1',
      host: 'h',
      exclude: /skip/,
      silent: true,
    });

    const { compiler, run } = makeCompiler(dir);
    plugin.apply(compiler as any);
    await run(makeCompilation(dir));

    expect(captured).toHaveLength(1);
    expect(captured[0].body.toString('utf8')).toContain('keep.js.map');
  });

  test('upload failure produces a warning, not a throw', async () => {
    const failServer = http.createServer((_req, res) => {
      res.writeHead(500);
      res.end('nope');
    });
    await new Promise<void>((r) => failServer.listen(0, '127.0.0.1', () => r()));
    const failUrl = `http://127.0.0.1:${(failServer.address() as AddressInfo).port}`;

    const dir = mkTmpDir();
    fs.writeFileSync(path.join(dir, 'a.js.map'), '{}');

    const plugin = new WhatapSourcemapUploadPlugin({
      apiUrl: failUrl,
      pcode: 4,
      apiToken: 'tok',
      version: 'v1',
      host: 'h',
      silent: true,
    });

    const { compiler, run } = makeCompiler(dir);
    plugin.apply(compiler as any);
    const compilation = makeCompilation(dir);
    await expect(run(compilation)).resolves.toBeUndefined();
    expect(compilation.warnings.length).toBeGreaterThan(0);

    await new Promise<void>((r) => failServer.close(() => r()));
  });
});
