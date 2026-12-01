import { BadRequestException } from '@nestjs/common';

/** MIME을 클라이언트 값만 믿지 않고 매직바이트로 재확인 */
export function assertAllowedUploadMagic(
  buffer: Buffer,
  claimedMime: string,
): 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp' {
  if (!buffer || buffer.length < 12) {
    throw new BadRequestException('파일이 너무 작거나 손상되었습니다.');
  }

  const isPdf =
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46; // %PDF
  const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPng =
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47;
  const isWebp =
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50;

  let detected: 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp' | null =
    null;
  if (isPdf) detected = 'application/pdf';
  else if (isJpeg) detected = 'image/jpeg';
  else if (isPng) detected = 'image/png';
  else if (isWebp) detected = 'image/webp';

  if (!detected) {
    throw new BadRequestException('PDF 또는 이미지 파일만 업로드할 수 있습니다.');
  }

  // claimed mime이 있어도 감지 결과와 계열만 맞으면 통과
  const claimed = (claimedMime || '').toLowerCase();
  if (
    claimed &&
    claimed !== detected &&
    !(claimed === 'image/jpg' && detected === 'image/jpeg')
  ) {
    // 일부 브라우저가 잘못된 mime을 줄 수 있어, 계열 불일치만 강하게 거부
    const claimImage = claimed.startsWith('image/');
    const detectedImage = detected.startsWith('image/');
    if (claimImage !== detectedImage) {
      throw new BadRequestException('파일 형식이 선언과 일치하지 않습니다.');
    }
  }

  return detected;
}
