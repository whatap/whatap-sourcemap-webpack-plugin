# @whatap/sourcemap-upload-webpack-plugin

Webpack 빌드 완료 후 `.map` (소스맵) 파일을 WhaTap 서버에 자동 업로드하는 Webpack 플러그인입니다.

---

## 1. 개요

브라우저에서 실행되는 번들된 JS는 변수·함수명이 난독화되어 있어, WhaTap Browser Agent가 수집한 에러 스택트레이스만으로는 원본 소스 위치를 알기 어렵습니다. 이 플러그인은 Webpack 빌드 직후 생성된 `.map` 파일을 WhaTap 서버로 자동 업로드하여, WhaTap 대시보드에서 **스택트레이스를 원본 소스 라인으로 역매핑**할 수 있게 합니다.

주요 특징:

- Webpack 4 / 5 호환
- `afterEmit` 훅에서 output 디렉토리를 스캔하여 `.map` 파일 자동 업로드
- 업로드 후 `.map` 삭제 옵션 (프로덕션 번들에 소스맵이 배포되는 것을 방지)
- `include` / `exclude` 패턴 지원
- 업로드 실패 시 **빌드를 실패시키지 않음** (Webpack compilation warning 으로만 보고)
- TypeScript 로 작성, `.d.ts` 타입 정의 포함

---

## 2. 설치

```bash
npm install --save-dev @whatap/sourcemap-upload-webpack-plugin
# 또는
yarn add -D @whatap/sourcemap-upload-webpack-plugin
```

> Webpack 은 `peerDependency` 입니다. 프로젝트에 설치된 `webpack` 을 그대로 사용합니다.

---

## 3. 설정 옵션

| 옵션                  | 타입                  | 필수 | 기본값 | 설명                                                                      |
| --------------------- | --------------------- | :--: | :----: | ------------------------------------------------------------------------- |
| `apiUrl`              | `string`              |  ✓   |   —    | WhaTap API base URL (예: `https://service.whatap.io`)                     |
| `pcode`               | `string \| number`    |  ✓   |   —    | WhaTap 프로젝트 코드                                                      |
| `apiToken`            | `string`              |  ✓   |   —    | `x-whatap-token` 헤더에 실어 보낼 API 토큰                                |
| `version`             | `string`              |  ✓   |   —    | 빌드 버전. 런타임 소스맵 매칭 키로 쓰이므로 **빌드마다 고유**해야 합니다. |
| `host`                | `string`              |  ✓   |   —    | 번들이 서빙되는 호스트 (예: `app.example.com`)                            |
| `deleteAfterUpload`   | `boolean`             |      | `false`| 업로드 성공 후 output 디렉토리에서 `.map` 파일 삭제                       |
| `include`             | `RegExp \| RegExp[]`  |      |   —    | 매칭되는 파일만 업로드                                                    |
| `exclude`             | `RegExp \| RegExp[]`  |      |   —    | 매칭되는 파일은 업로드 제외                                               |
| `silent`              | `boolean`             |      | `false`| 콘솔 로그 억제                                                            |

필수 옵션이 비어있으면 플러그인 생성자에서 `Error` 를 던집니다.

---

## 4. 사용 예시

### 4.1 기본 설정

```js
// webpack.config.js
const { WhatapSourcemapUploadPlugin } = require('@whatap/sourcemap-upload-webpack-plugin');

module.exports = {
  mode: 'production',
  devtool: 'source-map',
  plugins: [
    new WhatapSourcemapUploadPlugin({
      apiUrl: 'https://service.whatap.io',
      pcode: 12345,
      apiToken: 'YOUR_WHATAP_TOKEN',
      version: '1.0.0',
      host: 'app.example.com',
    }),
  ],
};
```

### 4.2 CI/CD 환경변수 활용 (권장)

토큰을 코드에 하드코딩하지 말고 CI 시크릿으로 주입하세요.

```js
new WhatapSourcemapUploadPlugin({
  apiUrl: process.env.WHATAP_API_URL,
  pcode: process.env.WHATAP_PCODE,
  apiToken: process.env.WHATAP_TOKEN,
  version: process.env.BUILD_VERSION || process.env.GITHUB_SHA || 'dev',
  host: process.env.APP_HOST,
  deleteAfterUpload: true,
  silent: false,
}),
```

**GitHub Actions 예시:**

```yaml
- name: Build & upload sourcemaps
  run: npm ci && npm run build
  env:
    WHATAP_API_URL: https://service.whatap.io
    WHATAP_PCODE: ${{ secrets.WHATAP_PCODE }}
    WHATAP_TOKEN: ${{ secrets.WHATAP_TOKEN }}
    BUILD_VERSION: ${{ github.sha }}
    APP_HOST: app.example.com
```

### 4.3 업로드 후 `.map` 파일 삭제

프로덕션 번들에 `.map` 이 포함되면 난독화된 코드가 실질적으로 원본 노출됩니다. `deleteAfterUpload: true` 로 설정하면 업로드 성공 후 output 에서 제거됩니다.

```js
new WhatapSourcemapUploadPlugin({
  /* ... */
  deleteAfterUpload: true,
}),
```

### 4.4 include / exclude 필터

vendor 청크는 업로드에서 제외하고 싶을 때:

```js
new WhatapSourcemapUploadPlugin({
  /* ... */
  exclude: [/vendors?\./, /runtime/],
}),
```

특정 패턴만 업로드:

```js
new WhatapSourcemapUploadPlugin({
  /* ... */
  include: /^static\/js\/.+\.map$/,
}),
```

---

## 5. API 토큰 발급 방법

1. [WhaTap 대시보드](https://service.whatap.io) 에 로그인
2. 대상 **프로젝트 선택**
3. 좌측 메뉴 **관리 → 프로젝트 관리 → API 토큰 발급** 이동
4. **토큰 발급** 클릭 후 권한 범위에 `sourcemap upload` 포함
5. 발급된 토큰 문자열을 복사하여 `apiToken` 옵션 또는 CI 시크릿(`WHATAP_TOKEN`) 에 등록

> 토큰은 한 번만 표시되므로 즉시 안전한 곳(Secret Manager, CI Secret 등)에 저장하세요. 저장소(VCS)에 커밋하지 마세요.

프로젝트 코드(`pcode`) 는 같은 페이지 또는 대시보드 URL(`.../project/{pcode}/...`) 에서 확인할 수 있습니다.

---

## 6. 동작 원리

1. **훅 등록**: 플러그인은 `compiler.hooks.afterEmit.tapPromise` 로 등록됩니다. Webpack 이 모든 에셋을 output 디렉토리에 기록한 직후 호출되는 시점입니다.
2. **파일 수집**: `compiler.options.output.path` 아래를 재귀 스캔하여 확장자가 `.map` 인 파일을 수집합니다.
3. **필터링**: `include` / `exclude` 정규식을 output 기준 상대경로(POSIX 구분자)에 적용합니다.
4. **업로드**: 각 파일에 대해 다음 요청을 보냅니다.

   ```
   POST {apiUrl}/open/api/pcode/{pcode}/sourcemap/data/upload
        ?version={version}&host={host}
   Header: x-whatap-token: {apiToken}
   Body  : multipart/form-data, field="sourcemap", filename=<상대경로>
   ```

5. **사후 처리**: HTTP 2xx 응답이면 성공 로그를 남기고, `deleteAfterUpload: true` 인 경우 원본 `.map` 파일을 삭제합니다.
6. **실패 처리**: 네트워크 에러 또는 비 2xx 응답은 파일 단위로 `compilation.warnings` 에 푸시되며 **빌드를 중단시키지 않습니다**. 다음 파일 업로드는 계속 진행됩니다.

서버는 업로드된 소스맵을 `{pcode}/{host}/{version}/{fileName}` 키로 저장하므로, **런타임에 Browser Agent 가 보고하는 host/version 이 빌드 시점에 넘긴 값과 일치해야** 스택트레이스 역매핑이 성립합니다.

---

## 7. 트러블슈팅

### 7.1 HTTP 401 Unauthorized

```
Failed to upload main.js.map: Upload failed: HTTP 401 - Unauthorized
```

- **원인**: `apiToken` 이 없거나, 만료되었거나, 해당 `pcode` 프로젝트에 대한 권한이 없습니다.
- **조치**: WhaTap 대시보드에서 토큰을 재발급하고 `pcode` 가 토큰이 속한 프로젝트와 일치하는지 확인하세요. (→ [§5 API 토큰 발급](#5-api-토큰-발급-방법))

### 7.2 HTTP 404 Not Found

- **원인**: `apiUrl` 경로가 잘못되었거나, 존재하지 않는 `pcode` 를 사용했습니다.
- **조치**:
  - `apiUrl` 은 스킴 포함 base URL 만 넣어야 합니다. 예: `https://service.whatap.io` (경로 포함 X)
  - `pcode` 를 대시보드 URL 에서 재확인
  - 온프레미스 환경이라면 회사 내부 WhaTap 엔드포인트 확인

### 7.3 네트워크 에러 (ECONNREFUSED / ETIMEDOUT / ENOTFOUND)

- **원인**: DNS 실패, 방화벽, 프록시, 서버 다운.
- **조치**:
  - 빌드 머신에서 `curl -v {apiUrl}` 로 연결 확인
  - 사내망이면 아웃바운드 방화벽 화이트리스트 등록
  - HTTP(S) 프록시 환경이라면 현재 플러그인은 시스템 프록시를 자동 사용하지 않습니다. 필요 시 빌드 머신의 네트워크 라우팅으로 해결하세요.

### 7.4 업로드가 아예 실행되지 않는다

- `devtool` 이 `source-map` 등 `.map` 을 생성하는 값인지 확인 (`false`, `eval`, `inline-source-map` 은 별도 파일을 만들지 않습니다).
- `output.path` 아래에 실제 `.map` 파일이 생성됐는지 확인.
- `include` / `exclude` 가 모든 파일을 걸러내고 있지 않은지 확인. `silent: false` 상태에서 다음 로그가 보이면 필터 문제입니다:
  ```
  [WhatapSourcemapUploadPlugin] No .map files found in /path/to/dist
  ```

### 7.5 스택트레이스가 원본 소스로 매핑되지 않는다

- 업로드 시 넘긴 `host` / `version` 이 **런타임 Browser Agent 설정값과 정확히 일치**해야 합니다 (대소문자, 포트 포함 여부까지).
- 같은 `version` 으로 재빌드하여 덮어쓸 때는 서버 측 캐시 반영에 시간이 걸릴 수 있습니다. 가능하면 빌드마다 고유 버전(커밋 SHA 등)을 사용하세요.

### 7.6 빌드는 성공했는데 업로드가 실패한다

설계상 업로드 실패는 warning 으로만 기록됩니다. CI 에서 엄격히 실패 처리하려면 Webpack 의 `stats.warnings` 를 검사하거나 별도 후처리 스크립트로 warnings 를 확인하세요.

---

## 8. 라이센스

MIT © WhaTap
