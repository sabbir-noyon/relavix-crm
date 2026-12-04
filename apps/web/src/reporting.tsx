import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { PageHeader } from './design';
import {
  type OrganizationScope,
  RetryPanel,
  organizationKey,
  useOrganizationRequest,
} from './organization-scope';
import { ReportFilterForm } from './report-filters';
import { ReportSummary } from './report-summary';
import { type ReportFilters, readOverviewReport } from './reporting-api';
import './insights.css';

function ScopedReport({
  scope,
  filters,
  overview = false,
}: {
  scope: OrganizationScope;
  filters: ReportFilters;
  overview?: boolean;
}) {
  const request = useOrganizationRequest();
  const report = useQuery({
    queryKey: [...organizationKey(scope, 'reports-overview'), filters],
    queryFn: ({ signal }) =>
      request(() =>
        readOverviewReport(scope.membership.organizationId, filters, signal),
      ),
    networkMode: 'always',
    retry: false,
    gcTime: 0,
  });
  if (report.isError)
    return (
      <RetryPanel
        message="Could not load the report."
        retry={() => void report.refetch()}
      />
    );
  if (!report.data)
    return (
      <div className="ui-state" role="status">
        Loading report…
      </div>
    );
  return <ReportSummary report={report.data} overview={overview} />;
}

export function DashboardSummary({ scope }: { scope: OrganizationScope }) {
  return <ScopedReport scope={scope} filters={{}} overview />;
}

export function ReportsPage({ scope }: { scope: OrganizationScope }) {
  const [filters, setFilters] = useState<ReportFilters>({});
  return (
    <>
      <PageHeader
        title="Reports"
        description="Review customer, pipeline and task metrics."
      />
      <ReportFilterForm scope={scope} apply={setFilters} />
      <ScopedReport scope={scope} filters={filters} />
    </>
  );
}
