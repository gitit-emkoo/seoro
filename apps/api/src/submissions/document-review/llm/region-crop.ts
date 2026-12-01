import { getLlmRegionSpec } from './document-regions';
import type { LlmRegionImage } from './types';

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

/**
 * 문서코드별 확정 밴드를 PNG로 잘라 LLM 입력용으로 만든다.
 */
export async function cropDocumentRegionsForLlm(params: {
  buffer: Buffer;
  documentCode: string;
  scale?: number;
}): Promise<LlmRegionImage[]> {
  const spec = getLlmRegionSpec(params.documentCode);
  if (!spec) return [];

  // 등기 등은 해상도 낮춰 토큰·용량 절약
  const scale =
    params.scale ??
    (params.documentCode === 'PROPERTY_REGISTRY' ? 1.25 : 2.0);
  const asJpeg =
    params.documentCode === 'PROPERTY_REGISTRY' ||
    params.documentCode === 'INCOME_AMOUNT';
  const mupdf = await loadMupdf();
  const doc = mupdf.Document.openDocument(
    params.buffer,
    'application/pdf',
  );
  const pageCount = doc.countPages();
  // eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any
  const sharpMod = require('sharp') as (input: Buffer) => any;

  /** 같은 페이지 밴드는 pixmap을 한 번만 렌더 */
  const pagePngCache = new Map<
    number,
    { png: Buffer; pw: number; ph: number }
  >();

  const out: LlmRegionImage[] = [];
  for (const band of spec.bands) {
    if (band.pageIndex < 0 || band.pageIndex >= pageCount) continue;

    let cached = pagePngCache.get(band.pageIndex);
    if (!cached) {
      const page = doc.loadPage(band.pageIndex);
      const bounds = page.getBounds?.() || [0, 0, 595, 842];
      const pageW = bounds[2] - bounds[0];
      const pageH = bounds[3] - bounds[1];
      const pixmap = page.toPixmap(
        mupdf.Matrix.scale(scale, scale),
        mupdf.ColorSpace.DeviceRGB,
        false,
        true,
      );
      const png = Buffer.from(pixmap.asPNG());
      const meta = (await sharpMod(png).metadata()) as {
        width?: number;
        height?: number;
      };
      cached = {
        png,
        pw: meta.width || Math.floor(pageW * scale),
        ph: meta.height || Math.floor(pageH * scale),
      };
      pagePngCache.set(band.pageIndex, cached);
    }

    const { png, pw, ph } = cached;
    const left = Math.max(0, Math.floor(pw * band.left));
    const top = Math.max(0, Math.floor(ph * band.top));
    const width = Math.max(
      1,
      Math.min(Math.floor(pw * band.width), pw - left),
    );
    const height = Math.max(
      1,
      Math.min(Math.floor(ph * band.height), ph - top),
    );
    let pipeline = sharpMod(png).extract({ left, top, width, height });
    let mimeType: 'image/png' | 'image/jpeg' = 'image/png';
    let cropped: Buffer;
    if (asJpeg) {
      mimeType = 'image/jpeg';
      cropped = (await pipeline.jpeg({ quality: 72 }).toBuffer()) as Buffer;
    } else {
      cropped = (await pipeline.png().toBuffer()) as Buffer;
    }
    out.push({
      bandId: band.id,
      purpose: band.purpose,
      pageIndex: band.pageIndex,
      mimeType,
      base64: cropped.toString('base64'),
      note: band.note,
    });
  }
  return out;
}
