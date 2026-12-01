# SEORO 문서 샘플 (`docs/samples/`)

문서 유형 1차 규칙·필드 매핑용 샘플을 이 폴더에 둡니다.  
**주민번호·계좌·주소는 마스킹**한 뒤 올려 주세요. 확장자는 `.pdf` 우선 (불가 시 `.jpg` / `.png`).

## 최소 세트 (규칙 착수)

| 경로 | 문서 |
|------|------|
| `income_job/withholding_2024.pdf` | 근로소득 원천징수영수증 (레거시·거절 비교용. **INCOME_JOB 허용 문서에서 제외 예정**) |
| `income_job/income_amount_2024.pdf` | 소득금액증명 (기존) |
| `income_job/income_amount_wage_only.pdf` | 소득금액증명 · **근로만** (연말정산 칸에 법인명·지급총액) |
| `income_job/income_amount_combined.pdf` | 소득금액증명 · **종합과세** (위 표에 사업·근로 금액, 연말정산 칸 비움·직장명 없음) |
| `marriage/marriage_relation_detail.pdf` | 혼인관계증명서(**상세**) |
| `education/graduation.pdf` | 최종학력 졸업증명서 |
| `health/checkup_general_2020.pdf` | 일반건강검진 결과통보서 (공단, 2020) · HEALTH 1차 |
| `health/checkup_general_2025.pdf` | 일반건강검진 결과통보서 (공단, 2025) · HEALTH 1차 |
| `real_estate/registry_with_cancel.pdf` | 등기사항전부증명서 (말소사항 포함) · REAL_ESTATE 1차·2차(주소·소유자) |
| `assets_deposit/accountinfo_kb.pdf` | 어카운트인포 · 국민 (예금, 양식 공통) |
| `assets_deposit/accountinfo_hana.pdf` | 어카운트인포 · 하나 (예금, 양식 공통) |
| `assets_debt/credit4u_credit_report.pdf` | Credit4U 일반신용정보조회서 |
| `reject/health_qualification.pdf` | 건보 자격득실 (거부 테스트) |

> 어카운트인포·Credit4U 출력본은 이름·주민 뒷자리 마스킹이 된 상태로 나오면 그대로 사용합니다.  
> 은행별 출력은 양식이 동일하므로 국민·하나 2장이면 다중첨부·매핑 규칙 착수에 충분합니다.

## 권장 추가

| 경로 | 용도 |
|------|------|
| `income_job/withholding_2023.pdf` | 연도 다른 정상본 |
| `income_job/income_amount_2023.pdf` | 연도 다른 정상본 |
| `reject/payslip.pdf` | 급여명세서 → 거부 |
| `reject/employment_certificate.pdf` | 재직증명 → 거부 |
| `reject/family_relation.pdf` | 가족관계증명 → 혼인 항목 거부 |
| `reject/marriage_relation_general.pdf` | 혼인관계증명서(일반) → 상세만 허용 거부 |
| `reject/enrollment.pdf` | 재학증명 → 학력 거부 |
| `reject/bank_statement.pdf` | 거래내역 → 예금 거부 |
| `reject/withholding_cropped.pdf` | 필수 영역 잘림 |
| `reject/withholding_blur.jpg` | 판독 불가 |

학력은 동일 공식 양식이면 `graduation.pdf` 한 장이면 충분합니다.  
잘못된 종류 문서는 **무조건 1차 거부**이며, `reject/`는 그 동작을 검증하는 테스트용입니다.
