import { Injectable, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { addDays, todayInTimeZone } from '../common/date.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PublicFileAccessRegistry } from '../public/public-file-access.registry.js';
import type { GalleryFilter } from './gallery.dto.js';
import {
  publicCardSelect,
  publicDetailSelect,
  publicListingWhere,
  publicProjectCard,
  publicProjectDetail,
} from './gallery-mappers.js';
import { galleryNotFound } from './gallery.service.js';

@Injectable()
export class PublicGalleryService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly files: PublicFileAccessRegistry,
  ) {}

  onModuleInit() {
    this.files.register('GALLERY_IMAGE', {
      galleryListing: { is: publicListingWhere },
    });
  }

  async list(filter: GalleryFilter = 'all') {
    const where: Prisma.GalleryListingWhereInput = { ...publicListingWhere };
    const orderBy: Prisma.GalleryListingOrderByWithRelationInput[] = [];
    switch (filter) {
      case 'all':
        orderBy.push({ isFeatured: 'desc' });
        break;
      case 'active':
        where.project = {
          isArchived: false,
          status: { in: ['ACTIVE', 'ON_HOLD'] },
        };
        break;
      case 'completed': {
        const today = todayInTimeZone(
          this.config.getOrThrow<string>('APP_TIMEZONE'),
        );
        const cutoff = addDays(today, -730);
        where.project = {
          isArchived: false,
          status: 'COMPLETED',
          endDate: { gte: new Date(`${cutoff}T00:00:00Z`) },
        };
        orderBy.push({ project: { endDate: 'desc' } });
        break;
      }
      case 'featured':
        where.isFeatured = true;
        break;
    }
    orderBy.push({ publishedAt: 'desc' }, { id: 'asc' });
    const rows = await this.prisma.galleryListing.findMany({
      where,
      orderBy,
      take: 100,
      select: publicCardSelect,
    });
    return { data: rows.map(publicProjectCard) };
  }

  async get(id: string) {
    const row = await this.prisma.galleryListing.findFirst({
      where: { id, ...publicListingWhere },
      select: publicDetailSelect,
    });
    if (!row) throw galleryNotFound();
    return { data: publicProjectDetail(row) };
  }
}
