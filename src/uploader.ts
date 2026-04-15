import * as fs from 'fs';
import * as http from 'http';
import * as https from 'https';
import { URL } from 'url';
import FormData from 'form-data';

export interface UploadParams {
  apiUrl: string;
  pcode: string | number;
  apiToken: string;
  version: string;
  host: string;
  filePath: string;
  fileName?: string;
}

export interface UploadResult {
  statusCode: number;
  body: string;
}

export function uploadSourcemap(params: UploadParams): Promise<UploadResult> {
  return new Promise((resolve, reject) => {
    const { apiUrl, pcode, apiToken, version, host, filePath, fileName } = params;

    const base = apiUrl.replace(/\/+$/, '');
    const urlStr =
      `${base}/open/api/pcode/${encodeURIComponent(String(pcode))}/sourcemap/data/upload` +
      `?version=${encodeURIComponent(version)}&host=${encodeURIComponent(host)}`;
    const url = new URL(urlStr);

    const form = new FormData();
    form.append('sourcemap', fs.createReadStream(filePath), {
      filename: fileName || filePath.split(/[\\/]/).pop() || 'sourcemap.map',
      contentType: 'application/octet-stream',
    });

    const transport = url.protocol === 'https:' ? https : http;
    const req = transport.request(
      {
        method: 'POST',
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port || (url.protocol === 'https:' ? 443 : 80),
        path: url.pathname + url.search,
        headers: {
          ...form.getHeaders(),
          'x-whatap-token': apiToken,
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const body = Buffer.concat(chunks).toString('utf8');
          const statusCode = res.statusCode || 0;
          if (statusCode >= 200 && statusCode < 300) {
            resolve({ statusCode, body });
          } else {
            reject(new Error(`Upload failed: HTTP ${statusCode} - ${body}`));
          }
        });
      }
    );

    req.on('error', reject);
    form.pipe(req);
  });
}
