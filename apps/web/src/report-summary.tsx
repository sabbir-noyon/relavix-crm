import { leadStatusLabels } from './customer-api';
import { type OverviewReport } from './reporting-api';

function Metrics({
  values,
}: {
  values: readonly (readonly [string, number])[];
}) {
  return (
    <dl className="report-metrics">
      {values.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ReportSummary({ report }: { report: OverviewReport }) {
  const { period, leads, contacts, companies, deals, tasks } = report;
  return (
    <div className="report-summary">
      <p>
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
      <div className="report-sections">
        <section className="panel">
          <h2>Leads</h2>
          <Metrics
            values={[
              ['Active', leads.active],
              ['Archived', leads.archived],
              ...leads.byStatus.map(
                ({ status, count }) =>
                  [leadStatusLabels[status], count] as const,
              ),
            ]}
          />
        </section>
        <section className="panel">
          <h2>Contacts</h2>
          <Metrics
            values={[
              ['Active', contacts.active],
              ['Archived', contacts.archived],
            ]}
          />
        </section>
        <section className="panel">
          <h2>Companies</h2>
          <Metrics
            values={[
              ['Active', companies.active],
              ['Archived', companies.archived],
            ]}
          />
        </section>
        <section className="panel">
          <h2>Deals</h2>
          <Metrics
            values={[
              ['Open', deals.open],
              ['Won', deals.won],
              ['Lost', deals.lost],
              ['Archived', deals.archived],
            ]}
          />
          <h3>By pipeline stage</h3>
          {deals.byStage.length > 0 ? (
            <Metrics
              values={deals.byStage.map(({ name, count }) => [name, count])}
            />
          ) : (
            <p>Pipeline stages are available after the pipeline is opened.</p>
          )}
        </section>
        <section className="panel">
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
          <p>
            Upcoming covers open tasks through{' '}
            <time dateTime={period.upcomingThrough}>
              {period.upcomingThrough}
            </time>{' '}
            UTC, inclusive.
          </p>
        </section>
        <section className="panel">
          <h2>Deal values by currency</h2>
          {deals.byCurrency.length > 0 ? (
            <div
              className="customer-table"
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
                  {deals.byCurrency.map(({ currency, openValue, wonValue }) => (
                    <tr key={currency}>
                      <th scope="row">{currency}</th>
                      <td>{openValue}</td>
                      <td>{wonValue}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p>No open or won deal values match these filters.</p>
          )}
        </section>
      </div>
    </div>
  );
}
