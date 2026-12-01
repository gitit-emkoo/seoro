/**
 * PDF/??? ?? + OCR.
 * 1? ????2? ?? ?? (LLM ??).
 */

import { createWorker, type Worker } from 'tesseract.js';

let workerPromise: Promise<Worker> | null = null;
/** 공유 워커 + whitelist 파라미터가 요청 간 섞이지 않도록 직렬화 */
let workerQueue: Promise<void> = Promise.resolve();

async function getWorker() {
  if (!workerPromise) {
    workerPromise = createWorker('kor+eng');
  }
  return workerPromise;
}

async function withOcrWorker<T>(fn: (worker: Worker) => Promise<T>): Promise<T> {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const prev = workerQueue;
  workerQueue = prev.then(() => gate);
  await prev;
  try {
    const worker = await getWorker();
    return await fn(worker);
  } finally {
    release();
  }
}

/** nest CJS moduleResolution? mupdf ??? ? ??? ??? import? ?? */
type MupdfModule = {
  Document: {
    openDocument: (buf: Buffer, mime: string) => {
      countPages: () => number;
      loadPage: (i: number) => {
        getBounds?: () => number[];
        toPixmap: (
          matrix: unknown,
          colorSpace: unknown,
          alpha: boolean,
          showExtras: boolean,
        ) => { asPNG: () => Uint8Array };
      };
    };
  };
  Matrix: { scale: (x: number, y: number) => unknown };
  ColorSpace: { DeviceRGB: unknown };
};

async function loadMupdf(): Promise<MupdfModule> {
  const importer = new Function(
    'specifier',
    'return import(specifier)',
  ) as (s: string) => Promise<MupdfModule>;
  return importer('mupdf');
}

async function renderPagesPng(
  buffer: Buffer,
  opts: { scale?: number; maxPages?: number; startPage?: number } = {},
): Promise<{ pngs: Buffer[]; pageCount: number; pageSize?: { w: number; h: number } }> {
  const scale = opts.scale ?? 2.5;
  const maxPages = opts.maxPages ?? 1;
  const startPage = Math.max(0, opts.startPage ?? 0);
  const mupdf = await loadMupdf();
  const doc = mupdf.Document.openDocument(buffer, 'application/pdf');
  const pageCount = doc.countPages();
  const from = Math.min(startPage, Math.max(0, pageCount - 1));
  const limit = Math.min(pageCount - from, maxPages);
  const pngs: Buffer[] = [];
  let pageSize: { w: number; h: number } | undefined;
  for (let i = 0; i < limit; i++) {
    const pageIndex = from + i;
    const page = doc.loadPage(pageIndex);
    if (i === 0 && page.getBounds) {
      const b = page.getBounds();
      pageSize = { w: b[2] - b[0], h: b[3] - b[1] };
    }
    const pixmap = page.toPixmap(
      mupdf.Matrix.scale(scale, scale),
      mupdf.ColorSpace.DeviceRGB,
      false,
      true,
    );
    pngs.push(Buffer.from(pixmap.asPNG()));
  }
  return { pngs, pageCount, pageSize };
}

/** OCR ??? ??: ?? ?????? */
export function normalizeOcrText(text: string) {
  return text.replace(/\s+/g, '').toLowerCase();
}

async function cropPng(
  png: Buffer,
  rectangle: { top: number; left: number; width: number; height: number },
) {
  // tesseract rectangle ???? sharp ??? ????? ??? ???
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const sharp = require('sharp') as (input: Buffer) => {
    metadata: () => Promise<{ width?: number; height?: number }>;
    extract: (r: {
      left: number;
      top: number;
      width: number;
      height: number;
    }) => { png: () => { toBuffer: () => Promise<Buffer> } };
  };
  const meta = await sharp(png).metadata();
  const left = Math.max(0, Math.floor(rectangle.left));
  const top = Math.max(0, Math.floor(rectangle.top));
  const width = Math.min(
    Math.floor(rectangle.width),
    Math.max(1, (meta.width || left + 1) - left),
  );
  const height = Math.min(
    Math.floor(rectangle.height),
    Math.max(1, (meta.height || top + 1) - top),
  );
  return sharp(png).extract({ left, top, width, height }).png().toBuffer();
}

async function ocrPng(
  png: Buffer,
  rectangle?: { top: number; left: number; width: number; height: number },
) {
  const input = rectangle ? await cropPng(png, rectangle) : png;
  const { data } = await withOcrWorker((worker) => worker.recognize(input));
  return (data.text || '').trim();
}

export async function extractFormOcrText(
  buffer: Buffer,
  opts: {
    scale?: number;
    maxPages?: number;
    /** 0-based ?? ??? (?? 2?: ??? ?) */
    startPage?: number;
    /** image/jpeg|png|webp ?? PDF? ?? */
    mimeType?: string;
  } = {},
): Promise<{
  text: string;
  normalized: string;
  pageCount: number;
}> {
  const mime = (opts.mimeType || '').toLowerCase();
  const isImage =
    mime.startsWith('image/') ||
    mime === 'image/jpeg' ||
    mime === 'image/png' ||
    mime === 'image/webp';

  if (isImage) {
    const text = await ocrPng(buffer);
    return { text, normalized: normalizeOcrText(text), pageCount: 1 };
  }

  const { pngs, pageCount } = await renderPagesPng(buffer, {
    scale: opts.scale ?? 2.5,
    maxPages: opts.maxPages ?? 1,
    startPage: opts.startPage ?? 0,
  });
  const parts: string[] = [];
  for (const png of pngs) {
    parts.push(await ocrPng(png));
  }
  const text = parts.join('\n');
  return {
    text,
    normalized: normalizeOcrText(text),
    pageCount,
  };
}

/**
 * 1? ?? ??? ? 1? ?? OCR.
 * - ?? ??/?????? ???? ?? (?? 2? ???)
 * - ??? ?? ??? ??? ?? ???(2.5). ??=2?? ???? ??? ??? ??
 * - ???? ??? ??? reviewUpload ??? ??
 */
export async function extractFormGateOcr(buffer: Buffer): Promise<{
  text: string;
  normalized: string;
  pageCount: number;
}> {
  return extractFormOcrText(buffer, { maxPages: 1, scale: 2.5 });
}

async function ocrPngUpscaled(
  png: Buffer,
  rectangle: { top: number; left: number; width: number; height: number },
  zoom = 2.2,
) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any
  const sharpMod = require('sharp') as (input: Buffer) => any;
  const meta = (await sharpMod(png).metadata()) as {
    width?: number;
    height?: number;
  };
  const left = Math.max(0, Math.floor(rectangle.left));
  const top = Math.max(0, Math.floor(rectangle.top));
  const width = Math.min(
    Math.floor(rectangle.width),
    Math.max(1, (meta.width || left + 1) - left),
  );
  const height = Math.min(
    Math.floor(rectangle.height),
    Math.max(1, (meta.height || top + 1) - top),
  );
  const cropped = (await sharpMod(png)
    .extract({ left, top, width, height })
    .resize(
      Math.max(1, Math.floor(width * zoom)),
      Math.max(1, Math.floor(height * zoom)),
      { kernel: 'lanczos3' },
    )
    .png()
    .toBuffer()) as Buffer;
  const { data } = await withOcrWorker((worker) => worker.recognize(cropped));
  return (data.text || '').trim();
}

/**
 * ????: ????? + ??? ? ??? ??(?? ?? ?? ?? OCR? ?? ??).
 */
export async function extractWithholdingDetailOcr(buffer: Buffer): Promise<{
  text: string;
  normalized: string;
  pageCount: number;
}> {
  const parts: string[] = [];
  let pageCount = 1;

  for (const scale of [3.2, 3.8]) {
    const rendered = await renderPagesPng(buffer, {
      scale,
      maxPages: 1,
    });
    pageCount = rendered.pageCount;
    const png = rendered.pngs[0];
    if (!png) continue;

    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const sharp = require('sharp') as (input: Buffer) => {
      metadata: () => Promise<{ width?: number; height?: number }>;
    };
    const meta = await sharp(png).metadata();
    const pw =
      meta.width ||
      Math.floor((rendered.pageSize?.w || 0) * scale);
    const ph =
      meta.height ||
      Math.floor((rendered.pageSize?.h || 0) * scale);
    if (!pw || !ph) continue;

    if (scale === 3.2) {
      parts.push(await ocrPng(png));
      const bands: Array<{ top: number; height: number }> = [
        { top: 0, height: Math.floor(ph * 0.35) },
        { top: Math.floor(ph * 0.28), height: Math.floor(ph * 0.32) },
        { top: Math.floor(ph * 0.48), height: Math.floor(ph * 0.22) },
        { top: Math.floor(ph * 0.78), height: Math.floor(ph * 0.2) },
      ];
      for (const b of bands) {
        parts.push(
          await ocrPng(png, {
            top: b.top,
            left: 0,
            width: pw,
            height: Math.min(b.height, ph - b.top),
          }),
        );
      }
    }

    // ? ?? ? ??? ?(?? ?? ?) ? ??????? ?? ??? ??
    const nameRegions: Array<{
      top: number;
      left: number;
      width: number;
      height: number;
    }> = [
      {
        left: Math.floor(pw * 0.06),
        top: Math.floor(ph * 0.2),
        width: Math.floor(pw * 0.28),
        height: Math.floor(ph * 0.07),
      },
      {
        left: Math.floor(pw * 0.04),
        top: Math.floor(ph * 0.18),
        width: Math.floor(pw * 0.42),
        height: Math.floor(ph * 0.12),
      },
      {
        left: Math.floor(pw * 0.02),
        top: Math.floor(ph * 0.16),
        width: Math.floor(pw * 0.55),
        height: Math.floor(ph * 0.16),
      },
      {
        left: Math.floor(pw * 0.08),
        top: Math.floor(ph * 0.22),
        width: Math.floor(pw * 0.22),
        height: Math.floor(ph * 0.055),
      },
    ];
    for (const r of nameRegions) {
      parts.push(await ocrPngUpscaled(png, r, 2.4));
      parts.push(await ocrPng(png, r));
    }
  }

  if (!parts.length) {
    return extractFormOcrText(buffer, { scale: 2.5, maxPages: 1 });
  }

  const text = parts.filter(Boolean).join('\n');
  return {
    text,
    normalized: normalizeOcrText(text),
    pageCount,
  };
}

/**
 * PDF ???? ??? (??? ??? ???). ???? ? ???.
 */
export async function extractPdfPlainText(
  buffer: Buffer,
  maxPages = 2,
  startPage = 0,
): Promise<{ text: string; pageCount: number }> {
  const mupdf = await loadMupdf();
  const doc = mupdf.Document.openDocument(buffer, 'application/pdf');
  const pageCount = doc.countPages();
  const from = Math.min(Math.max(0, startPage), Math.max(0, pageCount - 1));
  const end = Math.min(pageCount, from + Math.max(0, maxPages));
  const parts: string[] = [];
  for (let i = from; i < end; i++) {
    const page = doc.loadPage(i) as {
      toStructuredText?: (opts?: string) => { asText: () => string };
    };
    try {
      const plain = page.toStructuredText?.('preserve-whitespace')?.asText?.() || '';
      if (plain.trim()) parts.push(plain);
    } catch {
      /* ignore */
    }
  }
  return { text: parts.join('\n'), pageCount };
}

/**
 * 등기: 1~2쪽 plain에서 소유자가 안 잡힐 때만.
 * 갑구 표식이 있는 이후 쪽만 보고, 을구만 있는 쪽은 건너뜀.
 */
export async function extractRegistryOwnerPlainFallback(
  buffer: Buffer,
  pageCount: number,
  pickOwner: (text: string) => string | null,
): Promise<{ owner: string | null; text: string }> {
  if (pageCount <= 2) return { owner: null, text: '' };
  const chunks: string[] = [];
  for (let i = 2; i < pageCount; i++) {
    const { text } = await extractPdfPlainText(buffer, 1, i);
    if (!text.trim()) continue;
    if (!/갑\s*구|소유권에\s*관한/.test(text)) continue;
    chunks.push(text);
    const owner = pickOwner(text);
    if (owner) return { owner, text: chunks.join('\n') };
  }
  return { owner: null, text: chunks.join('\n') };
}

/** ?? ?? (1,234,567 / 1.234.567) */
function tokenizeWonAmounts(raw: string): number[] {
  const out: number[] = [];
  const re = /\d{1,3}(?:[.,]\d{3}){1,3}/g;
  for (const m of raw.matchAll(re)) {
    const n = Number(m[0].replace(/[.,]/g, ''));
    if (Number.isFinite(n) && n >= 100_000) out.push(n);
  }
  return out;
}

/**
 * ???? ?? ?(?????) ? ??? OCR.
 * ????? ?? OCR? ? ??? ?? ???? ???+whitelist.
 */
async function ocrIncomeCombinedAmountBands(buffer: Buffer): Promise<string> {
  // eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any
  const sharpMod = require('sharp') as (input: Buffer) => any;
  const scale = 4;
  const { pngs } = await renderPagesPng(buffer, { scale, maxPages: 1 });
  const png = pngs[0];
  if (!png) return '';

  const meta = (await sharpMod(png).metadata()) as {
    width?: number;
    height?: number;
  };
  const pw = meta.width || 0;
  const ph = meta.height || 0;
  if (!pw || !ph) return '';

  const bands = [
    { top: 0.255, height: 0.04 },
    { top: 0.275, height: 0.04 },
    { top: 0.295, height: 0.04 },
    { top: 0.22, height: 0.1 },
  ];

  const rowAmounts: number[][] = await withOcrWorker(async (worker) => {
    await worker.setParameters({ tessedit_char_whitelist: '0123456789,.' });
    const rows: number[][] = [];
    try {
      for (const b of bands) {
        const left = Math.floor(pw * 0.16);
        const top = Math.floor(ph * b.top);
        const width = Math.floor(pw * 0.74);
        const height = Math.floor(ph * b.height);
        const crop = (await sharpMod(png)
          .extract({ left, top, width, height })
          .grayscale()
          .normalize()
          .sharpen()
          .resize({
            width: Math.max(1, width * 3),
            kernel: 'lanczos3',
          })
          .threshold(160)
          .png()
          .toBuffer()) as Buffer;
        const { data } = await worker.recognize(crop);
        const amounts = tokenizeWonAmounts(data.text || '');
        if (amounts.length >= 2) rows.push(amounts);
      }
    } finally {
      await worker.setParameters({ tessedit_char_whitelist: '' });
    }
    return rows;
  });

  /** ??? a+b?total ? ?????(? ??) ? */
  function complementaryPair(
    amounts: number[],
  ): { business: number; wage: number; total: number } | null {
    const uniq = [...new Set(amounts)].sort((a, b) => b - a);
    for (let i = 0; i < uniq.length; i++) {
      for (let j = i + 1; j < uniq.length; j++) {
        const a = uniq[i];
        const b = uniq[j];
        const sum = a + b;
        const total = uniq.find(
          (t) => t !== a && t !== b && Math.abs(t - sum) <= Math.max(2, sum * 0.02),
        );
        if (!total) continue;
        // OCR ?? ?? = ? ? ??(?? ? ??)
        const ordered = amounts.filter((x) => x === a || x === b);
        const first = ordered[0];
        const second = ordered.find((x) => x !== first) ?? b;
        return { business: first, wage: second, total };
      }
    }
    // ?? ?? ?? 2?? ??? ? ????
    const significant = amounts.filter((x) => x >= 500_000);
    if (significant.length >= 2) {
      return {
        business: significant[0],
        wage: significant[1],
        total: significant[0] + significant[1],
      };
    }
    return null;
  }

  const pairs = rowAmounts
    .map(complementaryPair)
    .filter((p): p is NonNullable<typeof p> => p != null);
  if (!pairs.length) return '';

  // ???? ?(?? ?) ? ???? ?(?? ??)
  pairs.sort((a, b) => b.total - a.total);
  const revenue = pairs[0];
  const income = pairs.find((p) => p.total < revenue.total * 0.85) || null;

  const lines = [
    '?????? ????(????) ??',
    `???? ${revenue.business.toLocaleString('en-US')} ${(income?.business ?? revenue.business).toLocaleString('en-US')}`,
    `???? ${revenue.wage.toLocaleString('en-US')} ${(income?.wage ?? revenue.wage).toLocaleString('en-US')}`,
  ];
  if (income) {
    lines.push(
      `???? ?? ${revenue.business.toLocaleString('en-US')} ?? ${revenue.wage.toLocaleString('en-US')}`,
      `???? ?? ${income.business.toLocaleString('en-US')} ?? ${income.wage.toLocaleString('en-US')}`,
    );
  }
  return lines.join('\n');
}

/**
 * ?????? ? ???? ??? ?? + ???? ?? ?? + ??????? ??.
 */
export async function extractIncomeAmountDetailOcr(buffer: Buffer): Promise<{
  text: string;
  normalized: string;
  pageCount: number;
}> {
  const parts: string[] = [];

  const plain = await extractPdfPlainText(buffer, 2);
  const plainCompact = plain.text.replace(/\s+/g, '');
  const hasEmbedded = plainCompact.length >= 80;
  if (hasEmbedded) {
    parts.push(plain.text);
  }

  // ????: ???? ? ?? ?? (????? ????? ??, ?? ??)
  if (!hasEmbedded) {
    try {
      const digitBands = await ocrIncomeCombinedAmountBands(buffer);
      if (digitBands) parts.push(digitBands);
    } catch {
      /* ignore */
    }
  }

  // ????? ??�??? ??? ?? ?? OCR ?? (2? ???)
  const embeddedHasEmployer =
    hasEmbedded &&
    /주식회사|유한회사|\d{3}-\d{2}-\d{5}/.test(plainCompact) &&
    /근\s*로|케이|주식/.test(plain.text);
  const embeddedHasName =
    hasEmbedded && /성\s*명/.test(plain.text) && plainCompact.length > 200;

  let pageCount = plain.pageCount || 1;
  if (!embeddedHasEmployer || !embeddedHasName || !hasEmbedded) {
    const rendered = await renderPagesPng(buffer, {
      scale: 3.5,
      maxPages: 1,
    });
    pageCount = rendered.pageCount || pageCount;
    const png = rendered.pngs[0];
    if (png) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const sharp = require('sharp') as (input: Buffer) => {
        metadata: () => Promise<{ width?: number; height?: number }>;
      };
      const meta = await sharp(png).metadata();
      const pw =
        meta.width || Math.floor((rendered.pageSize?.w || 0) * 3.5);
      const ph =
        meta.height || Math.floor((rendered.pageSize?.h || 0) * 3.5);
      if (pw && ph) {
        const regions: Array<{
          left: number;
          top: number;
          width: number;
          height: number;
        }> = [];
        if (!embeddedHasName) {
          regions.push(
            {
              left: Math.floor(pw * 0.08),
              top: Math.floor(ph * 0.155),
              width: Math.floor(pw * 0.28),
              height: Math.floor(ph * 0.055),
            },
            {
              left: Math.floor(pw * 0.04),
              top: Math.floor(ph * 0.14),
              width: Math.floor(pw * 0.55),
              height: Math.floor(ph * 0.08),
            },
          );
        }
        if (!embeddedHasEmployer) {
          regions.push(
            {
              left: Math.floor(pw * 0.04),
              top: Math.floor(ph * 0.38),
              width: Math.floor(pw * 0.92),
              height: Math.floor(ph * 0.22),
            },
            {
              left: Math.floor(pw * 0.04),
              top: Math.floor(ph * 0.42),
              width: Math.floor(pw * 0.92),
              height: Math.floor(ph * 0.16),
            },
          );
        }
        for (const r of regions) {
          parts.push(await ocrPng(png, r));
        }
      }
    }
  }

  if (!parts.length) {
    return extractFormOcrText(buffer, { scale: 2.5, maxPages: 1 });
  }

  const text = parts.filter(Boolean).join('\n');
  return {
    text,
    normalized: normalizeOcrText(text),
    pageCount,
  };
}

/**
 * ?????? ????? ? 1? ?? + ???????? ?? ???.
 * ???/??? ??(2020)??? ?????/???? ??? ?? ??.
 */
export async function extractHealthCheckupOcr(buffer: Buffer): Promise<{
  text: string;
  normalized: string;
  pageCount: number;
}> {
  const scale = 3.2;
  const { pngs, pageCount, pageSize } = await renderPagesPng(buffer, {
    scale,
    maxPages: 1,
  });
  const png = pngs[0];
  if (!png || !pageSize) {
    return { text: '', normalized: '', pageCount };
  }

  const full = await ocrPng(png);
  const pw = Math.floor(pageSize.w * scale);
  const ph = Math.floor(pageSize.h * scale);

  // ?? ?????? ??
  const header = await ocrPngUpscaled(
    png,
    {
      left: Math.floor(pw * 0.05),
      top: Math.floor(ph * 0.08),
      width: Math.floor(pw * 0.9),
      height: Math.floor(ph * 0.28),
    },
    2.4,
  );
  // ????(?????????????)
  const opinion = await ocrPngUpscaled(
    png,
    {
      left: Math.floor(pw * 0.05),
      top: Math.floor(ph * 0.32),
      width: Math.floor(pw * 0.9),
      height: Math.floor(ph * 0.45),
    },
    2.2,
  );

  const text = [full, header, opinion].filter(Boolean).join('\n');
  return {
    text,
    normalized: normalizeOcrText(text),
    pageCount,
  };
}

/**
 * ????? ? ?? + ?????? ? ??? ??.
 * ?? OCR? ?? ?? ?? `4 ? ew`?? ?? ???.
 */
export async function extractGraduationOcr(buffer: Buffer): Promise<{
  text: string;
  normalized: string;
  pageCount: number;
}> {
  const scale = 3.2;
  const { pngs, pageCount, pageSize } = await renderPagesPng(buffer, {
    scale,
    maxPages: 1,
  });
  const png = pngs[0];
  if (!png || !pageSize) {
    return { text: '', normalized: '', pageCount };
  }

  const full = await ocrPng(png);
  const pw = Math.floor(pageSize.w * scale);
  const ph = Math.floor(pageSize.h * scale);

  // ?? ?? ?????? ? ??
  const nameBand = await ocrPngUpscaled(
    png,
    {
      left: Math.floor(pw * 0.08),
      top: Math.floor(ph * 0.18),
      width: Math.floor(pw * 0.84),
      height: Math.floor(ph * 0.28),
    },
    2.4,
  );
  // ? ?(???)? ? ? ?
  const valueCol = await ocrPngUpscaled(
    png,
    {
      left: Math.floor(pw * 0.28),
      top: Math.floor(ph * 0.2),
      width: Math.floor(pw * 0.6),
      height: Math.floor(ph * 0.22),
    },
    2.6,
  );

  const text = [full, nameBand, valueCol].filter(Boolean).join('\n');
  return {
    text,
    normalized: normalizeOcrText(text),
    pageCount,
  };
}

/** Credit4U ??(??) ?? OCR */
export async function extractCreditHeaderOcr(buffer: Buffer): Promise<string> {
  const scale = 3.5;
  const { pngs, pageSize } = await renderPagesPng(buffer, {
    scale,
    maxPages: 1,
  });
  const png = pngs[0];
  if (!png || !pageSize) return '';
  const pw = Math.floor(pageSize.w * scale);
  const ph = Math.floor(pageSize.h * scale);
  return ocrPng(png, {
    top: 0,
    left: 0,
    width: pw,
    height: Math.floor(ph * 0.25),
  });
}

/**
 * ?? 2? ? 1?(?????) + 2?(??) + ??? ?.
 * ??? ?? ??? ??? ?????, ?? OCR + ??? ?? ????.
 */
export async function extractRegistryGapguOcr(buffer: Buffer): Promise<{
  text: string;
  normalized: string;
  pageCount: number;
}> {
  const mupdf = await loadMupdf();
  const doc = mupdf.Document.openDocument(buffer, 'application/pdf');
  const pageCount = doc.countPages();
  const parts: string[] = [];

  // 1?: ??????????????
  {
    const { pngs } = await renderPagesPng(buffer, {
      scale: 2.8,
      maxPages: 1,
      startPage: 0,
    });
    if (pngs[0]) parts.push(await ocrPng(pngs[0]));
  }

  // 2?(?? 1??): ?? ?? + ??? ?
  {
    const startPage = pageCount >= 2 ? 1 : 0;
    const scale = 3.0;
    const { pngs, pageSize } = await renderPagesPng(buffer, {
      scale,
      maxPages: 1,
      startPage,
    });
    const png = pngs[0];
    if (png) {
      parts.push(await ocrPng(png));
      if (pageSize) {
        const pw = Math.floor(pageSize.w * scale);
        const ph = Math.floor(pageSize.h * scale);
        parts.push(
          await ocrPngUpscaled(
            png,
            {
              // 열 위치가 약간 달라도 권리자 열이 빠지지 않게 소폭 확장 (OCR 횟수·배율 동일)
              left: Math.floor(pw * 0.5),
              top: Math.floor(ph * 0.1),
              width: Math.floor(pw * 0.48),
              height: Math.floor(ph * 0.48),
            },
            1.8,
          ),
        );
      }
    }
  }

  const text = parts.filter(Boolean).join('\n');
  return {
    text,
    normalized: normalizeOcrText(text),
    pageCount,
  };
}

/**
 * ????????????(??) ? ???? + ??? ????? + ??? ?????.
 * ??? ???? ?? ???? OCR?? ???? ??? ????????????? ?????????? ??????.
 */
export async function extractMarriageOcr(buffer: Buffer): Promise<{
  text: string;
  normalized: string;
  pageCount: number;
}> {
  const scale = 3.2;
  const { pngs, pageCount, pageSize } = await renderPagesPng(buffer, {
    scale,
    maxPages: 1,
  });
  const png = pngs[0];
  if (!png || !pageSize) {
    return { text: '', normalized: '', pageCount };
  }

  const full = await ocrPng(png);
  const pw = Math.floor(pageSize.w * scale);
  const ph = Math.floor(pageSize.h * scale);

  const header = await ocrPngUpscaled(
    png,
    {
      left: Math.floor(pw * 0.04),
      top: Math.floor(ph * 0.12),
      width: Math.floor(pw * 0.92),
      height: Math.floor(ph * 0.22),
    },
    2.4,
  );
  const footer = await ocrPngUpscaled(
    png,
    {
      left: Math.floor(pw * 0.04),
      top: Math.floor(ph * 0.72),
      width: Math.floor(pw * 0.92),
      height: Math.floor(ph * 0.24),
    },
    2.6,
  );

  const text = [full, header, footer].filter(Boolean).join('\n');
  return {
    text,
    normalized: normalizeOcrText(text),
    pageCount,
  };
}

/**
 * ?????????? ????? ? ???? + ?????? ??? ???.
 */
export async function extractAccountInfoOcr(buffer: Buffer): Promise<{
  text: string;
  normalized: string;
  pageCount: number;
}> {
  const scale = 3.2;
  const { pngs, pageCount, pageSize } = await renderPagesPng(buffer, {
    scale,
    maxPages: 1,
  });
  const png = pngs[0];
  if (!png || !pageSize) {
    return { text: '', normalized: '', pageCount };
  }

  const full = await ocrPng(png);
  const pw = Math.floor(pageSize.w * scale);
  const ph = Math.floor(pageSize.h * scale);

  const header = await ocrPngUpscaled(
    png,
    {
      left: Math.floor(pw * 0.04),
      top: Math.floor(ph * 0.04),
      width: Math.floor(pw * 0.92),
      height: Math.floor(ph * 0.18),
    },
    2.2,
  );
  const totals = await ocrPngUpscaled(
    png,
    {
      left: Math.floor(pw * 0.2),
      top: Math.floor(ph * 0.35),
      width: Math.floor(pw * 0.75),
      height: Math.floor(ph * 0.55),
    },
    2.4,
  );

  const text = [full, header, totals].filter(Boolean).join('\n');
  return {
    text,
    normalized: normalizeOcrText(text),
    pageCount,
  };
}
