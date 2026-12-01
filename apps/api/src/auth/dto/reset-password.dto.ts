import { IsEmail, IsString, MinLength } from 'class-validator';

/** 기존 비밀번호 확인 후 새 비밀번호로 변경 */
export class ResetPasswordDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(1)
  currentPassword!: string;

  @IsString()
  @MinLength(8)
  newPassword!: string;
}
