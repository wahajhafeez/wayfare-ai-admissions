import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import {
  educationRecordInputSchema,
  profilePlansInputSchema,
  testScoreInputSchema,
  type EducationRecord,
  type EducationRecordData,
  type ProfilePlansInput,
  type ProfileResponse,
  type TestScore,
  type TestScoreData,
} from '@wayfare/shared';
import { z } from 'zod';
import { CurrentAuth, Roles } from '../../common/decorators/auth.decorators.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthContext } from '../../common/types/auth-context.js';
import { ProfilesService } from './profiles.service.js';

const idParam = new ZodValidationPipe(z.uuid());

/** The signed-in student's own profile. There is no way to address another user's profile here. */
@Roles('student')
@Controller('profiles/me')
export class ProfilesController {
  constructor(private readonly profiles: ProfilesService) {}

  @Get()
  get(@CurrentAuth() auth: AuthContext): Promise<ProfileResponse> {
    return this.profiles.getMine(auth.userId);
  }

  @Put()
  updatePlans(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(profilePlansInputSchema))
    body: ProfilePlansInput,
  ): Promise<ProfileResponse> {
    return this.profiles.updatePlans(auth.userId, body);
  }

  @Post('education-records')
  @HttpCode(201)
  addEducationRecord(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(educationRecordInputSchema))
    body: EducationRecordData,
  ): Promise<EducationRecord> {
    return this.profiles.addEducationRecord(auth.userId, body);
  }

  @Put('education-records/:id')
  updateEducationRecord(
    @CurrentAuth() auth: AuthContext,
    @Param('id', idParam) id: string,
    @Body(new ZodValidationPipe(educationRecordInputSchema))
    body: EducationRecordData,
  ): Promise<EducationRecord> {
    return this.profiles.updateEducationRecord(auth.userId, id, body);
  }

  @Delete('education-records/:id')
  @HttpCode(204)
  deleteEducationRecord(
    @CurrentAuth() auth: AuthContext,
    @Param('id', idParam) id: string,
  ): Promise<void> {
    return this.profiles.deleteEducationRecord(auth.userId, id);
  }

  @Post('test-scores')
  @HttpCode(201)
  addTestScore(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(testScoreInputSchema)) body: TestScoreData,
  ): Promise<TestScore> {
    return this.profiles.addTestScore(auth.userId, body);
  }

  @Put('test-scores/:id')
  updateTestScore(
    @CurrentAuth() auth: AuthContext,
    @Param('id', idParam) id: string,
    @Body(new ZodValidationPipe(testScoreInputSchema)) body: TestScoreData,
  ): Promise<TestScore> {
    return this.profiles.updateTestScore(auth.userId, id, body);
  }

  @Delete('test-scores/:id')
  @HttpCode(204)
  deleteTestScore(
    @CurrentAuth() auth: AuthContext,
    @Param('id', idParam) id: string,
  ): Promise<void> {
    return this.profiles.deleteTestScore(auth.userId, id);
  }
}
