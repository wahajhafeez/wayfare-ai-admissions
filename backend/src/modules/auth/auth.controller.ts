import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import {
  signInRequestSchema,
  signUpRequestSchema,
  type AuthSessionResponse,
  type MeResponse,
  type SignInRequest,
  type SignUpRequest,
} from '@wayfare/shared';
import type { Request } from 'express';
import {
  CurrentAuth,
  Public,
} from '../../common/decorators/auth.decorators.js';
import { requestMeta } from '../../common/http/request-meta.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthContext } from '../../common/types/auth-context.js';
import { AuthService } from './auth.service.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @UseGuards(ThrottlerGuard)
  @Post('sign-up')
  @HttpCode(201)
  signUp(
    @Body(new ZodValidationPipe(signUpRequestSchema)) body: SignUpRequest,
    @Req() req: Request,
  ): Promise<AuthSessionResponse> {
    return this.auth.signUp(body, requestMeta(req));
  }

  @Public()
  @UseGuards(ThrottlerGuard)
  @Post('sign-in')
  @HttpCode(200)
  signIn(
    @Body(new ZodValidationPipe(signInRequestSchema)) body: SignInRequest,
    @Req() req: Request,
  ): Promise<AuthSessionResponse> {
    return this.auth.signIn(body, requestMeta(req));
  }

  @Post('sign-out')
  @HttpCode(204)
  async signOut(
    @CurrentAuth() auth: AuthContext,
    @Req() req: Request,
  ): Promise<void> {
    await this.auth.signOut(auth, requestMeta(req));
  }

  @Get('me')
  async me(@CurrentAuth() auth: AuthContext): Promise<MeResponse> {
    return { user: await this.auth.me(auth) };
  }
}
