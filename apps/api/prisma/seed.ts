import {
  AcquisitionMethod,
  PrismaClient,
  ProductCode,
  VerificationAvailability,
} from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { DEFAULT_ALLOWED_DOCUMENTS } from '../src/submissions/document-review/document-spec';

const prisma = new PrismaClient();

async function main() {
  const items = [
    {
      code: 'MARRIAGE_HISTORY',
      title: '혼인 이력',
      description: '혼인 관련 이력 확인',
      category: 'family',
      requiredDocumentType: '혼인관계증명서(상세)',
      verificationMethod: 'DOCUMENT_REVIEW',
      legalAvailabilityStatus: VerificationAvailability.LIMITED,
      issuerName: '전자가족관계등록시스템',
      officialIssueUrl: 'https://efamily.scourt.go.kr',
      officialIssuePath: '증명서 발급 > 혼인관계증명서 > 상세',
      documentLabel: '혼인관계증명서(상세)',
      submissionGuide:
        '혼인관계증명서는 반드시 상세로 발급해 주세요.',
      allowedDocuments: DEFAULT_ALLOWED_DOCUMENTS.MARRIAGE_HISTORY,
      maxUploadFiles: 1,
      acquisitionMethod: AcquisitionMethod.MANUAL_UPLOAD,
      futureAcquisitionMethod: AcquisitionMethod.MANUAL_UPLOAD,
      isActive: true,
      sortOrder: 1,
    },
    {
      code: 'ASSETS_DEPOSIT',
      title: '자산 · 예금',
      description: '예금·계좌 현황 확인',
      category: 'finance',
      requiredDocumentType: '어카운트인포 계좌통합조회 결과',
      verificationMethod: 'DOCUMENT_REVIEW',
      legalAvailabilityStatus: VerificationAvailability.LIMITED,
      issuerName: '어카운트인포',
      officialIssueUrl: 'https://www.accountinfo.or.kr',
      officialIssuePath: '내 계좌 한눈에 > 은행 권 등 발급',
      documentLabel: '어카운트인포 계좌통합조회 결과',
      submissionGuide:
        '어카운트인포 계좌통합조회 결과만 제출할 수 있습니다. 금융사별로 여러 장 첨부할 수 있습니다.',
      allowedDocuments: DEFAULT_ALLOWED_DOCUMENTS.ASSETS_DEPOSIT,
      maxUploadFiles: 20,
      acquisitionMethod: AcquisitionMethod.MANUAL_UPLOAD,
      futureAcquisitionMethod: AcquisitionMethod.API_IMPORT,
      isActive: true,
      sortOrder: 2,
    },
    {
      code: 'ASSETS_DEBT',
      title: '자산 · 부채',
      description: '신용·부채 현황 확인',
      category: 'finance',
      requiredDocumentType: 'Credit4U 일반신용정보조회서',
      verificationMethod: 'DOCUMENT_REVIEW',
      legalAvailabilityStatus: VerificationAvailability.LIMITED,
      issuerName: 'Credit4U',
      officialIssueUrl: 'https://www.credit4u.or.kr',
      officialIssuePath: '일반신용정보 > 신용정보조회서 발급',
      documentLabel: 'Credit4U 일반신용정보조회서',
      submissionGuide:
        '다른 신용·부채 서류로 대체할 수 없습니다.',
      allowedDocuments: DEFAULT_ALLOWED_DOCUMENTS.ASSETS_DEBT,
      maxUploadFiles: 1,
      acquisitionMethod: AcquisitionMethod.MANUAL_UPLOAD,
      futureAcquisitionMethod: AcquisitionMethod.API_IMPORT,
      isActive: true,
      sortOrder: 3,
    },
    {
      code: 'INCOME_JOB',
      title: '소득 / 근무처',
      description: '소득 및 근무처 확인',
      category: 'career',
      requiredDocumentType: '소득금액증명',
      verificationMethod: 'DOCUMENT_REVIEW',
      legalAvailabilityStatus: VerificationAvailability.LIMITED,
      issuerName: '국세청 홈택스',
      officialIssueUrl: 'https://www.hometax.go.kr',
      officialIssuePath: '민원증명 > 소득금액증명',
      documentLabel: '소득금액증명',
      submissionGuide:
        '소득금액증명을 제출해 주세요. 성명·직장(소득 발생처)은 공개, 주소는 비공개로 발급해 주세요.',
      allowedDocuments: DEFAULT_ALLOWED_DOCUMENTS.INCOME_JOB,
      maxUploadFiles: 1,
      acquisitionMethod: AcquisitionMethod.MANUAL_UPLOAD,
      futureAcquisitionMethod: AcquisitionMethod.API_IMPORT,
      isActive: true,
      sortOrder: 4,
    },
    {
      code: 'EDUCATION',
      title: '학력',
      description: '학력 관련 정보 확인',
      category: 'career',
      requiredDocumentType: '최종학력 졸업증명서',
      verificationMethod: 'DOCUMENT_REVIEW',
      legalAvailabilityStatus: VerificationAvailability.LIMITED,
      issuerName: '정부24·대학',
      officialIssueUrl: 'https://www.gov.kr',
      officialIssuePath: '증명서 발급 > 졸업증명서',
      documentLabel: '최종학력 졸업증명서',
      submissionGuide:
        '최종학력 졸업증명서 PDF를 제출해 주세요. 학교마다 양식이 달라 업로드 시 양식 거부는 하지 않으며, 검증에서 성명·학교명을 확인합니다.',
      allowedDocuments: DEFAULT_ALLOWED_DOCUMENTS.EDUCATION,
      maxUploadFiles: 1,
      acquisitionMethod: AcquisitionMethod.MANUAL_UPLOAD,
      futureAcquisitionMethod: AcquisitionMethod.MANUAL_UPLOAD,
      isActive: true,
      sortOrder: 5,
    },
    {
      code: 'HEALTH',
      title: '건강정보',
      description: '일반건강검진 결과 확인',
      category: 'health',
      requiredDocumentType: '일반건강검진 결과통보서',
      verificationMethod: 'DOCUMENT_REVIEW',
      legalAvailabilityStatus: VerificationAvailability.LIMITED,
      issuerName: '국민건강보험공단',
      officialIssueUrl: 'https://www.nhis.or.kr',
      officialIssuePath: '건강모아 > 건강검진 결과 > 결과통보서',
      documentLabel: '일반건강검진 결과통보서',
      submissionGuide:
        '국민건강보험공단에서 발급한 일반건강검진 결과통보서 PDF만 제출 가능',
      allowedDocuments: DEFAULT_ALLOWED_DOCUMENTS.HEALTH,
      maxUploadFiles: 1,
      acquisitionMethod: AcquisitionMethod.MANUAL_UPLOAD,
      futureAcquisitionMethod: null,
      isActive: true,
      sortOrder: 6,
    },
    {
      code: 'REAL_ESTATE',
      title: '부동산',
      description: '주장하는 부동산 등기 확인',
      category: 'finance',
      requiredDocumentType: '등기사항전부증명서',
      verificationMethod: 'DOCUMENT_REVIEW',
      legalAvailabilityStatus: VerificationAvailability.LIMITED,
      issuerName: '인터넷등기소',
      officialIssueUrl: 'https://www.iros.go.kr',
      officialIssuePath: '열람·발급 > 등기사항전부증명서',
      documentLabel: '등기사항전부증명서',
      submissionGuide:
        '부동산이 없으면 해당없음을 선택하세요. 있으면 인터넷등기소 등기사항전부증명서(말소사항 없는 것 권장) PDF를 제출해 주세요. 여러 건이면 여러 장 첨부할 수 있습니다.',
      allowedDocuments: DEFAULT_ALLOWED_DOCUMENTS.REAL_ESTATE,
      maxUploadFiles: 20,
      acquisitionMethod: AcquisitionMethod.MANUAL_UPLOAD,
      futureAcquisitionMethod: null,
      isActive: true,
      sortOrder: 7,
    },
  ];

  for (const item of items) {
    await prisma.verificationItem.upsert({
      where: { code: item.code },
      update: item,
      create: item,
    });
  }

  // 이전 구성 항목은 비활성 (목록·플랜에서 제외)
  await prisma.verificationItem.updateMany({
    where: {
      code: {
        in: [
          'IDENTITY',
          'ASSETS',
          'LIABILITIES',
          'EDUCATION_CAREER',
          'ADDITIONAL_FINANCE',
          'CRIMINAL_RECORD',
        ],
      },
    },
    data: { isActive: false },
  });


  const allItems = await prisma.verificationItem.findMany();
  const byCode = Object.fromEntries(allItems.map((i) => [i.code, i.id]));

  const basic = await prisma.productPlan.upsert({
    where: { code: ProductCode.BASIC },
    update: {
      name: '기본형',
      description: '핵심 확인 항목 추천 구성',
      totalAmount: 59000,
      perPersonAmount: 29500,
      isActive: true,
    },
    create: {
      code: ProductCode.BASIC,
      name: '기본형',
      description: '핵심 확인 항목 추천 구성',
      totalAmount: 59000,
      perPersonAmount: 29500,
    },
  });

  const extended = await prisma.productPlan.upsert({
    where: { code: ProductCode.EXTENDED },
    update: {
      name: '확장형',
      description: '기본형 + 추가 확인 항목',
      totalAmount: 99000,
      perPersonAmount: 49500,
      isActive: true,
    },
    create: {
      code: ProductCode.EXTENDED,
      name: '확장형',
      description: '기본형 + 추가 확인 항목',
      totalAmount: 99000,
      perPersonAmount: 49500,
    },
  });

  // 표시 순: 혼인 → 예금 → 부채 → 소득 → 학력(기본) → (확장)건강·부동산
  const basicCodes = [
    'MARRIAGE_HISTORY',
    'ASSETS_DEPOSIT',
    'ASSETS_DEBT',
    'INCOME_JOB',
    'EDUCATION',
  ];
  const extendedCodes = [
    'MARRIAGE_HISTORY',
    'ASSETS_DEPOSIT',
    'ASSETS_DEBT',
    'INCOME_JOB',
    'EDUCATION',
    'HEALTH',
    'REAL_ESTATE',
  ];

  await prisma.productPlanItem.deleteMany({
    where: { productPlanId: { in: [basic.id, extended.id] } },
  });

  for (const code of basicCodes) {
    await prisma.productPlanItem.create({
      data: {
        productPlanId: basic.id,
        verificationItemId: byCode[code],
      },
    });
  }
  for (const code of extendedCodes) {
    await prisma.productPlanItem.create({
      data: {
        productPlanId: extended.id,
        verificationItemId: byCode[code],
      },
    });
  }

  // 공감 카드 4장 — 카피 단순화 (서브 최소화)
  const cards = [
    {
      title: '인생을 같이할 사람에 대해\n미처 묻지 못하고 있지 않나요?',
      body: '',
      question: null,
      statisticText: null,
      sourceName: null,
      sourceUrl: null,
      surveyYear: null,
      displayOrder: 1,
    },
    {
      title: '두 사람 모두의 미래를 흔들 수도 있습니다.',
      body: '뒤늦게 알게 되면 더 큰 고통과 상처가 됩니다.',
      question: null,
      statisticText: null,
      sourceName: null,
      sourceUrl: null,
      surveyYear: null,
      displayOrder: 2,
    },
    {
      title: '미리 알았더라면 결과는 크게 달라집니다.',
      body: '중요한 사실을 서로 확인하는 일은 신뢰를 쌓아가는 출발점이 될 수 있습니다.',
      question: null,
      statisticText: null,
      sourceName: null,
      sourceUrl: null,
      surveyYear: null,
      displayOrder: 3,
    },
    {
      title: '서로에게 투명해지는 것은\n진짜 사랑이자 배려입니다.',
      body: '',
      question: '의심이 아니라, 서로를 위한 배려입니다.',
      statisticText: null,
      sourceName: null,
      sourceUrl: null,
      surveyYear: null,
      displayOrder: 4,
    },
  ];

  await prisma.contentCard.deleteMany({});
  await prisma.contentCard.createMany({ data: cards });

  // 개발 전용 시드. 운영에서는 SEED_ADMIN=true 와 별도 비밀번호를 강제합니다.
  if (process.env.NODE_ENV === 'production' && process.env.SEED_ADMIN !== 'true') {
    console.log('Skip admin seed in production (SEED_ADMIN!=true)');
    return;
  }

  const adminPasswordRaw =
    process.env.SEED_ADMIN_PASSWORD ||
    (process.env.NODE_ENV === 'production' ? '' : 'admin1234!');
  if (!adminPasswordRaw || adminPasswordRaw.length < 10) {
    throw new Error('SEED_ADMIN_PASSWORD 가 없거나 너무 짧습니다.');
  }

  const adminPassword = await bcrypt.hash(adminPasswordRaw, 10);
  await prisma.user.upsert({
    where: { email: 'admin@seoro.local' },
    update: {
      role: 'ADMIN',
      passwordHash: adminPassword,
      name: '관리자',
      status: 'ACTIVE',
    },
    create: {
      email: 'admin@seoro.local',
      passwordHash: adminPassword,
      name: '관리자',
      role: 'ADMIN',
    },
  });
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
