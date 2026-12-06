import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { DelaysController } from './delays.controller.js';
import { DelaysService } from './delays.service.js';

@Module({
  imports: [AuthModule, ProjectsModule],
  controllers: [DelaysController],
  providers: [DelaysService],
})
export class DelaysModule {}
