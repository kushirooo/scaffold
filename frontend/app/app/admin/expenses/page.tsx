'use client';

import { useState } from 'react';
import { AdminApprovalQueue } from '@/components/expenses/admin-approval-queue';
import { ProjectExpensesSection } from '@/components/expenses/project-expenses-section';
import { PageHeader, Segmented, pageContainerClasses } from '@/components/ui';

type Tab = 'queue' | 'general';

const TABS: { value: Tab; label: string }[] = [
  { value: 'queue', label: 'Approval Queue' },
  { value: 'general', label: 'General Expenses' },
];

export default function AdminExpensesPage() {
  const [activeTab, setActiveTab] = useState<Tab>('queue');

  return (
    <main className={pageContainerClasses}>
      <PageHeader
        title="Expenses"
        description="Review project expense submissions and manage company general expenses."
      />

      <Segmented
        label="Expense views"
        value={activeTab}
        onChange={setActiveTab}
        options={TABS}
        className="mb-4"
      />

      {activeTab === 'queue' ? (
        <AdminApprovalQueue />
      ) : (
        <ProjectExpensesSection projectId={null} title="General Expenses" />
      )}
    </main>
  );
}
