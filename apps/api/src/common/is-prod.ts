export function isProduction() {
  return process.env.NODE_ENV === 'production';
}

/** 로컬/개발 전용 기능 허용 (명시적 플래그) */
export function allowDevDangerousApis() {
  if (isProduction()) return false;
  return process.env.ALLOW_DEV_DANGEROUS_APIS !== 'false';
}
