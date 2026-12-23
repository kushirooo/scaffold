import { Module } from '@nestjs/common';
import { AttachmentsModule } from '../attachments/attachments.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { ExpensesController } from './expenses.controller.js';
import { ExpensesService } from './expenses.service.js';
import { ProjectExpensesController } from './project-expenses.controller.js';

/** US08 expenses. `AttachmentsModule` is used by the receipt routes. */
@Module({
  imports: [AuthModule, ProjectsModule, AttachmentsModule],
  controllers: [ProjectExpensesController, ExpensesController],
  providers: [ExpensesService],
  exports: [ExpensesService],
})
export class ExpensesModule {}
