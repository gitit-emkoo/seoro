import {
  Controller,
  Get,
  Param,
  Post,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
  Res,
  Body,
  BadRequestException,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { IsString } from 'class-validator';
import type { Response } from 'express';
import { memoryStorage } from 'multer';
import { AuthUser, CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { StorageService } from '../storage/storage.service';
import { SubmissionsService } from './submissions.service';

class UploadDto {
  @IsString()
  verificationItemId!: string;
}

@Controller('submissions')
@UseGuards(JwtAuthGuard)
export class SubmissionsController {
  constructor(
    private readonly submissionsService: SubmissionsService,
    private readonly storage: StorageService,
  ) {}

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.submissionsService.listMine(user.id);
  }

  @Get('me/item/:verificationItemId')
  meItem(
    @CurrentUser() user: AuthUser,
    @Param('verificationItemId') verificationItemId: string,
  ) {
    return this.submissionsService.getMineByItem(user.id, verificationItemId);
  }

  @Post('upload')
  @UseInterceptors(
    FilesInterceptor('files', 20, {
      storage: memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  upload(
    @CurrentUser() user: AuthUser,
    @UploadedFiles() files: Express.Multer.File[],
    @Body() dto: UploadDto,
  ) {
    if (!files?.length) {
      throw new BadRequestException('파일이 필요합니다.');
    }
    return this.submissionsService.upload(
      user.id,
      dto.verificationItemId,
      files,
    );
  }

  /** 부동산 해당없음 */
  @Post('declare-none')
  declareNone(
    @CurrentUser() user: AuthUser,
    @Body() dto: UploadDto,
  ) {
    return this.submissionsService.declareNone(
      user.id,
      dto.verificationItemId,
    );
  }

  /** 전체 제출 후 2차 일괄 검증 */
  @Post('verify-batch')
  verifyBatch(@CurrentUser() user: AuthUser) {
    return this.submissionsService.verifyBatch(user.id);
  }

  @Get(':id/file')
  async download(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const submission = await this.submissionsService.getOwnFile(user.id, id);
    res.setHeader(
      'Content-Type',
      submission.mimeType || 'application/octet-stream',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${encodeURIComponent(submission.originalFileName || 'file')}"`,
    );
    this.storage.openReadStream(submission.storedFileKey!).pipe(res);
  }
}
