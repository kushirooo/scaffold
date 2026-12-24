'use client';

import { useState } from 'react';
import { AdminApprovalQueue } from '@/components/expenses/admin-approval-queue';
import { ProjectExpensesSection } from '@/components/expenses/project-expenses-section';

type Tab = 'queue' | 'general';

export default function AdminExpensesPage() {
  const [activeTab, setActiveTab] = useState<Tab>('queue');

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">
          Expenses Management
        </h1>
        <p className="mt-1 text-sm text-gray-600">
          Review project expense submissions and manage company general
          expenses.
        </p>
      </div>

      <div className="flex gap-2 border-b border-gray-200">
        <button
          type="button"
          onClick={() => setActiveTab('queue')}
          className={`border-b-2 px-4 py-2 text-sm font-medium ${
            activeTab === 'queue'
              ? 'border-brand-navy text-brand-navy'
              : 'border-transparent text-gray-500 hover:text-gray-700'
          }`}
        >
          Approval Queue
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('general')}
          className={`border-b-2 px-4 py-2 text-sm font-medium ${
            activeTab === 'general'
              ? 'border-brand-navy text-brand-navy'
              : 'border-transparent text-gray-500 hover:text-gray-700'
          }`}
        >
          General Expenses
        </button>
      </div>

      {activeTab === 'queue' ? (
        <AdminApprovalQueue />
      ) : (
        <ProjectExpensesSection projectId={null} title="General Expenses" />
      )}
    </div>
  );
}
