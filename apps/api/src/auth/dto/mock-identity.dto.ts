import { IsString, MaxLength, MinLength } from 'class-validator';

export class MockIdentityDto {
  /** 휴대폰 본인인증으로 확정할 실명 (목업) */
  @IsString()
  @MinLength(2)
  @MaxLength(40)
  verifiedName!: string;
}
