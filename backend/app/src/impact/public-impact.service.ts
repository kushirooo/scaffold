import { Injectable, type OnModuleInit } from '@nestjs/common';
import { apiError } from '../common/api-error.js';
import { publicListingWhere } from '../gallery/gallery-mappers.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PublicFileAccessRegistry } from '../public/public-file-access.registry.js';
import {
  impactInclude,
  publicImpactEntry,
  publicImpactWhere,
} from './impact-mappers.js';

function requirePublicListing<T>(listing: T | null): T {
  if (!listing) throw apiError(404, 'NOT_FOUND', 'The item was not found.');
  return listing;
}

@Injectable()
export class PublicImpactService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly files: PublicFileAccessRegistry,
  ) {}

  onModuleInit() {
    this.files.register('IMPACT_REPORT', {
      impactEntry: { is: publicImpactWhere },
    });
  }

  async get(listingId: string) {
    const listing = requirePublicListing(
      await this.prisma.galleryListing.findFirst({
        where: { id: listingId, ...publicListingWhere },
        select: {
          project: {
            select: {
              impactEntries: {
                where: publicImpactWhere,
                orderBy: [{ occurredOn: 'desc' }, { id: 'asc' }],
                include: impactInclude,
              },
            },
          },
        },
      }),
    );
    const entries = listing.project.impactEntries;
    let beneficiaries: number | null = null;
    let hoursWorked: number | null = null;
    let fundsRaised = new Prisma.Decimal(0);
    let hasFunds = false;
    let lastChangedAt: Date | null = null;
    for (const entry of entries) {
      if (entry.beneficiaries !== null)
        beneficiaries = (beneficiaries ?? 0) + entry.beneficiaries;
      if (entry.hoursWorked !== null)
        hoursWorked = (hoursWorked ?? 0) + entry.hoursWorked;
      if (entry.fundsRaised !== null) {
        hasFunds = true;
        fundsRaised = fundsRaised.plus(entry.fundsRaised);
      }
      if (!lastChangedAt || entry.updatedAt > lastChangedAt)
        lastChangedAt = entry.updatedAt;
    }
    return {
      data: {
        totals: {
          beneficiaries,
          hoursWorked,
          fundsRaised: hasFunds ? fundsRaised.toNumber() : null,
          entryCount: entries.length,
        },
        entries: entries.map(publicImpactEntry),
        lastChangedAt,
      },
    };
  }

  async history(listingId: string) {
    const listing = requirePublicListing(
      await this.prisma.galleryListing.findFirst({
        where: { id: listingId, ...publicListingWhere },
        select: {
          project: {
            select: {
              impactChangeLogs: {
                where: { entry: publicImpactWhere },
                orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
                take: 100,
                select: {
                  createdAt: true,
                  action: true,
                  changes: true,
                  actorRole: true,
                  entry: { select: { title: true } },
                },
              },
            },
          },
        },
      }),
    );
    return {
      data: listing.project.impactChangeLogs.map(
        ({ createdAt, entry, ...log }) => ({
          at: createdAt,
          ...log,
          entryTitle: entry.title,
        }),
      ),
    };
  }
}
