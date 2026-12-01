import { normalizeOcrText } from './form-ocr';

/** 가입자 이름 ↔ 서류 성명 (마스킹 손*** · OCR 오탈 허용) */
export function normalizePersonName(raw: string) {
  return normalizeOcrText(raw).replace(/[^\uac00-\ud7a3a-z0-9*＊x×]/gi, '');
}

function hangulChoseong(ch: string): number {
  const code = ch.charCodeAt(0) - 0xac00;
  if (code < 0 || code > 11171) return -1;
  return Math.floor(code / 588);
}

function editDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    Array(n + 1).fill(0),
  );
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost,
      );
    }
  }
  return dp[m][n];
}

/** OCR 오탈: 손광현↔소과혀 (초성 동일 + 편집거리 ≤2) */
export function namesFuzzyEqual(userName: string, docName: string) {
  const u = normalizePersonName(userName).replace(/[*＊x×]/gi, '');
  const d = normalizePersonName(docName).replace(/[*＊x×]/gi, '');
  if (!u || !d) return false;
  if (u === d) return true;
  if (u.length !== d.length) return editDistance(u, d) <= 1;
  let sameChoseong = true;
  for (let i = 0; i < u.length; i++) {
    const cu = hangulChoseong(u[i]);
    const cd = hangulChoseong(d[i]);
    if (cu < 0 || cd < 0 || cu !== cd) {
      sameChoseong = false;
      break;
    }
  }
  const dist = editDistance(u, d);
  if (dist <= 1) return true;
  // 손광현↔소과혀처럼 초성만 맞고 중성이 전부 틀린 OCR 허용
  if (sameChoseong && u.length >= 3 && dist <= Math.min(3, u.length)) {
    return true;
  }
  return false;
}

/** 손** / 손*** 처럼 성명 마스킹 */
export function isMaskedPersonName(raw: string | null | undefined) {
  if (!raw?.trim()) return false;
  const d = normalizePersonName(raw);
  return (
    /[*＊x×XХ※]{2,}/.test(d) &&
    /^[\uac00-\ud7a3a-z0-9]*[*＊x×XХ※]+$/i.test(d)
  );
}

/**
 * 원천징수 등: 소득자(본인) 성명 칸이 마스킹인지.
 * 직장(케*****)·대표자 성명 마스킹과 구분한다.
 */
export function documentHasMaskedPersonName(ocrText: string) {
  // 대표자(성명) 구간은 본인 확인과 무관 — 제거 후 판정
  const text = ocrText.replace(
    /대\s*표\s*자\s*\(?\s*성\s*명\s*\)?[^\n]{0,48}/gi,
    ' ',
  );

  const maskChars = '[*＊x×XХ※]';
  const maskedToken = `[\\uac00-\\ud7a3]{1,2}\\s*${maskChars}{2,}`;

  if (new RegExp(`성\\s*명[^\\n]{0,28}${maskedToken}`).test(text)) {
    return true;
  }
  if (
    new RegExp(`(?:소득자|⑥|6\\))[^\\n]{0,80}${maskedToken}`).test(text)
  ) {
    return true;
  }
  // 라벨·값이 줄바꿈으로 갈라진 경우
  if (
    new RegExp(
      `(?:⑥|6\\))\\s*성?\\s*명?[^\\n]{0,16}\\n[^\\n]{0,24}${maskedToken}`,
    ).test(text)
  ) {
    return true;
  }

  const cands = findNameCandidates(text, [
    /성\s*명[^\n]{0,16}?([\uac00-\ud7a3*＊x×XХ]{2,10})/,
    /(?:⑥|6\)|소득자)[^\n]{0,48}?성\s*명[^\n]{0,16}?([\uac00-\ud7a3*＊x×XХ]{2,10})/,
    /(?:⑥|6\))[^\n]{0,20}?([\uac00-\ud7a3]{1,2}[*＊x×]{2,})/,
  ]);
  return cands.some((c) => isMaskedPersonName(c));
}

export function namesMatch(
  userName: string | null | undefined,
  docName: string | null | undefined,
  opts?: { allowMasked?: boolean },
) {
  if (!userName?.trim() || !docName?.trim()) return false;
  const u = normalizePersonName(userName);
  const d = normalizePersonName(docName);
  if (!u || !d) return false;
  if (isMaskedPersonName(docName) && opts?.allowMasked === false) return false;
  if (u === d) return true;
  // 마스킹 조각(손)만으로 includes 매칭 금지
  if (!isMaskedPersonName(docName) && (u.includes(d) || d.includes(u))) {
    return true;
  }
  if (!isMaskedPersonName(docName) && namesFuzzyEqual(userName, docName)) {
    return true;
  }

  // 손*** 등 — 기본 허용(레거시). 원천징수 본인확인은 allowMasked:false
  if (opts?.allowMasked === false) return false;
  const mask = d.match(/^([\uac00-\ud7a3a-z]+)[*＊x×]+$/i);
  if (mask) {
    const prefix = mask[1];
    if (prefix.length >= 1 && u.startsWith(prefix)) return true;
    if (
      prefix.length >= 1 &&
      hangulChoseong(prefix[0]) === hangulChoseong(u[0])
    ) {
      return true;
    }
  }
  return false;
}

/** OCR 전체에서 가입자 이름 존재 여부 */
export function userNameAppearsInOcr(
  userName: string | null | undefined,
  ocrText: string,
  opts?: { allowMasked?: boolean },
) {
  if (!userName?.trim()) return false;
  const u = normalizePersonName(userName);
  const norm = normalizeOcrText(ocrText);
  if (norm.includes(u)) return true;

  const runs = ocrText.match(/[\uac00-\ud7a3]{2,4}/g) || [];
  for (const r of runs) {
    if (namesMatch(userName, r, opts)) return true;
  }
  if (opts?.allowMasked === false) return false;

  const masks = ocrText.match(/[\uac00-\ud7a3]{1,3}[*＊]{2,}/g) || [];
  for (const m of masks) {
    if (namesMatch(userName, m, opts)) return true;
  }
  const first = u[0];
  if (
    first &&
    new RegExp(`${first}[0-9*＊]{2,}`).test(ocrText.replace(/\s/g, ''))
  ) {
    return true;
  }
  return false;
}

const NAME_BLOCKLIST = new Set([
  '보관용',
  '발행자',
  '보고용',
  '거주자',
  '비거주',
  '의무자',
  '세무서',
  '신청인',
  '소득자',
  '대표자',
  '상세내용',
  '기록할',
  '근무지',
  '법인명',
  '상호',
  '주민등록',
  '외국인',
  '종교관련',
  '파견근로',
  '페이지',
  '발급번호',
  '발행번호',
  '발급일시',
  '발급시각',
  '발금시각',
  '대학교',
  '고등학교',
  '중학교',
  '초등학교',
  '졸업생',
  '증명서',
  '발급자',
  '학교장',
  '학사학위',
  '성명확인',
  '성명',
  '이름',
  '본인',
  '증명',
]);

const NAME_NOISE_RE =
  /(대학|학교|학과|학부|학번|학년|졸업|증명|발급|확인|번호|일자|주소|전화|위원|과장|부장|이사|사장|대표|기관|공단|세무|보관|발행|보고)/;

function isSchoolFragment(token: string, ocrText: string) {
  const schools =
    ocrText.match(
      /[\uac00-\ud7a3A-Za-z0-9]{2,24}(?:대학교|대학|고등학교|중학교|초등학교|학교)/g,
    ) || [];
  // 샘플대 ⊂ 샘플대학교 만 제외. 성명(손광현)이 학교명 앞에 있어도 걸지 않음.
  return schools.some((s) => s.includes(token) && s !== token);
}

/** 사람 성명으로 볼 만한 한글 토큰인지 */
export function isLikelyPersonNameToken(token: string, ocrText = '') {
  if (!/^[\uac00-\ud7a3]{2,4}$/.test(token)) return false;
  if (NAME_BLOCKLIST.has(token)) return false;
  if (NAME_NOISE_RE.test(token)) return false;
  if (ocrText && isSchoolFragment(token, ocrText)) return false;
  return true;
}

/** OCR 본문에서 성명 후보 추출 (서류별 휴리스틱) */
export function findNameCandidates(ocrText: string, hints: RegExp[] = []): string[] {
  const text = ocrText.replace(/\r/g, '');
  const found: string[] = [];
  const push = (s: string | undefined) => {
    const v = (s || '').trim().replace(/\s/g, '');
    if (!v) return;
    if (!/^[\uac00-\ud7a3*＊x×]{2,8}$/.test(v)) return;
    if (NAME_BLOCKLIST.has(v)) return;
    if ([...NAME_BLOCKLIST].some((b) => v.includes(b))) return;
    found.push(v);
  };

  for (const re of hints) {
    const flags = re.flags.includes('g') ? re.flags : `${re.flags}g`;
    const global = new RegExp(re.source, flags);
    for (const m of text.matchAll(global)) {
      if (m?.[1]) push(m[1]);
    }
  }

  for (const m of text.matchAll(
    /(?:신청인|성\s*명|이\s*름|졸업생|수\s*검\s*자)\s*[:：]?\s*([\uac00-\ud7a3*＊]{2,8})/g,
  )) {
    push(m[1]);
  }
  for (const m of text.matchAll(
    /(?:신청인|성\s*명|이\s*름|졸업생|수\s*검\s*자)[^\n]{0,12}\n\s*([\uac00-\ud7a3*＊]{2,8})/g,
  )) {
    push(m[1]);
  }
  // 건강결과통보서: 「손광현님은 … 받으셨습니다」
  for (const m of text.matchAll(
    /([\uac00-\ud7a3]{2,4})\s*님(?:은|께서는|의)/g,
  )) {
    push(m[1]);
  }
  for (const m of text.matchAll(
    /([\uac00-\ud7a3]{2,4})\s*[\(@（]\s*\d{6}/g,
  )) {
    push(m[1]);
  }
  for (const m of text.matchAll(/([\uac00-\ud7a3]{1,3}[*＊]{2,})/g)) {
    push(m[1]);
  }

  return [...new Set(found)];
}

/**
 * 가입자 성명은 없고, 라벨·호칭으로 뽑힌 타명만 충돌로 본다.
 * 본문 잡음(사람은·본교를 등)으로 오거절하지 않는다.
 */
export function findConflictingPersonNames(
  userName: string,
  ocrText: string,
  opts?: { allowMasked?: boolean; hints?: RegExp[] },
): string[] {
  const hinted = findNameCandidates(ocrText, opts?.hints ?? []);
  return hinted.filter(
    (c) =>
      isLikelyPersonNameToken(c, ocrText) &&
      !namesMatch(userName, c, opts),
  );
}
