import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { AdminModule } from './admin/admin.module';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { CouplesModule } from './couples/couples.module';
import { DiariesModule } from './diaries/diaries.module';
import { OnboardingModule } from './onboarding/onboarding.module';
import { OrdersModule } from './orders/orders.module';
import { PrismaModule } from './prisma/prisma.module';
import { PromisesModule } from './promises/promises.module';
import { ReportsModule } from './reports/reports.module';
import { ScopeModule } from './scope/scope.module';
import { SubmissionsModule } from './submissions/submissions.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    // named throttler는 forRoot에 넣으면 전 라우트에 동시 적용됨.
    // auth/verify 한도는 라우트 @Throttle 로만 두고, 여기선 default 하나만.
    ThrottlerModule.forRoot([
      {
        name: 'default',
        ttl: 60_000,
        limit: 300,
      },
    ]),
    PrismaModule,
    AuthModule,
    OnboardingModule,
    CouplesModule,
    ScopeModule,
    OrdersModule,
    SubmissionsModule,
    ReportsModule,
    PromisesModule,
    DiariesModule,
    AdminModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
