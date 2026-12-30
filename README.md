# 매일 체크 달력 (Calendar App)

아이 이름과 할 일, 요일별 일정을 입력하면 A4 가로 인쇄용(300 DPI) 체크 달력을 실시간으로 만들어 주는 웹 앱입니다.

👉 **바로 사용하기:** https://kreme201.github.io/calendar-app/

![매일 체크 달력 데모](docs/demo.gif)

---

## 주요 기능

- **다중 탭 관리**
  - 상단 탭 바에서 아이별·용도별(예: 학기중/방학) 달력을 최대 12개까지 독립적으로 관리할 수 있습니다.
  - 탭 이름 더블클릭(또는 연필 버튼)으로 커스텀 이름을 지정할 수 있으며, 미지정 시 아이 이름이 자동으로 표시됩니다.
- **달력 색상 커스터마이징**
  - 추천 색상 팔레트(8종), 시스템 컬러 피커, `#컬러코드`(HEX) 직접 입력을 지원합니다.
  - 선택한 색상에 맞춰 달력 제목·요일 헤더·요약 영역 배경이 조화롭게 변경되며, 밝은 색상을 고르면 요일 글자색이 자동으로 어둡게 조정됩니다.
- **월요일 시작 & 대한민국 공휴일 자동 표시**
  - 달력과 요일 선택 버튼 모두 **월·화·수·목·금·토·일** 순서로 구성되어 있습니다.
  - [holidays-kr](https://github.com/hyunbinseo/holidays-kr) 정적 JSON 데이터를 연도별로 최초 1회만 조회해 로컬에 캐싱하며, 법정 공휴일과 대체공휴일이 일요일과 같은 빨간색으로 표시됩니다.
- **A4 가로 고해상도 출력 (300 DPI)**
  - `3508 × 2480` 해상도의 캔버스로 렌더링되어 **인쇄하기**, **PDF 저장**, **사진(PNG) 저장** 시 선명하게 출력됩니다.
  - 좌측 패널 접기/열기 및 **크게 보기**(화면 맞춤 ~ 250% 확대, 드래그 이동) 미리보기를 지원합니다.
- **데이터 저장 및 JSON 내보내기 / 가져오기**
  - **저장** 버튼(`Ctrl/Cmd + S`)으로 전체 탭 데이터를 저장합니다.
    - GitHub Pages(정적 호스팅): 브라우저 `localStorage`에 JSON 형태로 저장
    - 로컬 실행(`npm run dev` / `npm run preview`): 프로젝트 내 `data/calendar-data.json` 파일에 영구 저장
  - **JSON 내보내기 / 가져오기**로 다른 기기나 브라우저로 탭 데이터를 손쉽게 백업·복원할 수 있습니다.

---

## 기술 스택

- **Frontend:** Svelte 5 (Runes), Vite 6
- **Rendering & Export:** HTML5 Canvas (3508×2480, 300 DPI), 순수 JS PDF 생성기 (`src/lib/pdfExport.js`)
- **Holiday Data:** [hyunbinseo/holidays-kr](https://github.com/hyunbinseo/holidays-kr) (연도별 로컬 캐싱)
- **Deploy:** GitHub Actions → GitHub Pages

---

## 로컬 실행 방법

```bash
npm install
npm run dev
```

개발 서버가 `http://127.0.0.1:5173`에서 실행되며, 로컬 실행 시 데이터는 `data/calendar-data.json`에, 공휴일 캐시는 `data/holidays/{연도}.json`에 저장됩니다.

### 프로덕션 빌드

```bash
npm run build
npm run preview
```

---

## 프로젝트 구조

```text
.
├── .github/workflows/deploy.yml   # GitHub Pages 자동 배포 워크플로우
├── docs/demo.gif                  # README 데모 GIF
├── src/
│   ├── App.svelte                 # 메인 레이아웃, 탭/저장/확대 UI
│   ├── app.css                    # 전역 테마 변수 및 인쇄(@media print) 스타일
│   ├── components/
│   │   └── TodoItemCard.svelte    # 할 일 입력 및 요일/프리셋 선택 카드
│   └── lib/
│       ├── calendarCanvas.js      # A4 가로 300 DPI 달력 캔버스 렌더러
│       ├── koreanHolidays.js      # 연도별 공휴일 조회 및 로컬 캐싱
│       ├── pdfExport.js           # 캔버스 → A4 가로 PDF 변환
│       └── storage.js             # 다중 탭 JSON 직렬화 및 저장소 유틸
└── vite.config.js                 # Vite 설정 및 로컬 JSON 저장 미들웨어
```
