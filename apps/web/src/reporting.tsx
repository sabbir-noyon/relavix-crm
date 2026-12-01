import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import {
  type OrganizationScope,
  RetryPanel,
  organizationKey,
  useOrganizationRequest,
} from './organization-scope';
import { ReportFilterForm } from './report-filters';
import { ReportSummary } from './report-summary';
import { type ReportFilters, readOverviewReport } from './reporting-api';

function ScopedReport({
  scope,
  filters,
}: {
  scope: OrganizationScope;
  filters: ReportFilters;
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
  if (!report.data) return <p role="status">Loading report…</p>;
  return <ReportSummary report={report.data} />;
}

export function DashboardSummary({ scope }: { scope: OrganizationScope }) {
  return (
    <>
      <p>
        <Link to="/reports">View reports</Link>
      </p>
      <ScopedReport scope={scope} filters={{}} />
    </>
  );
}

export function ReportsPage({ scope }: { scope: OrganizationScope }) {
  const [filters, setFilters] = useState<ReportFilters>({});
  return (
    <>
      <h1>Reports</h1>
      <ReportFilterForm scope={scope} apply={setFilters} />
      <ScopedReport scope={scope} filters={filters} />
    </>
  );
}
