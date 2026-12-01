import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { assertAllowedUploadMagic } from '../common/file-magic.util';
import { decodeUploadFileName } from '../common/filename.util';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { LoginDto } from './dto/login.dto';
import { MockIdentityDto } from './dto/mock-identity.dto';
import { RegisterDto } from './dto/register.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';

const AVATAR_MAX_BYTES = 5 * 1024 * 1024;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly storage: StorageService,
  ) {}

  async register(dto: RegisterDto) {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException('이미 가입된 이메일입니다.');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const user = await this.prisma.user.create({
      data: {
        email,
        passwordHash,
        name: dto.name?.trim() || null,
      },
      select: {
        id: true,
        email: true,
        name: true,
        avatarKey: true,
        createdAt: true,
      },
    });

    return {
      user: { ...user, hasAvatar: Boolean(user.avatarKey) },
      accessToken: await this.signToken(user.id, user.email),
    };
  }

  async login(dto: LoginDto) {
    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || user.status !== 'ACTIVE') {
      throw new UnauthorizedException('이메일 또는 비밀번호가 올바르지 않습니다.');
    }

    const ok = await bcrypt.compare(dto.password, user.passwordHash);
    if (!ok) {
      throw new UnauthorizedException('이메일 또는 비밀번호가 올바르지 않습니다.');
    }

    return {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        hasAvatar: Boolean(user.avatarKey),
        createdAt: user.createdAt,
      },
      accessToken: await this.signToken(user.id, user.email),
    };
  }

  /** 기존 비밀번호 확인 후 변경 */
  async resetPassword(dto: ResetPasswordDto) {
    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || user.status !== 'ACTIVE') {
      throw new NotFoundException('해당 이메일의 계정을 찾을 수 없습니다.');
    }
    if (user.role === 'ADMIN') {
      throw new ForbiddenException('관리자 비밀번호는 이 경로로 변경할 수 없습니다.');
    }

    const currentOk = await bcrypt.compare(
      dto.currentPassword,
      user.passwordHash,
    );
    if (!currentOk) {
      throw new UnauthorizedException('기존 비밀번호가 올바르지 않습니다.');
    }

    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException(
        '새 비밀번호는 기존 비밀번호와 달라야 합니다.',
      );
    }

    const passwordHash = await bcrypt.hash(dto.newPassword, 10);
    await this.prisma.user.update({
      where: { id: user.id },
      data: { passwordHash },
    });

    return {
      ok: true,
      message: '비밀번호가 변경되었습니다. 새 비밀번호로 로그인해 주세요.',
    };
  }

  async me(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        avatarKey: true,
        role: true,
        phoneVerified: true,
        identityVerified: true,
        onboardingCompletedAt: true,
        onboardingSource: true,
        status: true,
        createdAt: true,
      },
    });

    if (!user) {
      throw new UnauthorizedException();
    }

    const membership = await this.prisma.coupleMember.findFirst({
      where: { userId, status: 'ACTIVE' },
      include: {
        coupleRoom: {
          select: {
            id: true,
            status: true,
            connectedAt: true,
            createdAt: true,
          },
        },
      },
    });

    const survey = await this.prisma.onboardingSurvey.findUnique({
      where: { userId },
      select: { selectedCodes: true, completedAt: true },
    });

    const { avatarKey, ...rest } = user;

    return {
      ...rest,
      hasAvatar: Boolean(avatarKey),
      onboardingCompleted: Boolean(user.onboardingCompletedAt),
      survey,
      couple: membership
        ? {
            roomId: membership.coupleRoom.id,
            role: membership.role,
            status: membership.coupleRoom.status,
            connectedAt: membership.coupleRoom.connectedAt,
            createdAt: membership.coupleRoom.createdAt,
          }
        : null,
    };
  }

  /**
   * 휴대폰 본인인증 목업 — 결제 후·자료 제출 전.
   * 성공 시 계정 실명을 인증 명의자로 확정한다. (서류 성명 대조 기준)
   */
  async mockIdentityVerify(userId: string, dto: MockIdentityDto) {
    if (
      process.env.NODE_ENV === 'production' &&
      process.env.ALLOW_MOCK_IDENTITY !== 'true'
    ) {
      throw new ForbiddenException(
        '운영 환경에서는 모의 본인인증을 사용할 수 없습니다.',
      );
    }

    const verifiedName = dto.verifiedName.trim().replace(/\s+/g, '');
    if (verifiedName.length < 2) {
      throw new BadRequestException('인증 실명을 확인해 주세요.');
    }

    const user = await this.prisma.user.update({
      where: { id: userId },
      data: {
        name: verifiedName,
        phoneVerified: true,
        identityVerified: true,
      },
      select: {
        id: true,
        email: true,
        name: true,
        phoneVerified: true,
        identityVerified: true,
      },
    });

    return {
      ok: true,
      message: '본인인증이 완료되었습니다. 서류 확인은 인증 실명 기준으로 진행됩니다.',
      user,
    };
  }

  async uploadAvatar(userId: string, file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('이미지 파일이 필요합니다.');
    }
    if (file.size > AVATAR_MAX_BYTES) {
      throw new BadRequestException('프로필 사진은 5MB 이하여야 합니다.');
    }
    const mime = assertAllowedUploadMagic(file.buffer, file.mimetype);
    if (mime === 'application/pdf') {
      throw new BadRequestException('JPEG, PNG, WebP 이미지만 올릴 수 있습니다.');
    }

    const stored = await this.storage.savePrivate(
      userId,
      decodeUploadFileName(file.originalname || 'avatar.jpg'),
      file.buffer,
    );

    const user = await this.prisma.user.update({
      where: { id: userId },
      data: { avatarKey: stored.key },
      select: { id: true, email: true, name: true, avatarKey: true },
    });

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      hasAvatar: true,
    };
  }

  async clearAvatar(userId: string) {
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: { avatarKey: null },
      select: { id: true, email: true, name: true },
    });
    return { ...user, hasAvatar: false };
  }

  async openAvatar(viewerId: string, targetUserId: string) {
    await this.assertCanViewAvatar(viewerId, targetUserId);

    const user = await this.prisma.user.findUnique({
      where: { id: targetUserId },
      select: { avatarKey: true },
    });
    if (!user?.avatarKey) {
      throw new NotFoundException('프로필 사진이 없습니다.');
    }

    return {
      key: user.avatarKey,
      stream: this.storage.openReadStream(user.avatarKey),
    };
  }

  private async assertCanViewAvatar(viewerId: string, targetUserId: string) {
    if (viewerId === targetUserId) return;

    const viewer = await this.prisma.coupleMember.findFirst({
      where: { userId: viewerId, status: 'ACTIVE' },
    });
    if (!viewer) {
      throw new ForbiddenException('프로필 사진을 볼 수 없습니다.');
    }

    const target = await this.prisma.coupleMember.findFirst({
      where: {
        userId: targetUserId,
        status: 'ACTIVE',
        coupleRoomId: viewer.coupleRoomId,
      },
    });
    if (!target) {
      throw new ForbiddenException('프로필 사진을 볼 수 없습니다.');
    }
  }

  /**
   * 회원 탈퇴 — 계정·참여 공간·제출·합의·일기 등 관련 데이터 삭제.
   * (2인 공간은 한쪽 탈퇴 시 공간 전체가 정리됩니다.)
   */
  async withdraw(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true, avatarKey: true, status: true },
    });
    if (!user || user.status !== 'ACTIVE') {
      throw new NotFoundException('계정을 찾을 수 없습니다.');
    }
    if (user.role === 'ADMIN') {
      throw new ForbiddenException('관리자 계정은 탈퇴할 수 없습니다.');
    }

    const memberships = await this.prisma.coupleMember.findMany({
      where: { userId },
      select: { coupleRoomId: true },
    });
    const createdRooms = await this.prisma.coupleRoom.findMany({
      where: { createdById: userId },
      select: { id: true },
    });
    const roomIds = [
      ...new Set([
        ...memberships.map((m) => m.coupleRoomId),
        ...createdRooms.map((r) => r.id),
      ]),
    ];

    const fileKeys: string[] = [];
    if (user.avatarKey) fileKeys.push(user.avatarKey);

    if (roomIds.length) {
      const subs = await this.prisma.submission.findMany({
        where: { coupleRoomId: { in: roomIds } },
        select: {
          storedFileKey: true,
          files: { select: { storedFileKey: true } },
        },
      });
      for (const s of subs) {
        if (s.storedFileKey) fileKeys.push(s.storedFileKey);
        for (const f of s.files) fileKeys.push(f.storedFileKey);
      }
    } else {
      const ownSubs = await this.prisma.submission.findMany({
        where: { userId },
        select: {
          storedFileKey: true,
          files: { select: { storedFileKey: true } },
        },
      });
      for (const s of ownSubs) {
        if (s.storedFileKey) fileKeys.push(s.storedFileKey);
        for (const f of s.files) fileKeys.push(f.storedFileKey);
      }
    }

    await this.prisma.$transaction(async (tx) => {
      if (roomIds.length) {
        await tx.emotionDiary.deleteMany({
          where: { coupleRoomId: { in: roomIds } },
        });
        await tx.couplePromise.deleteMany({
          where: { coupleRoomId: { in: roomIds } },
        });
        await tx.verificationRecord.deleteMany({
          where: { submission: { coupleRoomId: { in: roomIds } } },
        });
        await tx.submissionFile.deleteMany({
          where: { submission: { coupleRoomId: { in: roomIds } } },
        });
        await tx.submission.deleteMany({
          where: { coupleRoomId: { in: roomIds } },
        });
        await tx.payment.deleteMany({
          where: { order: { coupleRoomId: { in: roomIds } } },
        });
        await tx.order.deleteMany({
          where: { coupleRoomId: { in: roomIds } },
        });
        await tx.disclosureConsent.deleteMany({
          where: { coupleRoomId: { in: roomIds } },
        });
        await tx.scopeAgreementApproval.deleteMany({
          where: { scopeAgreement: { coupleRoomId: { in: roomIds } } },
        });
        await tx.scopeAgreement.deleteMany({
          where: { coupleRoomId: { in: roomIds } },
        });
        await tx.scopeSelection.deleteMany({
          where: { coupleRoomId: { in: roomIds } },
        });
        await tx.invitation.deleteMany({
          where: { coupleRoomId: { in: roomIds } },
        });
        await tx.coupleMember.deleteMany({
          where: { coupleRoomId: { in: roomIds } },
        });
        await tx.coupleRoom.deleteMany({
          where: { id: { in: roomIds } },
        });
      }

      await tx.couplePromise.deleteMany({
        where: {
          OR: [{ authorId: userId }, { partnerId: userId }],
        },
      });
      await tx.verificationRecord.updateMany({
        where: { reviewerId: userId },
        data: { reviewerId: null },
      });
      await tx.adminAuditLog.deleteMany({ where: { actorId: userId } });
      await tx.onboardingSurvey.deleteMany({ where: { userId } });
      await tx.emotionDiary.deleteMany({ where: { userId } });
      await tx.disclosureConsent.deleteMany({ where: { userId } });
      await tx.scopeSelection.deleteMany({ where: { userId } });
      await tx.scopeAgreementApproval.deleteMany({ where: { userId } });
      await tx.payment.deleteMany({ where: { userId } });
      await tx.verificationRecord.deleteMany({
        where: { submission: { userId } },
      });
      await tx.submissionFile.deleteMany({
        where: { submission: { userId } },
      });
      await tx.submission.deleteMany({ where: { userId } });
      await tx.coupleMember.deleteMany({ where: { userId } });
      await tx.invitation.deleteMany({ where: { createdById: userId } });

      await tx.user.delete({ where: { id: userId } });
    });

    for (const key of [...new Set(fileKeys)]) {
      await this.storage.deleteKey(key).catch(() => undefined);
    }

    return {
      ok: true,
      message: '회원 탈퇴가 완료되었습니다.',
    };
  }

  private signToken(userId: string, email: string) {
    return this.jwt.signAsync({ sub: userId, email });
  }
}
