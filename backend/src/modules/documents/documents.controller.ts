import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  analyzeDocumentRequestSchema,
  applyExtractionRequestSchema,
  createUploadRequestSchema,
  reviewExtractionRequestSchema,
  type ApplyExtractionRequest,
  type ApplyExtractionResponse,
  type CreateUploadData,
  type CreateUploadResponse,
  type DocumentDto,
  type DocumentListResponse,
  type DownloadUrlResponse,
  type ExtractionDto,
  type ProfileSuggestions,
  type ReviewExtractionRequest,
} from '@wayfare/shared';
import type { Request } from 'express';
import { z } from 'zod';
import { CurrentAuth, Roles } from '../../common/decorators/auth.decorators.js';
import { UserThrottlerGuard } from '../../common/guards/user-throttler.guard.js';
import { requestMeta } from '../../common/http/request-meta.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthContext } from '../../common/types/auth-context.js';
import { DocumentAnalysisService } from './document-analysis.service.js';
import { DocumentsService } from './documents.service.js';

const idParam = new ZodValidationPipe(z.uuid());
const COMPLETE_PER_MINUTE = 30;

/** The signed-in student's own documents. File bytes go browser → bucket, never through the API. */
@Roles('student')
@Controller('documents')
export class DocumentsController {
  constructor(
    private readonly documents: DocumentsService,
    private readonly analysis: DocumentAnalysisService,
  ) {}

  @Post()
  @HttpCode(201)
  createUpload(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(createUploadRequestSchema))
    body: CreateUploadData,
    @Req() req: Request,
  ): Promise<CreateUploadResponse> {
    return this.documents.createUpload(auth.userId, body, requestMeta(req));
  }

  // Each call downloads and sniffs the upload, so a student gets a bounded number per minute
  // (per user, see UserThrottlerGuard); a 30-document limit never needs more than this.
  @Post(':id/complete')
  @HttpCode(200)
  @UseGuards(UserThrottlerGuard)
  @Throttle({ default: { limit: COMPLETE_PER_MINUTE, ttl: 60_000 } })
  complete(
    @CurrentAuth() auth: AuthContext,
    @Param('id', idParam) id: string,
    @Req() req: Request,
  ): Promise<DocumentDto> {
    return this.documents.completeUpload(auth.userId, id, requestMeta(req));
  }

  @Get()
  async list(@CurrentAuth() auth: AuthContext): Promise<DocumentListResponse> {
    return { documents: await this.documents.list(auth.userId) };
  }

  @Get(':id')
  get(
    @CurrentAuth() auth: AuthContext,
    @Param('id', idParam) id: string,
  ): Promise<DocumentDto> {
    return this.documents.get(auth.userId, id);
  }

  @Get(':id/download-url')
  downloadUrl(
    @CurrentAuth() auth: AuthContext,
    @Param('id', idParam) id: string,
    @Req() req: Request,
  ): Promise<DownloadUrlResponse> {
    return this.documents.downloadUrl(auth.userId, id, requestMeta(req));
  }

  @Delete(':id')
  @HttpCode(204)
  delete(
    @CurrentAuth() auth: AuthContext,
    @Param('id', idParam) id: string,
    @Req() req: Request,
  ): Promise<void> {
    return this.documents.delete(auth.userId, id, requestMeta(req));
  }

  /** Queues the AI reader (T4). 202: the reading arrives later; poll the document's status. */
  @Post(':id/analyze')
  @HttpCode(202)
  async analyze(
    @CurrentAuth() auth: AuthContext,
    @Param('id', idParam) id: string,
    @Body(new ZodValidationPipe(analyzeDocumentRequestSchema)) _body: unknown,
    @Req() req: Request,
  ): Promise<{ document: DocumentDto }> {
    return {
      document: await this.analysis.requestAnalysis(
        auth.userId,
        id,
        requestMeta(req),
      ),
    };
  }

  @Get(':id/extraction')
  extraction(
    @CurrentAuth() auth: AuthContext,
    @Param('id', idParam) id: string,
  ): Promise<ExtractionDto> {
    return this.analysis.getExtraction(auth.userId, id);
  }

  @Patch(':id/extraction')
  reviewExtraction(
    @CurrentAuth() auth: AuthContext,
    @Param('id', idParam) id: string,
    @Body(new ZodValidationPipe(reviewExtractionRequestSchema))
    body: ReviewExtractionRequest,
    @Req() req: Request,
  ): Promise<ExtractionDto> {
    return this.analysis.reviewExtraction(
      auth.userId,
      id,
      body,
      requestMeta(req),
    );
  }

  @Get(':id/extraction/profile-changes')
  profileChanges(
    @CurrentAuth() auth: AuthContext,
    @Param('id', idParam) id: string,
  ): Promise<ProfileSuggestions> {
    return this.analysis.profileChanges(auth.userId, id);
  }

  @Post(':id/extraction/apply')
  @HttpCode(200)
  applyExtraction(
    @CurrentAuth() auth: AuthContext,
    @Param('id', idParam) id: string,
    @Body(new ZodValidationPipe(applyExtractionRequestSchema))
    body: ApplyExtractionRequest,
    @Req() req: Request,
  ): Promise<ApplyExtractionResponse> {
    return this.analysis.applyToProfile(auth.userId, id, body, requestMeta(req));
  }
}
