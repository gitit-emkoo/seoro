# SEORO 자료 제출 · 확보 구조

## 절대 원칙 — 문서 검증 2단 구조

코드를 짤 때 항상 이 분리에 맞춘다. **잊지 말 것.**

| 단계 | 역할 | 방식 |
|------|------|------|
| **1차 업로드 게이트** | 이 양식으로 올릴 수 있나? | 카테고리별 **허용 양식 고정 세팅**. 그 밖은 전부 거절. **매 업로드 AI 호출 금지.** |
| **2차 내용 추출** | 통과한 문서에서 무엇을 읽을까? | **통과분만** AI가 읽고 규칙에 맞게 필드 추출 (`resultPayload` 등). |

- 거절은 “재직증명서라서 / 급여명세서라서”가 아니라 **기준 양식 불일치**다.
- 예: 소득/직장 → 원천징수영수증 · 소득금액증명만 통과. 그 외 양식은 전부 거절.
- `docs/samples/reject/` 는 틀린 종류 라벨 학습용이 아니라, **허용 양식 밖 입력 → 1차 거절** 검증용이다.

Cursor 규칙: `.cursor/rules/document-review-gate.mdc`

## 목적

직접 업로드(`MANUAL_UPLOAD`)로 운영하면서, 항목별로 향후 `API_IMPORT`(기관 API 불러오기)로 **전환만** 하면 되도록 제출 구조를 분리했다.

검증·보고서·상호 공개 동의 파이프라인은 기존 그대로 재사용한다.

## 현재 사용자 흐름 (전 항목 공통 UX)

1. 제출 목록 → 항목 선택  
2. 항목 안내 + **공식 발급 경로로 이동** (기관 URL)  
3. 발급 자료를 기기에 저장 (사용자)  
4. **발급한 자료 가져오기** (파일 선택)  
5. **자료 확인하기** → 업로드 → 확보/제출 완료  

항목마다 바뀌는 것: 제목, 안내 문구, 발급기관, URL, 문서명.

## 항목별 공식 경로 (시드)

| 상품 | 항목 | 발급기관 | 현재 방식 | 향후 |
|------|------|----------|-----------|------|
| 기본형 | 혼인 이력 | 전자가족관계등록시스템 | MANUAL_UPLOAD | MANUAL 유지 가능 |
| 기본형 | 자산 · 예금 | 어카운트인포 | MANUAL_UPLOAD | API_IMPORT 후보 |
| 기본형 | 자산 · 부채 | Credit4U | MANUAL_UPLOAD | API_IMPORT 후보 |
| 기본형 | 소득 / 직장 | 국세청 홈택스 | MANUAL_UPLOAD | **API_IMPORT 우선 후보** |
| 기본형 | 학력 | 정부24·대학 | MANUAL_UPLOAD | MANUAL 유지 가능 |
| 확장형 | 건강정보 | 건강보험공단 | MANUAL_UPLOAD | 추후 검토 |
| 확장형 | 범죄 이력 | 경찰청 | MANUAL_UPLOAD | 법적 검토 전 비활성 가능 |

## 아키텍처

```
VerificationItem (항목 config)
  issuerName, officialIssueUrl, documentLabel,
  submissionGuide, acquisitionMethod, futureAcquisitionMethod
        │
        ▼
AcquisitionAdapter
  · ManualUploadAdapter  ← 현재 전체 활성
  · ApiImportAdapter     ← 스텁 (가짜 성공 금지)
        │
        ▼
AcquisitionService (공통 자료 처리)
  · 사용자·항목 연결
  · 파일/자료 저장
  · acquisitionMethod / acquisitionStatus / acquiredAt 기록
  · Submission.status = SUBMITTED|RESUBMITTED
  · VerificationRecord upsert (검토 대기)
        │
        ▼
기존 검증 · 보고서 · 공개 동의
```

### 상태 분리

| 층 | 필드 | 의미 |
|----|------|------|
| 자료 확보 | `Submission.acquisitionStatus` | NOT_STARTED → IN_PROGRESS → SUBMITTED / FAILED |
| 문서 검증 | `VerificationRecord.documentReviewStatus` | PENDING → DOCUMENT_TYPE_PASSED → AI_REVIEW_PASSED / NEEDS_REVIEW / REJECTED |
| 제출 파이프 | `Submission.status` | 여정·레거시 상태 |

**SUBMITTED(확보) ≠ 검증 통과.** 보고서 표시는 `documentReviewStatus` 기준.

### 업로드 게이트 (1차 = 양식 세팅, 2차 = AI 추출)

1. 파일 선택 → **임시 저장** (`temp/…`)
2. **1차** — 허용 양식 세팅 매칭 (`allowedDocuments` + 샘플 양식 규칙). AI 미호출. 불일치 → REJECTED
3. **REJECTED** → 정식 미등록, 임시 삭제, 오류 반환
4. **1차 통과 후 2차** — 통과분만 AI가 필드 추출. 실패/불확실 → NEEDS_REVIEW 가능
5. **NEEDS_REVIEW** → 접수(확보 SUBMITTED 가능) + 임시/검토 보관, 보고서는 「추가 확인 필요」
6. **AI_REVIEW_PASSED** → 정식 승격, 검증 통과 표시

1차 양식 규칙 (`form-rules.ts` + `form-ocr.ts`) + 2차 추출 (`field-extract.ts`, 버전 `v4.0-field-extract`):  
- **1차:** 혼인상세 · 어카운트 · Credit4U · 소득금액 · 원천징수(3쪽·1쪽 OCR)  
- **2차(통과분만):** 성명↔가입자 이름 대조 후 칸 값 추출 → `resultPayload` / `AI_REVIEW_PASSED`  
  - 혼인: `기록할 사항이 없습니다` → 초혼 / 아니면 재혼  
  - 예금: 합계(여러 장 합산)  
  - Credit4U: 대출+채무보증(천원→원)  
  - 원천: 근무처 그대로(마스킹 허용) · ⑯+⑳  
  - 소득금액: 사업 수입·소득만 → `소득금액(수입금액)`, 직장=개인사업자  
  - 학력: 학교명·성명 (1차 스킵)  
성명 불일치 → REJECTED. 값 미판독 → NEEDS_REVIEW.

**학력 예외:** 학교별 양식 상이 → **1차 양식 거부 없음**. 2차에서 학교명·성명.

항목별 허용 문서: `VerificationItem.allowedDocuments`  
- `INCOME_JOB`: 원천징수영수증 + 소득금액증명 (소득금액 ≠ 매출)
- `ASSETS_DEPOSIT`: 어카운트인포 계좌통합조회 (다중 첨부)
- `ASSETS_DEBT`: Credit4U 일반신용정보조회서
- `MARRIAGE_HISTORY`: 혼인관계증명서(**상세**)

## API

- `GET /api/submissions/me` — 목록 (항목 config·검증 상태 포함)  
- `GET /api/submissions/me/item/:verificationItemId` — 항목 상세  
- `POST /api/submissions/upload` — 임시 저장 + 문서 게이트 경유  

## 프론트

- `/submissions` — 목록 (발급하기 / 제출 완료 / 추가 확인 필요 칩)  
- `/submissions/[itemId]` — 지정 문서 안내 + 업로드 / 완료·추가확인 상태 화면

## 보고서 (요약 프로필)

원본 파일은 상호 공개에 포함하지 않는다. `/reports` 는 **SEORO · VERIFIED PROFILE** 요약만 보여 준다.

| 영역 | 내용 |
|------|------|
| 헤더 | `SEORO · VERIFIED PROFILE`, 제목, 배지(확인 완료/추가 확인/검토 중), 자료 기준일 |
| 본문 | 항목별 `primaryValue` + 근거 한 줄(`evidenceNote`) — 검증 상태 반영 |
| 푸터 | 요약본이며 원본 증빙은 공개되지 않음 |

데이터:

- `documentReviewStatus` — 보고서 표현의 기준
- `resultSummary` / `resultPayload` — 통과 후 구조화 팩트
- 표현: `AI 검사 기준 통과` / `추가 확인 필요` / `확인 불가` (공식 진본 표현 금지)

## 향후 API 연동 시 변경 범위 (재개발 금지)

1. 해당 `VerificationItem.acquisitionMethod` 만 `API_IMPORT` 로 변경  
2. `ApiImportAdapter.acquire` 에 기관 인증·수신 구현  
3. UI에서 `acquisitionMethod === 'API_IMPORT'` 일 때 “불러오기” 버튼 노출  
4. 공통 계층·Submission·검증·보고서·공개는 **그대로**

예: 국세청 연동 시 **소득/직장만** API로 전환하고, 혼인·학력 등은 직접 업로드 유지.

## 지키지 않은 것 / 의도적 미구현

- API_IMPORT 실제 기관 호출 (스텁만)  
- AI 분석 파이프라인 (확보와 결합하지 않음)
