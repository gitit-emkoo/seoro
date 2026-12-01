import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { Response } from 'express';
import { AuthService } from './auth.service';
import { CurrentUser, AuthUser } from './current-user.decorator';
import { LoginDto } from './dto/login.dto';
import { MockIdentityDto } from './dto/mock-identity.dto';
import { RegisterDto } from './dto/register.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from './jwt-auth.guard';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('login')
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('reset-password')
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto);
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.authService.me(user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Post('withdraw')
  withdraw(@CurrentUser() user: AuthUser) {
    return this.authService.withdraw(user.id);
  }

  /** 휴대폰 본인인증 목업 (실연동 전) — 실명 확정 */
  @UseGuards(JwtAuthGuard)
  @Post('identity/mock-verify')
  mockIdentity(
    @CurrentUser() user: AuthUser,
    @Body() dto: MockIdentityDto,
  ) {
    return this.authService.mockIdentityVerify(user.id, dto);
  }

  @UseGuards(JwtAuthGuard)
  @Post('avatar')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  uploadAvatar(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.authService.uploadAvatar(user.id, file);
  }

  @UseGuards(JwtAuthGuard)
  @Delete('avatar')
  clearAvatar(@CurrentUser() user: AuthUser) {
    return this.authService.clearAvatar(user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Get('avatar/:userId')
  async avatarFile(
    @CurrentUser() user: AuthUser,
    @Param('userId') userId: string,
    @Res() res: Response,
  ) {
    const { stream, key } = await this.authService.openAvatar(user.id, userId);
    const lower = key.toLowerCase();
    const type = lower.endsWith('.png')
      ? 'image/png'
      : lower.endsWith('.webp')
        ? 'image/webp'
        : 'image/jpeg';
    res.setHeader('Content-Type', type);
    // 교체 직후 이전 이미지가 남지 않도록 캐시하지 않음
    res.setHeader('Cache-Control', 'private, no-store');
    stream.pipe(res);
  }
}
