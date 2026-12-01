import {
  buildLlmSecondPassSystemPrompt,
  buildLlmSecondPassUserText,
} from './prompts';
import type { LlmSecondPassRequest, LlmSecondPassResponse } from './types';

function env(name: string) {
  return (process.env[name] || '').trim();
}

/** 키·플래그가 있을 때만 2차 LLM 경로 사용 */
export function isLlmSecondPassEnabled() {
  if (env('DOCUMENT_REVIEW_LLM_ENABLED') === '0') return false;
  const key =
    env('DOCUMENT_REVIEW_LLM_API_KEY') ||
    env('OPENAI_API_KEY') ||
    env('ANTHROPIC_API_KEY');
  return Boolean(key);
}

function providerConfig() {
  const key =
    env('DOCUMENT_REVIEW_LLM_API_KEY') ||
    env('OPENAI_API_KEY') ||
    env('ANTHROPIC_API_KEY');
  const baseUrl =
    env('DOCUMENT_REVIEW_LLM_BASE_URL') ||
    env('OPENAI_BASE_URL') ||
    'https://api.openai.com/v1';
  const model =
    env('DOCUMENT_REVIEW_LLM_MODEL') ||
    env('OPENAI_MODEL') ||
    'gpt-4o-mini';
  return { key, baseUrl: baseUrl.replace(/\/$/, ''), model };
}

/** 밴드마다 ChatGPT식 단문 질문 — 칸 혼동 방지 */
function bandQuestion(
  documentCode: string,
  bandId: string,
  note: string,
): string {
  const head = `band=${bandId} (${note})`;
  if (documentCode === 'HEALTH_CHECKUP') {
    if (bandId === 'judgment_checks') {
      return `${head}\n이 조각에서만: 체크된 판정 문구는? → extract.judgment. 성명 보이면 nameOnDocument. suspectedDiseases는 여기서 채우지 마세요.`;
    }
    if (bandId === 'opinion_text') {
      return `${head}\n이 조각에서만: 「의심 질환:」뒤 질환 나열 → extract.suspectedDiseases. 「유질환」내용 → extract.existingDiseases. 상단 판정 체크박스 문구를 의심질환에 넣지 마세요.`;
    }
  }
  if (documentCode === 'INCOME_AMOUNT' && bandId === 'income_tables') {
    return `${head}\n근로 지급받은 총액→wageAmountWon. 사업 수입금액→businessAmountWon(없으면 null). 법인명(상호) 셀 값→employer(헤더 문구 금지).`;
  }
  if (documentCode === 'MARRIAGE_RELATION_DETAIL' && bandId === 'marriage_block') {
    return `${head}\n「기록할 사항이 없습니다」면 초혼. 혼인 기록 있으면 재혼.`;
  }
  if (documentCode === 'ACCOUNTINFO_LOOKUP') {
    if (bandId === 'header_name') {
      return `${head}\n성명(한글 이름만 nameOnDocument). 주민번호·*마스킹·「님」은 붙이지 마세요. 조회기준일→inquiryDate.`;
    }
    if (bandId === 'table_total') {
      return `${head}\n표 하단 「합계」잔액 숫자(원)만 depositTotalWon.`;
    }
  }
  if (documentCode === 'CREDIT4U_CREDIT_REPORT') {
    if (bandId === 'header') {
      return `${head}\n「성명」칸의 사람 이름만 nameOnDocument. 문서 제목(신용정보조회서)을 성명으로 넣지 마세요.`;
    }
    if (bandId === 'loans') {
      return `${head}\n대출정보 금액 열만 합산(천원)→loanTotalCheon. 「해당 내역이 없습니다」면 0. 채무보증은 여기서 읽지 마세요.`;
    }
    if (bandId === 'guarantees') {
      return `${head}\n채무보증정보 금액 열만 합산(천원)→guaranteeTotalCheon. 행이 있으면 반드시 합산. 「해당 내역이 없습니다」면 0.`;
    }
  }
  if (documentCode === 'PROPERTY_REGISTRY') {
    if (bandId === 'title_address') {
      return `${head}\n표제부 주소 전체(동·호 포함)→address. 성명 보이면 nameOnDocument.`;
    }
    if (bandId === 'gapgu_owner') {
      return `${head}\n갑구 최신 소유자 성명만→currentOwner.`;
    }
  }
  return `${head}\n이 조각에 보이는 해당 칸 값만 읽으세요.`;
}

function parseJsonContent(text: string): LlmSecondPassResponse | null {
  const trimmed = text.trim();
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = fence ? fence[1].trim() : trimmed;
  try {
    return JSON.parse(raw) as LlmSecondPassResponse;
  } catch {
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(raw.slice(start, end + 1)) as LlmSecondPassResponse;
      } catch {
        return null;
      }
    }
    return null;
  }
}

/**
 * OpenAI 호환 chat/completions + vision.
 * 키가 없으면 null (호출측에서 기존 OCR 2차로 fallback).
 */
export async function callLlmSecondPass(
  req: LlmSecondPassRequest,
): Promise<LlmSecondPassResponse | null> {
  if (!isLlmSecondPassEnabled()) return null;
  const { key, baseUrl, model } = providerConfig();
  if (!key) return null;

  const content: Array<Record<string, unknown>> = [
    { type: 'text', text: buildLlmSecondPassUserText(req) },
  ];
  for (const region of req.regions) {
    content.push({
      type: 'text',
      text: bandQuestion(req.documentCode, region.bandId, region.note),
    });
    content.push({
      type: 'image_url',
      image_url: {
        url: `data:${region.mimeType};base64,${region.base64}`,
      },
    });
  }

  // 한 문서 LLM이 수 분 붙잡지 않도록 상한 (일괄 검증 지연 방지)
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    signal: AbortSignal.timeout(40_000),
    body: JSON.stringify({
      model,
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: buildLlmSecondPassSystemPrompt(req.documentCode),
        },
        { role: 'user', content },
      ],
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`LLM HTTP ${res.status}: ${body.slice(0, 240)}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content || '';
  const parsed = parseJsonContent(text);
  if (!parsed) {
    throw new Error('LLM 응답 JSON 파싱 실패');
  }
  return parsed;
}

/**
 * 단일 질문 보정 호출 (예: 건강 의심질환 문장만).
 * 전체 스키마 대신 짧은 JSON만 받는다.
 */
export async function callLlmFocusedJson(params: {
  system: string;
  question: string;
  regions: LlmSecondPassRequest['regions'];
}): Promise<Record<string, unknown> | null> {
  if (!isLlmSecondPassEnabled()) return null;
  const { key, baseUrl, model } = providerConfig();
  if (!key || !params.regions.length) return null;

  const content: Array<Record<string, unknown>> = [
    { type: 'text', text: params.question },
  ];
  for (const region of params.regions) {
    content.push({
      type: 'text',
      text: `band=${region.bandId}`,
    });
    content.push({
      type: 'image_url',
      image_url: {
        url: `data:${region.mimeType};base64,${region.base64}`,
      },
    });
  }

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    signal: AbortSignal.timeout(25_000),
    body: JSON.stringify({
      model,
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: params.system },
        { role: 'user', content },
      ],
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`LLM focused HTTP ${res.status}: ${body.slice(0, 240)}`);
  }
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content || '';
  const parsed = parseJsonContent(text);
  return parsed as unknown as Record<string, unknown> | null;
}
