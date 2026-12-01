import { expectedIncomeTaxYear } from '../field-extract';
import type { LlmSecondPassRequest } from './types';

/** 문서별 extract 키 + 읽는 위치 (ChatGPT에 “이 칸만 읽어” 수준) */
const EXTRACT_FIELDS: Record<string, string[]> = {
  MARRIAGE_RELATION_DETAIL: [
    'marriageStatus (초혼|재혼)',
    'hasMarriageRecord (boolean)',
  ],
  ACCOUNTINFO_LOOKUP: [
    'depositTotalWon (number) — 표 하단 「합계」잔액. 콤마 제거한 원 단위',
    'inquiryDate (string|null) — 조회기준일',
  ],
  CREDIT4U_CREDIT_REPORT: [
    'loanTotalCheon (number) — 대출정보 금액 열 합(단위 천원). 행이 있으면 합산. 「해당 내역이 없습니다」면 0',
    'guaranteeTotalCheon (number) — 채무보증정보 금액 열 합(단위 천원). 행이 있으면 반드시 합산. 「해당 내역이 없습니다」면 0',
    'noLoanOrGuarantee (boolean) — 대출·채무보증 둘 다 내역 없음일 때만 true. 한쪽이라도 금액 있으면 false',
  ],
  INCOME_AMOUNT: [
    'taxYear (number) — 표제 「(YYYY년 귀속)」숫자만',
    'wageAmountWon (number|null) — 근로: 연말정산 「지급받은 총액」전체 정수(예: 6926400). 콤마 없이. 6,926,400을 692로 잘라내지 말 것. 없으면 종합표 근로 「수입금액」. 「소득금액」열 금지',
    'businessAmountWon (number|null) — 종합표 사업 「수입금액」전체 정수. 연말정산 소득금액·세액 금지. 없으면 null',
    'otherAmountWon (number|null) — 이자·배당·연금·기타 수입금액 합. 없으면 null',
    'employer (string|null) — 연말정산 「법인명(상호)」셀 값만. 「사업자등록번호」「법인명」같은 헤더 문구 금지',
  ],
  HEALTH_CHECKUP: [
    'judgment (string|null) — 실제로 체크·선택된 판정만(예: 정상A, 정상B(경계), 일반 질환의심, 유질환자). 체크 안 된 라벨 나열 금지',
    'suspectedDiseases (string|null) — 「의심 질환:」뒤에 적힌 질환명만(예: 간질환, 고혈압, 비만). 없으면 「없음」. 체크박스 그룹 제목(고혈압·당뇨병·이상지질혈증 질환의심)을 그대로 넣지 말 것',
    'existingDiseases (string|null) — 유질환 실제 기재. 없으면 「없음」',
  ],
  PROPERTY_REGISTRY: [
    'address (string|null) — 표제부 소재지 전체(도로명/지번 + 건물·동·층·호 포함)',
    'currentOwner (string|null) — 갑구 맨 아래(최신) 현행 소유자 성명만. 「소유자」접두어·주민번호 제외',
  ],
  GRADUATION: ['schoolName (string|null) — 학교명만'],
};

const DOC_RULES: Record<string, string[]> = {
  MARRIAGE_RELATION_DETAIL: [
    '혼인사항/상세내용에 「기록할 사항이 없습니다」면 hasMarriageRecord=false, marriageStatus="초혼".',
    '혼인 기록이 있으면 hasMarriageRecord=true, marriageStatus="재혼".',
    '미상으로 두지 마세요. 이미지에 보이면 초혼/재혼 중 하나로.',
  ],
  ACCOUNTINFO_LOOKUP: [
    '합계 숫자만. 개별 계좌를 임의 합산하지 말고 표에 인쇄된 합계를 읽으세요.',
  ],
  CREDIT4U_CREDIT_REPORT: [
    '대출과 채무보증을 섞지 마세요. loans 밴드→loanTotalCheon, guarantees 밴드→guaranteeTotalCheon.',
    '채무보증에 금액 행이 보이면 guaranteeTotalCheon에 합산하고 noLoanOrGuarantee=false.',
    '금액은 천원 단위 정수 그대로. 원으로 환산하지 마세요.',
  ],
  INCOME_AMOUNT: [
    '열 헤더를 값으로 쓰지 마세요.',
    '근로만 있는 연말정산 레이아웃: wageAmountWon=지급받은 총액, businessAmountWon=null.',
    '종합과세 표가 채워진 경우에만 business/other를 채우세요.',
    // expected year injected in buildLlmSecondPassSystemPrompt
  ],
  HEALTH_CHECKUP: [
    'judgment는 judgment_checks 밴드에서 체크된 항목만.',
    'suspectedDiseases·existingDiseases는 opinion_text 밴드의 「의심 질환:」「유질환」뒤 문구만.',
    '체크박스 그룹 제목(고혈압·당뇨병·이상지질혈증 질환의심)을 suspectedDiseases에 넣지 마세요.',
  ],
  PROPERTY_REGISTRY: [
    '이 문서는 가입자 성명 칸이 없습니다. nameOnDocument는 null.',
    'address=표제부 소재지 전체, currentOwner=갑구 최신(현행) 소유자 성명만.',
    '갑구는 위(과거)→아래(최신).',
  ],
  GRADUATION: [
    '학교명·성명·발급 표식만. 성적·과목은 무시.',
  ],
};

export function buildLlmSecondPassSystemPrompt(documentCode: string) {
  const fields = EXTRACT_FIELDS[documentCode] || [];
  const rules = [...(DOC_RULES[documentCode] || [])];
  if (documentCode === 'INCOME_AMOUNT') {
    const y = expectedIncomeTaxYear();
    rules.push(
      `인정 귀속연도는 ${y}년(직전 연도)만. taxYear가 ${y}가 아니면 productRules.ok=false, issues에 "${y}년 귀속만 인정"을 넣으세요.`,
    );
  }
  return [
    '당신은 SEORO 문서 2차 검증기입니다.',
    '제공된 이미지 조각(지정 칸)만 보고 JSON만 출력하세요. 설명 문장 금지.',
    '보이지 않는 글자·칸을 추측·보완하지 마세요. 안 보이면 null.',
    'nameOnDocument: 이미지에 인쇄된 성명만. 마스킹(홍** 등)이면 마스킹 형태 그대로 적으세요. 추측 복원 금지.',
    'nameMatchesUser 필드는 항상 null 로 두세요. (서버가 대조합니다)',
    '',
    `documentCode=${documentCode}`,
    'extract에 채울 키:',
    ...fields.map((f) => `- ${f}`),
    '',
    ...(rules.length
      ? ['문서 규칙:', ...rules.map((r) => `- ${r}`), '']
      : []),
    '응답 JSON 스키마:',
    '{',
    '  "nameOnDocument": string|null,',
    '  "nameMatchesUser": null,',
    '  "extract": object,',
    '  "tamper": { "ok": boolean, "issues": string[], "issuanceMarksPresent": boolean|null },',
    '  "productRules": { "ok": boolean, "issues": string[] },',
    '  "summary": string|null,',
    '  "confidence": "high"|"medium"|"low"',
    '}',
    '',
    '위변조(tamper): 관인·발급/발행번호·원본 표식이 해당 조각에 보이는지, 명백한 편집 이상만.',
    '바코드/QR 내용 해독은 하지 마세요.',
  ].join('\n');
}

export function buildLlmSecondPassUserText(req: LlmSecondPassRequest) {
  const bands = req.regions
    .map(
      (r) =>
        `- band=${r.bandId} page=${r.pageIndex} purpose=${r.purpose} (${r.note})`,
    )
    .join('\n');
  // 가입자 성명은 의도적으로 보내지 않음 — 이미지 성명을 가입자명으로 맞추는 편향 방지
  return [
    `파일명: ${req.originalFileName || '(없음)'}`,
    '이미지 밴드 목록:',
    bands,
    '각 밴드 이미지에서 보이는 글자만 읽어 JSON을 채우세요.',
    '질문은 단순합니다: 성명은?, 금액/판정/주소 등 extract 키에 해당하는 칸 값은?',
  ].join('\n');
}
