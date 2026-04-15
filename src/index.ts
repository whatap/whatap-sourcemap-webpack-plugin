import * as fs from 'fs';
import * as path from 'path';
import { uploadSourcemap } from './uploader';

export interface WhatapSourcemapUploadPluginOptions {
  apiUrl: string;
  pcode: string | number;
  apiToken: string;
  version: string;
  host: string;
  deleteAfterUpload?: boolean;
  include?: RegExp | RegExp[];
  exclude?: RegExp | RegExp[];
  silent?: boolean;
}

interface WebpackCompilerLike {
  options?: { output?: { path?: string } };
  hooks?: {
    afterEmit?: {
      tapPromise?: (name: string, fn: (compilation: any) => Promise<void>) => void;
      tap?: (name: string, fn: (compilation: any) => void) => void;
    };
  };
  plugin?: (name: string, fn: (compilation: any, cb: () => void) => void) => void;
}

const PLUGIN_NAME = 'WhatapSourcemapUploadPlugin';

function toArray<T>(v: T | T[] | undefined): T[] {
  if (!v) return [];
  return Array.isArray(v) ? v : [v];
}

function matches(file: string, patterns: RegExp[]): boolean {
  return patterns.some((p) => p.test(file));
}

export class WhatapSourcemapUploadPlugin {
  private options: WhatapSourcemapUploadPluginOptions;

  constructor(options: WhatapSourcemapUploadPluginOptions) {
    if (!options) throw new Error(`${PLUGIN_NAME}: options are required`);
    const required: (keyof WhatapSourcemapUploadPluginOptions)[] = [
      'apiUrl',
      'pcode',
      'apiToken',
      'version',
      'host',
    ];
    for (const k of required) {
      if (options[k] === undefined || options[k] === null || options[k] === '') {
        throw new Error(`${PLUGIN_NAME}: option "${k}" is required`);
      }
    }
    this.options = options;
  }

  apply(compiler: WebpackCompilerLike): void {
    const run = async (compilation: any): Promise<void> => {
      try {
        await this.run(compiler, compilation);
      } catch (e: any) {
        this.warn(compilation, `Unexpected error: ${e && e.message ? e.message : e}`);
      }
    };

    if (compiler.hooks && compiler.hooks.afterEmit && compiler.hooks.afterEmit.tapPromise) {
      compiler.hooks.afterEmit.tapPromise(PLUGIN_NAME, run);
    } else if (compiler.plugin) {
      compiler.plugin('after-emit', (compilation: any, cb: () => void) => {
        run(compilation).then(() => cb(), () => cb());
      });
    }
  }

  private async run(compiler: WebpackCompilerLike, compilation: any): Promise<void> {
    const outputDir =
      (compiler.options && compiler.options.output && compiler.options.output.path) ||
      (compilation.outputOptions && compilation.outputOptions.path);
    if (!outputDir) {
      this.warn(compilation, 'Could not resolve output directory');
      return;
    }

    const includes = toArray(this.options.include);
    const excludes = toArray(this.options.exclude);

    const mapFiles = this.collectMapFiles(outputDir);
    const filtered = mapFiles.filter((abs) => {
      const rel = path.relative(outputDir, abs).split(path.sep).join('/');
      if (includes.length && !matches(rel, includes)) return false;
      if (excludes.length && matches(rel, excludes)) return false;
      return true;
    });

    if (!filtered.length) {
      this.log(`No .map files found in ${outputDir}`);
      return;
    }

    for (const filePath of filtered) {
      const rel = path.relative(outputDir, filePath).split(path.sep).join('/');
      try {
        const res = await uploadSourcemap({
          apiUrl: this.options.apiUrl,
          pcode: this.options.pcode,
          apiToken: this.options.apiToken,
          version: this.options.version,
          host: this.options.host,
          filePath,
          fileName: rel,
        });
        this.log(`Uploaded ${rel} (HTTP ${res.statusCode})`);

        if (this.options.deleteAfterUpload) {
          try {
            fs.unlinkSync(filePath);
            this.log(`Deleted ${rel}`);
          } catch (e: any) {
            this.warn(compilation, `Failed to delete ${rel}: ${e.message}`);
          }
        }
      } catch (e: any) {
        this.warn(compilation, `Failed to upload ${rel}: ${e.message}`);
      }
    }
  }

  private collectMapFiles(dir: string): string[] {
    const out: string[] = [];
    const walk = (d: string) => {
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(d, { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of entries) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) walk(p);
        else if (e.isFile() && e.name.endsWith('.map')) out.push(p);
      }
    };
    walk(dir);
    return out;
  }

  private log(msg: string): void {
    if (this.options.silent) return;
    // eslint-disable-next-line no-console
    console.log(`[${PLUGIN_NAME}] ${msg}`);
  }

  private warn(compilation: any, msg: string): void {
    const full = `[${PLUGIN_NAME}] ${msg}`;
    if (compilation && Array.isArray(compilation.warnings)) {
      compilation.warnings.push(new Error(full));
    }
    if (!this.options.silent) {
      // eslint-disable-next-line no-console
      console.warn(full);
    }
  }
}

export default WhatapSourcemapUploadPlugin;
export { uploadSourcemap };
