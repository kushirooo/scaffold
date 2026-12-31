import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { trim } from '../assistant/trim.js';
import { GalleryCategory, ListingStatus } from '../generated/prisma/client.js';

export const INVALID_GALLERY_CATEGORY = 'Select a valid category.';
export const INVALID_GALLERY_FILTER = 'Select a valid filter.';
export const INVALID_COVER_IMAGE =
  "Choose one of this listing's images as the cover.";
export const REASON_REQUIRED = 'Enter a reason.';

const TITLE = 'Enter a title of 1 to 120 characters.';
const SUMMARY = 'Enter a short description of 1 to 200 characters.';
const DESCRIPTION = 'Enter a description of 1 to 3,000 characters.';
const LOCATION = 'Enter a location of 100 characters or fewer.';
const CAPTION = 'Enter a caption of 200 characters or fewer.';
const REASON_LENGTH = 'The reason must be 500 characters or fewer.';
const TIMESTAMP =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/;
const UPDATED_AT = 'Enter the timestamp from the listing you reviewed.';
const FILTERS = ['all', 'active', 'completed', 'featured'] as const;
export type GalleryFilter = (typeof FILTERS)[number];

function RequiredText(max: number, message: string) {
  return applyDecorators(
    Transform(trim),
    IsString({ message }),
    MinLength(1, { message }),
    MaxLength(max, { message }),
  );
}

const IfProvided = () => ValidateIf((_, value: unknown) => value !== undefined);

class GalleryLocationDto {
  @IsOptional()
  @Transform(trim)
  @IsString({ message: LOCATION })
  @MaxLength(100, { message: LOCATION })
  location?: string | null;
}

export class CreateGalleryDto extends GalleryLocationDto {
  @RequiredText(120, TITLE)
  title!: string;

  @RequiredText(200, SUMMARY)
  summary!: string;

  @RequiredText(3000, DESCRIPTION)
  description!: string;

  @Transform(trim)
  @IsEnum(GalleryCategory, { message: INVALID_GALLERY_CATEGORY })
  category!: GalleryCategory;
}

export class UpdateGalleryDto extends GalleryLocationDto {
  @IfProvided()
  @RequiredText(120, TITLE)
  title?: string;

  @IfProvided()
  @RequiredText(200, SUMMARY)
  summary?: string;

  @IfProvided()
  @RequiredText(3000, DESCRIPTION)
  description?: string;

  @IfProvided()
  @Transform(trim)
  @IsEnum(GalleryCategory, { message: INVALID_GALLERY_CATEGORY })
  category?: GalleryCategory;

  @IsOptional()
  @Transform(trim)
  @IsUUID('4', { message: INVALID_COVER_IMAGE })
  coverImageId?: string | null;
}

export class AddGalleryImageDto {
  @IsOptional()
  @Transform(trim)
  @IsString({ message: CAPTION })
  @MaxLength(200, { message: CAPTION })
  caption?: string;
}

export class GalleryQueueDto {
  @IfProvided()
  @Transform(trim)
  @IsEnum(ListingStatus, { message: 'Select a valid status.' })
  status?: ListingStatus;
}

export class PublicGalleryQueryDto {
  @IfProvided()
  @Transform(trim)
  @IsIn([...FILTERS], { message: INVALID_GALLERY_FILTER })
  filter?: GalleryFilter;
}

export class ReviewGalleryDto {
  @Transform(trim)
  @Matches(TIMESTAMP, { message: UPDATED_AT })
  @IsISO8601({ strict: true, strictSeparator: true }, { message: UPDATED_AT })
  expectedUpdatedAt!: string;
}

export class RejectGalleryDto extends ReviewGalleryDto {
  @Transform(trim)
  @IsString({ message: REASON_REQUIRED })
  @MinLength(1, { message: REASON_REQUIRED })
  @MaxLength(500, {
    message: ({ value }) =>
      typeof value === 'string' ? REASON_LENGTH : REASON_REQUIRED,
  })
  reason!: string;
}

export class FeatureGalleryDto {
  @IsBoolean({ message: 'Choose whether to feature this listing.' })
  featured!: boolean;
}

export class RemoveGalleryDto {
  @IfProvided()
  @Transform(trim)
  @IsString({ message: REASON_LENGTH })
  @MaxLength(500, { message: REASON_LENGTH })
  reason?: string;
}
