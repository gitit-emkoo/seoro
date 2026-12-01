import { Module } from '@nestjs/common';
import { CoupleAccessService } from '../common/couple-access.service';
import { StorageService } from '../storage/storage.service';
import { AcquisitionService } from './acquisition/acquisition.service';
import { DocumentReviewService } from './document-review/document-review.service';
import { SubmissionsController } from './submissions.controller';
import { SubmissionsService } from './submissions.service';

@Module({
  controllers: [SubmissionsController],
  providers: [
    SubmissionsService,
    AcquisitionService,
    DocumentReviewService,
    CoupleAccessService,
    StorageService,
  ],
  exports: [
    SubmissionsService,
    AcquisitionService,
    DocumentReviewService,
    StorageService,
  ],
})
export class SubmissionsModule {}
