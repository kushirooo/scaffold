export type DelaySeverityLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export interface DelayIndicators {
  overdueTasksCount: number;
  missedMilestonesCount: number;
  budgetOverrunAmount: number;
  budgetOverrunPercent: number | null;
  hasDelay: boolean;
}

export interface MitigationStrategy {
  id: string;
  title: string;
  description: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
  actionType?: 'SCHEDULE' | 'BUDGET' | 'RESOURCES' | 'SCOPE' | 'OTHER';
}

export interface DelayAnalysis {
  projectId: string;
  projectName: string;
  analyzedAt: string;
  severityLevel: DelaySeverityLevel;
  primaryCause: string;
  plainLanguageSummary: string;
  contributingFactors: string[];
  indicators: DelayIndicators;
  mitigationStrategies: MitigationStrategy[];
  disclaimer?: string;
}