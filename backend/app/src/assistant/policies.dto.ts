import { IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import type { PolicyCategory, PolicyStatus } from '../generated/prisma/client.js';

export class CreatePolicyDto {
  @IsString() @MinLength(1) @MaxLength(200) title!: string;
  @IsEnum(['SAFETY', 'QUALITY', 'HR', 'FINANCE', 'PROJECT_DELIVERY', 'GENERAL']) category!: PolicyCategory;
  @IsString() @MinLength(1) @MaxLength(20000) body!: string;
  @IsOptional() @IsEnum(['DRAFT', 'PUBLISHED']) status?: PolicyStatus;
}

export class UpdatePolicyDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(200) title?: string;
  @IsOptional() @IsEnum(['SAFETY', 'QUALITY', 'HR', 'FINANCE', 'PROJECT_DELIVERY', 'GENERAL']) category?: PolicyCategory;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(20000) body?: string;
  @IsOptional() @IsEnum(['DRAFT', 'PUBLISHED']) status?: PolicyStatus;
}

export class PolicyListQueryDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(100) search?: string;
  @IsOptional() @IsEnum(['SAFETY', 'QUALITY', 'HR', 'FINANCE', 'PROJECT_DELIVERY', 'GENERAL']) category?: PolicyCategory;
  @IsOptional() @IsEnum(['DRAFT', 'PUBLISHED']) status?: PolicyStatus;
}
