import { Link } from 'react-router';
import { leadStatusLabels } from './customer-api';
import { Icon } from './design';
import { formatMoneyAmount } from './money';
import { type OverviewReport } from './reporting-api';

function Metrics({
  values,
}: {
  values: readonly (readonly [string, number])[];
}) {
  return (
    <dl className="insight-breakdown">
      {values.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function SnapshotCards({ report }: { report: OverviewReport }) {
  const metrics = [
    {
      label: 'Active leads',
      value: report.leads.active,
      icon: 'target',
    },
    {
      label: 'Active contacts',
      value: report.contacts.active,
      icon: 'users',
    },
    {
      label: 'Open deals',
      value: report.deals.open,
      icon: 'deals',
    },
    {
      label: 'Open tasks',
      value: report.tasks.open,
      icon: 'tasks',
    },
  ] as const;

  return (
    <dl className="insight-metrics">
      {metrics.map(({ label, value, icon }) => (
        <div className="insight-card insight-metric" key={label}>
          <dt>
            <span className="insight-metric-icon">
              <Icon name={icon} />
            </span>
            {label}
          </dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function StageDistribution({
  stages,
  overview,
}: {
  stages: OverviewReport['deals']['byStage'];
  overview: boolean;
}) {
  const highest = Math.max(1, ...stages.map(({ count }) => count));
  return (
    <section className="insight-card">
      <div className="insight-heading">
        <div>
          <h2>Pipeline distribution</h2>
          <p>Active deals by current stage</p>
        </div>
        {overview && <Link to="/pipeline">Open pipeline</Link>}
      </div>
      {stages.length ? (
        <dl className="insight-stage-bars">
          {stages.map(({ id, name, count, kind }) => (
            <div key={id}>
              <dt>{name}</dt>
              <dd>
                <span className="insight-stage-track" aria-hidden="true">
                  <span
                    className="insight-stage-bar"
                    data-kind={kind.toLowerCase()}
                    style={{ width: `${(count / highest) * 100}%` }}
                  />
                </span>
                <strong>{count}</strong>
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="insight-empty">
          Pipeline stages are available after the pipeline is opened.
        </p>
      )}
    </section>
  );
}

function TaskStatus({
  tasks,
  upcomingThrough,
}: {
  tasks: OverviewReport['tasks'];
  upcomingThrough: string;
}) {
  return (
    <section className="insight-card">
      <div className="insight-heading">
        <div>
          <h2>Task status</h2>
          <p>Due dates in UTC</p>
        </div>
      </div>
      <dl className="insight-urgency">
        <div>
          <dt>
            <span
              className="insight-dot"
              data-tone="warning"
              aria-hidden="true"
            />
            <span>
              Overdue
              <small>Within open tasks</small>
            </span>
          </dt>
          <dd>{tasks.overdue}</dd>
        </div>
        <div>
          <dt>
            <span className="insight-dot" data-tone="info" aria-hidden="true" />
            <span>
              Upcoming
              <small>
                Open tasks due through{' '}
                <time dateTime={upcomingThrough}>{upcomingThrough}</time>
              </small>
            </span>
          </dt>
          <dd>{tasks.upcoming}</dd>
        </div>
        <div>
          <dt>
            <span
              className="insight-dot"
              data-tone="success"
              aria-hidden="true"
            />
            <span>Completed</span>
          </dt>
          <dd>{tasks.done}</dd>
        </div>
      </dl>
    </section>
  );
}

function CurrencyValues({
  values,
}: {
  values: OverviewReport['deals']['byCurrency'];
}) {
  return (
    <section className="insight-card">
      <div className="insight-heading">
        <div>
          <h2>Deal values by currency</h2>
          <p>Current open and won deal values by currency</p>
        </div>
      </div>
      {values.length ? (
        <div
          className="insight-table insight-currency"
          tabIndex={0}
          role="region"
          aria-label="Currency values table"
        >
          <table aria-label="Deal values by currency">
            <thead>
              <tr>
                <th scope="col">Currency</th>
                <th scope="col">Open pipeline value</th>
                <th scope="col">Won deal value</th>
              </tr>
            </thead>
            <tbody>
              {values.map(({ currency, openValue, wonValue }) => (
                <tr key={currency}>
                  <th scope="row">{currency}</th>
                  <td>{formatMoneyAmount(openValue)}</td>
                  <td>{formatMoneyAmount(wonValue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="insight-empty">
          No open or won deal values match these filters.
        </p>
      )}
    </section>
  );
}

function DetailedMetrics({ report }: { report: OverviewReport }) {
  const { leads, contacts, companies, deals, tasks } = report;
  return (
    <div className="insight-details">
      <section className="insight-card">
        <h2>Leads</h2>
        <Metrics
          values={[
            ['Active', leads.active],
            ['Archived', leads.archived],
            ...leads.byStatus.map(
              ({ status, count }) => [leadStatusLabels[status], count] as const,
            ),
          ]}
        />
      </section>
      <section className="insight-card">
        <h2>Contacts</h2>
        <Metrics
          values={[
            ['Active', contacts.active],
            ['Archived', contacts.archived],
          ]}
        />
      </section>
      <section className="insight-card">
        <h2>Companies</h2>
        <Metrics
          values={[
            ['Active', companies.active],
            ['Archived', companies.archived],
          ]}
        />
      </section>
      <section className="insight-card">
        <h2>Deals</h2>
        <Metrics
          values={[
            ['Open', deals.open],
            ['Won', deals.won],
            ['Lost', deals.lost],
            ['Archived', deals.archived],
          ]}
        />
      </section>
      <section className="insight-card">
        <h2>Tasks</h2>
        <Metrics
          values={[
            ['Open', tasks.open],
            ['Done', tasks.done],
            ['Archived', tasks.archived],
            ['Overdue', tasks.overdue],
            ['Upcoming', tasks.upcoming],
            ['Unscheduled', tasks.unscheduled],
          ]}
        />
      </section>
    </div>
  );
}

export function ReportSummary({
  report,
  overview = false,
}: {
  report: OverviewReport;
  overview?: boolean;
}) {
  const { period, deals, tasks } = report;
  return (
    <div className="insight-summary">
      <p className="insight-period">
        Snapshot as of <time dateTime={period.asOf}>{period.asOf}</time> UTC.
        {period.from && (
          <>
            {' '}
            Created from <time dateTime={period.from}>{period.from}</time>{' '}
            (included).
          </>
        )}
        {period.to && (
          <>
            {' '}
            Created before <time dateTime={period.to}>{period.to}</time>{' '}
            (excluded).
          </>
        )}
      </p>
      <SnapshotCards report={report} />
      <div className="insight-overview">
        <StageDistribution stages={deals.byStage} overview={overview} />
        <TaskStatus tasks={tasks} upcomingThrough={period.upcomingThrough} />
      </div>
      <CurrencyValues values={deals.byCurrency} />
      {!overview && <DetailedMetrics report={report} />}
    </div>
  );
}
