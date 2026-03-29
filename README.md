# 내 옷장 관리 PWA (React + Firebase)

iPhone에서 촬영한 옷 사진을 업로드하고 내 옷장을 관리하는 PWA MVP입니다.

## 기술 스택

- React + Vite + TypeScript
- Firebase Auth (익명 + Google 로그인), Firestore, Storage, Hosting
- vite-plugin-pwa

## 로컬 실행

1. 의존성 설치

```bash
npm install
```

2. `.env.local` 파일 생성 후 Firebase 값 입력

```bash
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=...
VITE_FIREBASE_PROJECT_ID=...
VITE_FIREBASE_STORAGE_BUCKET=...
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...
```

3. 개발 서버 실행

```bash
npm run dev
```

## Firebase 설정 체크리스트

- Authentication: `Anonymous` 로그인 활성화
- Authentication: `Google` 로그인 제공업체 활성화
- Firestore Database 생성
- Storage 생성
- 프로젝트 설정에서 Web App 등록 후 `.env.local` 값 채우기

## 보안 규칙 배포

프로젝트에 포함된 규칙 파일:

- `firestore.rules`
- `storage.rules`

Firebase CLI를 사용해 배포합니다.

```bash
firebase deploy --only firestore:rules,storage
```

## 앱 배포 (Firebase Hosting)

```bash
npm run build
firebase deploy --only hosting
```

## 구현된 주요 기능

- 익명 로그인으로 즉시 사용 시작
- 익명 계정을 Google 계정으로 연결(데이터 유지)
- 사진 업로드 + Firestore 메타데이터 저장
- 목록 카테고리 필터 + 검색
- 색상/브랜드 자동완성
- 카드 단위 수정/삭제
