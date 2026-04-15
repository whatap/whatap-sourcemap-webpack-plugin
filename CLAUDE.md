# WhatAp Sourcemap Upload Webpack Plugin

## 목표
Webpack 빌드 완료 후 .map 파일을 WhatAp 서버에 자동 업로드하는 Webpack 플러그인 npm 패키지 개발.

## API
- `POST /open/api/pcode/{pcode}/sourcemap/data/upload`
- 파라미터: `pcode` (path), `version` (query), `host` (query), `sourcemap` (multipart file)
- 인증: `x-whatap-token` 헤더

## 요구사항
- npm 패키지: `@whatap/sourcemap-upload-webpack-plugin`
- Webpack 4/5 호환
- `afterEmit` 훅에서 output 디렉토리의 `.map` 파일 수집 후 업로드
- 옵션: apiUrl, pcode, apiToken, version, host, deleteAfterUpload, include/exclude 패턴
- deleteAfterUpload: true이면 빌드 output에서 .map 삭제 (프로덕션 소스 노출 방지)
- 업로드 실패 시 빌드를 실패시키지 않음 (warn만)
- TypeScript로 작성, d.ts 타입 제공
- 테스트: Jest + mock HTTP server로 업로드 검증
- README.md 작성 (설치, 설정, CI/CD 예시)

## 테스트 방법
- Jest + mock HTTP server 로 업로드 요청 경로·헤더·멀티파트 바디 검증
- 실 서버 검증은 개발자가 환경변수로 자체 WhaTap 엔드포인트를 주입해 수행

## 참고
- 기존 레포: https://github.com/whatap/whatap-sourcemap-uploader (참고용)
