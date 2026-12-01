import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { ReportSummary } from './report-summary';
import { readCreationRange } from './reporting-range';

test('renders money strings independently for each currency and preserves zero counts', () => {
  const html = renderToStaticMarkup(
    <ReportSummary
      report={{
        period: {
          from: null,
          to: null,
          asOf: '2026-12-01',
          upcomingThrough: '2026-12-08',
        },
        leads: {
          active: 0,
          archived: 1,
          byStatus: [{ status: 'NEW', count: 0 }],
        },
        contacts: { active: 0, archived: 0 },
        companies: { active: 0, archived: 0 },
        tasks: {
          open: 0,
          done: 0,
          archived: 0,
          overdue: 0,
          upcoming: 0,
          unscheduled: 0,
        },
        deals: {
          open: 2,
          won: 0,
          lost: 0,
          archived: 0,
          byStage: [],
          byCurrency: [
            { currency: 'USD', openValue: '999999999999.99', wonValue: '0.00' },
            { currency: 'JPY', openValue: '123.00', wonValue: '0.00' },
          ],
        },
      }}
    />,
  );
  expect(html).toContain('<dt>New</dt><dd>0</dd>');
  expect(html).toContain(
    '<th scope="row">USD</th><td>999999999999.99</td><td>0.00</td>',
  );
  expect(html).toContain(
    '<th scope="row">JPY</th><td>123.00</td><td>0.00</td>',
  );
  expect(html).toContain('<time dateTime="2026-12-08">2026-12-08</time>');
});

test('requires a nonempty date cohort when both bounds are supplied', () => {
  const values = new FormData();
  values.set('from', '2026-12-01');
  expect(readCreationRange(values)).toEqual({ from: '2026-12-01' });
  values.set('to', '2026-12-01');
  expect(readCreationRange(values)).toBeNull();
  values.set('to', '2026-12-02');
  expect(readCreationRange(values)).toEqual({
    from: '2026-12-01',
    to: '2026-12-02',
  });
});
