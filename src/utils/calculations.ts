import {
  ComputedMonthRow,
  ComputedPeriodRollup,
  ComputedWeekSummary,
  HealthStatus,
  MonthlyPlan,
  PeriodReview,
  WeeklyEntry,
  WorkspaceConfig,
} from '../types/logistics';

export function getHealthStatus(
  pct: number | null,
  onTrackThreshold: number,
  atRiskThreshold: number,
  isInProgress = false
): HealthStatus {
  if (pct === null) return '';
  if (isInProgress) return 'IN PROGRESS';
  if (pct >= onTrackThreshold) return 'ON TRACK';
  if (pct >= atRiskThreshold) return 'AT RISK';
  return 'BEHIND';
}

export function sumNumbers(values: Array<number | null | undefined>): number | null {
  const valid = values.filter((v): v is number => typeof v === 'number' && !Number.isNaN(v));
  if (valid.length === 0) return null;
  return valid.reduce((acc, v) => acc + v, 0);
}

export function weekHasAnyData(w: WeeklyEntry): boolean {
  const hasShipments = w.shipments.some((s) => (s.containers ?? 0) > 0 || s.contractNo.trim() !== '');
  const hasDocsWaiting =
    w.docsWaiting.icoAnnexQuality.length > 0 ||
    w.docsWaiting.originalBl.length > 0 ||
    w.docsWaiting.blCorrection.length > 0 ||
    w.docsWaiting.draftBl.length > 0;
  const hasDocsToSend = w.docsToSend.some((d) => d.sentDate.trim() !== '' || d.lastWeekPlan.trim() !== '');
  const hasPayments =
    w.paymentsPaid.some((p) => (p.amount ?? 0) > 0) ||
    w.paymentsWaiting.some((p) => (p.amount ?? 0) > 0) ||
    w.paymentsOverdue.some((p) => (p.amount ?? 0) > 0);
  const hasCosts = w.costs.some((c) => (c.amount ?? 0) > 0);
  const hasChallenges = w.challenges.some((c) => c.challenge.trim() !== '');
  return hasShipments || hasDocsWaiting || hasDocsToSend || hasPayments || hasCosts || hasChallenges;
}

export function computeWeekSummary(
  week: WeeklyEntry,
  monthPlan: MonthlyPlan | undefined,
  mondaysInMonth: number,
  onTrackThreshold: number,
  atRiskThreshold: number
): ComputedWeekSummary {
  const planPace = monthPlan && mondaysInMonth > 0 ? monthPlan.planContainers / mondaysInMonth : 0;
  const containersLoaded = sumNumbers(week.shipments.map((s) => s.containers));
  const pctOfPace =
    containersLoaded !== null && planPace > 0 ? (containersLoaded / planPace) * 100 : null;
  const status = getHealthStatus(pctOfPace, onTrackThreshold, atRiskThreshold, false);

  const docsSentItems = week.docsToSend.filter((d) => d.sentDate.trim() !== '');
  const docsSentCount =
    docsSentItems.length > 0 ? docsSentItems.length : weekHasAnyData(week) && week.docsToSend.length > 0 ? 0 : null;

  const totalWaitingDocs =
    week.docsWaiting.icoAnnexQuality.filter(Boolean).length +
    week.docsWaiting.originalBl.filter(Boolean).length +
    week.docsWaiting.blCorrection.filter(Boolean).length +
    week.docsWaiting.draftBl.filter(Boolean).length;
  const docsWaitingCount = totalWaitingDocs > 0 ? totalWaitingDocs : null;

  const paidTotal = sumNumbers(week.paymentsPaid.map((p) => p.amount));
  const waitingTotal = sumNumbers(week.paymentsWaiting.map((p) => p.amount));
  const overdueTotal = sumNumbers(week.paymentsOverdue.map((p) => p.amount));
  const costTotal = sumNumbers(week.costs.map((c) => c.amount));

  const openChallenges = week.challenges.filter((c) => c.challenge.trim() !== '' && c.status === 'Open');
  const openActionsCount = openChallenges.length;
  const overdueActionsCount = openChallenges.filter((c) => c.due.trim() !== '').length;

  const firstChallenge = week.challenges.find((c) => c.challenge.trim() !== '');

  return {
    week,
    monthLabel: monthPlan?.label || week.monthKey,
    planPace,
    containersLoaded,
    pctOfPace,
    status,
    docsSentCount,
    docsWaitingCount,
    blCorrections: week.blCorrectionsRaised,
    paidTotal,
    waitingTotal,
    overdueTotal,
    costTotal,
    openActionsCount,
    overdueActionsCount,
    keyIssue: firstChallenge?.challenge || '',
    keyAction: firstChallenge?.action || '',
  };
}

export interface DashboardComputation {
  monthRows: ComputedMonthRow[];
  weekSummaries: ComputedWeekSummary[];
  periodRollups: ComputedPeriodRollup[];
  currentMonthRow: ComputedMonthRow;
  latestActiveWeek: ComputedWeekSummary | null;
  latestMinuteWeek: WeeklyEntry | null;
  latestPaymentWeek: ComputedWeekSummary | null;
  ytdCompletedPlanContainers: number;
  ytdCompletedActualContainers: number;
  ytdContainersPct: number;
  ytdContainersStatus: HealthStatus;
  annualPlanContainers: number;
  fullYearActualContainers: number;
  fullYearProgressPct: number;
  ytdCompletedPlanSales: number;
  ytdCompletedActualSales: number;
  ytdSalesPct: number;
  ytdSalesStatus: HealthStatus;
  annualPlanSales: number;
  annualActualSales: number;
  annualSalesPct: number;
  totalDocsSentYear: number;
  totalBlCorrectionsYear: number;
  monthsLeftInclCurrent: number;
  neededPerMonth: number;
  totalOpenActions: number;
  totalOverdueActions: number;
}

export function computeDashboard(
  workspace: WorkspaceConfig,
  months: MonthlyPlan[],
  weeks: WeeklyEntry[]
): DashboardComputation {
  const sortedMonths = [...months].sort((a, b) => a.order - b.order);
  const sortedWeeks = [...weeks].sort((a, b) => a.order - b.order);
  const monthMap = new Map(sortedMonths.map((m) => [m.monthKey, m]));

  const mondaysCountByMonth = new Map<string, number>();
  for (const w of sortedWeeks) {
    mondaysCountByMonth.set(w.monthKey, (mondaysCountByMonth.get(w.monthKey) || 0) + 1);
  }

  const weekSummaries = sortedWeeks.map((w) =>
    computeWeekSummary(
      w,
      monthMap.get(w.monthKey),
      mondaysCountByMonth.get(w.monthKey) || 4,
      workspace.onTrackThreshold,
      workspace.atRiskThreshold
    )
  );

  // Determine the latest week with actual logged data
  const activeWeeks = weekSummaries.filter((ws) => weekHasAnyData(ws.week));
  const latestActiveWeek = activeWeeks.length > 0 ? activeWeeks[activeWeeks.length - 1] : null;

  const minuteWeeks = sortedWeeks.filter(
    (w) => w.challenges.some((c) => c.challenge.trim() !== '') || w.escalations.some((e) => e.decision.trim() !== '')
  );
  const latestMinuteWeek = minuteWeeks.length > 0 ? minuteWeeks[minuteWeeks.length - 1] : null;

  const paymentWeeks = weekSummaries.filter(
    (ws) => (ws.paidTotal ?? 0) > 0 || (ws.waitingTotal ?? 0) > 0 || (ws.overdueTotal ?? 0) > 0
  );
  const latestPaymentWeek = paymentWeeks.length > 0 ? paymentWeeks[paymentWeeks.length - 1] : null;

  // Determine current month: month of latestActiveWeek (fallback to Dec 2026)
  const currentMonthKey = latestActiveWeek?.week.monthKey || 'dec-26';
  const currentMonthOrder = monthMap.get(currentMonthKey)?.order || 6;

  let runningCumPlan = 0;
  let runningCumActual = 0;

  const monthRows: ComputedMonthRow[] = sortedMonths.map((m) => {
    const mWeeks = weekSummaries.filter((ws) => ws.week.monthKey === m.monthKey);
    const weeklyContainers = sumNumbers(mWeeks.map((ws) => ws.containersLoaded));
    const actualUsed = m.manualActualContainers !== null ? m.manualActualContainers : weeklyContainers;
    const attainedPct = actualUsed !== null && m.planContainers > 0 ? (actualUsed / m.planContainers) * 100 : null;

    const allWeeksHaveData = mWeeks.length > 0 && mWeeks.every((ws) => ws.containersLoaded !== null);
    const isCurrentInProgress = m.monthKey === currentMonthKey && !allWeeksHaveData && m.manualActualContainers === null;

    const status = getHealthStatus(
      attainedPct,
      workspace.onTrackThreshold,
      workspace.atRiskThreshold,
      isCurrentInProgress
    );

    const salesActual = m.manualActualSalesUsd;
    const salesPct = salesActual !== null && m.planSalesUsd > 0 ? (salesActual / m.planSalesUsd) * 100 : null;
    const salesStatus = getHealthStatus(salesPct, workspace.onTrackThreshold, workspace.atRiskThreshold, false);

    const docsSent = sumNumbers(mWeeks.map((ws) => ws.docsSentCount));
    const blCorrections = sumNumbers(mWeeks.map((ws) => ws.blCorrections));

    runningCumPlan += m.planContainers;
    if (actualUsed !== null) {
      runningCumActual += actualUsed;
    }

    const cumulativeActual = actualUsed !== null ? runningCumActual : null;
    const cumulativePct =
      cumulativeActual !== null && runningCumPlan > 0 ? (cumulativeActual / runningCumPlan) * 100 : null;

    const mondaysCount = mondaysCountByMonth.get(m.monthKey) || 4;
    const weeklyPace = mondaysCount > 0 ? m.planContainers / mondaysCount : 0;

    return {
      plan: m,
      weeklyContainers,
      actualUsed,
      attainedPct,
      status,
      salesActual,
      salesPct,
      salesStatus,
      docsSent,
      blCorrections,
      cumulativePlan: runningCumPlan,
      cumulativeActual,
      cumulativePct,
      mondaysCount,
      weeklyPace,
    };
  });

  const currentMonthRow =
    monthRows.find((r) => r.plan.monthKey === currentMonthKey) || monthRows[5] || monthRows[0];

  const completedMonths = monthRows.filter((r) => r.plan.order < currentMonthOrder);
  const ytdCompletedPlanContainers = completedMonths.reduce((acc, r) => acc + r.plan.planContainers, 0);
  const ytdCompletedActualContainers = completedMonths.reduce((acc, r) => acc + (r.actualUsed || 0), 0);
  const ytdContainersPct =
    ytdCompletedPlanContainers > 0 ? (ytdCompletedActualContainers / ytdCompletedPlanContainers) * 100 : 0;
  const ytdContainersStatus = getHealthStatus(
    ytdContainersPct,
    workspace.onTrackThreshold,
    workspace.atRiskThreshold
  );

  const annualPlanContainers = monthRows.reduce((acc, r) => acc + r.plan.planContainers, 0);
  const fullYearActualContainers = monthRows.reduce((acc, r) => acc + (r.actualUsed || 0), 0);
  const fullYearProgressPct =
    annualPlanContainers > 0 ? (fullYearActualContainers / annualPlanContainers) * 100 : 0;

  const ytdCompletedPlanSales = completedMonths.reduce((acc, r) => acc + r.plan.planSalesUsd, 0);
  const ytdCompletedActualSales = completedMonths.reduce((acc, r) => acc + (r.salesActual || 0), 0);
  const ytdSalesPct = ytdCompletedPlanSales > 0 ? (ytdCompletedActualSales / ytdCompletedPlanSales) * 100 : 0;
  const ytdSalesStatus = getHealthStatus(ytdSalesPct, workspace.onTrackThreshold, workspace.atRiskThreshold);

  const annualPlanSales = monthRows.reduce((acc, r) => acc + r.plan.planSalesUsd, 0);
  const annualActualSales = monthRows.reduce((acc, r) => acc + (r.salesActual || 0), 0);
  const annualSalesPct = annualPlanSales > 0 ? (annualActualSales / annualPlanSales) * 100 : 0;

  const totalDocsSentYear = monthRows.reduce((acc, r) => acc + (r.docsSent || 0), 0);
  const totalBlCorrectionsYear = monthRows.reduce((acc, r) => acc + (r.blCorrections || 0), 0);

  const monthsLeftInclCurrent = Math.max(1, 13 - currentMonthOrder);
  const neededPerMonth = Math.max(0, (annualPlanContainers - ytdCompletedActualContainers) / monthsLeftInclCurrent);

  const totalOpenActions = weekSummaries.reduce((acc, ws) => acc + ws.openActionsCount, 0);
  const totalOverdueActions = weekSummaries.reduce((acc, ws) => acc + ws.overdueActionsCount, 0);

  const makeRollup = (
    key: ComputedPeriodRollup['key'],
    label: string,
    filterFn: (r: ComputedMonthRow) => boolean,
    lastMonth: string
  ): ComputedPeriodRollup => {
    const rows = monthRows.filter(filterFn);
    const plan = rows.reduce((acc, r) => acc + r.plan.planContainers, 0);
    const hasActual = rows.some((r) => r.actualUsed !== null);
    const actual = hasActual ? rows.reduce((acc, r) => acc + (r.actualUsed || 0), 0) : null;
    const pct = actual !== null && plan > 0 ? (actual / plan) * 100 : null;
    const includesCurrentOrFuture = rows.some((r) => r.plan.order >= currentMonthOrder);
    const status = getHealthStatus(
      pct,
      workspace.onTrackThreshold,
      workspace.atRiskThreshold,
      includesCurrentOrFuture && actual !== null
    );
    return { key, label, plan, actual, pct, status, lastMonth };
  };

  const periodRollups: ComputedPeriodRollup[] = [
    makeRollup('Q1', 'Q1 (Jul 08–Sep)', (r) => r.plan.quarter === 'Q1', 'Sep 2026'),
    makeRollup('Q2', 'Q2 (Oct–Dec)', (r) => r.plan.quarter === 'Q2', 'Dec 2026'),
    makeRollup('Q3', 'Q3 (Jan–Mar)', (r) => r.plan.quarter === 'Q3', 'Mar 2027'),
    makeRollup('Q4', 'Q4 (Apr–Jul 08)', (r) => r.plan.quarter === 'Q4', 'Jul 08, 2027'),
    makeRollup('H1', 'H1 (Jul 08–Dec)', (r) => r.plan.half === 'H1', 'Dec 2026'),
    makeRollup('H2', 'H2 (Jan–Jul 08)', (r) => r.plan.half === 'H2', 'Jul 08, 2027'),
    makeRollup('Year', 'Full Year', () => true, 'Jul 08, 2027'),
  ];

  return {
    monthRows,
    weekSummaries,
    periodRollups,
    currentMonthRow,
    latestActiveWeek,
    latestMinuteWeek,
    latestPaymentWeek,
    ytdCompletedPlanContainers,
    ytdCompletedActualContainers,
    ytdContainersPct,
    ytdContainersStatus,
    annualPlanContainers,
    fullYearActualContainers,
    fullYearProgressPct,
    ytdCompletedPlanSales,
    ytdCompletedActualSales,
    ytdSalesPct,
    ytdSalesStatus,
    annualPlanSales,
    annualActualSales,
    annualSalesPct,
    totalDocsSentYear,
    totalBlCorrectionsYear,
    monthsLeftInclCurrent,
    neededPerMonth,
    totalOpenActions,
    totalOverdueActions,
  };
}

export function formatMoneyM(usd: number): string {
  return `$${(usd / 1_000_000).toFixed(2)}M`;
}

export function formatMoneyFull(amount: number | null, prefix = '$'): string {
  if (amount === null) return '—';
  return `${prefix}${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatIntMoney(amount: number | null): string {
  if (amount === null) return '—';
  return `$${Math.round(amount).toLocaleString('en-US')}`;
}

export function exportWeeklyLogCsv(summaries: ComputedWeekSummary[]): void {
  const headers = [
    'Meeting (Mon)',
    'Week',
    'Week Range',
    'Month',
    'Plan Pace / wk',
    'Containers Loaded',
    '% of Pace',
    'Status',
    'Docs Sent',
    'Docs Waiting',
    'B/L Corrections',
    'Paid',
    'Waiting Payment',
    'Overdue',
    'Cost (Birr)',
    'Key Issue',
    'Action',
    'Open Actions',
  ];

  const escapeCsv = (val: string | number | null) => {
    if (val === null || val === undefined) return '';
    const str = String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = summaries.map((s) =>
    [
      s.week.meetingDate,
      s.week.weekNo,
      s.week.weekRange,
      s.monthLabel,
      s.planPace.toFixed(1),
      s.containersLoaded ?? '',
      s.pctOfPace !== null ? `${Math.round(s.pctOfPace)}%` : '',
      s.status,
      s.docsSentCount ?? '',
      s.docsWaitingCount ?? '',
      s.blCorrections ?? '',
      s.paidTotal ?? '',
      s.waitingTotal ?? '',
      s.overdueTotal ?? '',
      s.costTotal ?? '',
      s.keyIssue,
      s.keyAction,
      s.openActionsCount,
    ]
      .map(escapeCsv)
      .join(',')
  );

  const csv = [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `daye-bensa-weekly-log-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportStandaloneHtmlReport(
  workspace: WorkspaceConfig,
  computed: DashboardComputation,
  reviews: PeriodReview[]
): void {
  const monthRowsHtml = computed.monthRows
    .map(
      (r) => `
      <tr>
        <td>${r.plan.label}</td>
        <td class="num">${r.plan.planContainers.toFixed(2)}</td>
        <td class="num">${r.actualUsed ?? '—'}</td>
        <td class="num">${r.attainedPct !== null ? `${Math.round(r.attainedPct)}%` : '—'}</td>
        <td><span class="status ${r.status.toLowerCase().replace(/\s+/g, '-')}">${r.status || '—'}</span></td>
        <td class="num">${formatIntMoney(r.plan.planSalesUsd)}</td>
        <td class="num">${r.salesActual !== null ? formatIntMoney(r.salesActual) : '—'}</td>
        <td class="num">${r.cumulativePct !== null ? `${Math.round(r.cumulativePct)}%` : '—'}</td>
      </tr>`
    )
    .join('');

  const activeWeeksHtml = computed.weekSummaries
    .filter((ws) => weekHasAnyData(ws.week))
    .map(
      (ws) => `
      <tr>
        <td>${ws.week.meetingDate}</td>
        <td class="num">Wk ${ws.week.weekNo}</td>
        <td>${ws.week.weekRange}</td>
        <td class="num">${ws.planPace.toFixed(1)}</td>
        <td class="num">${ws.containersLoaded ?? '—'}</td>
        <td><span class="status ${ws.status.toLowerCase().replace(/\s+/g, '-')}">${ws.status || '—'}</span></td>
        <td class="num">${ws.docsSentCount ?? '—'}</td>
        <td class="num">${ws.docsWaitingCount ?? '—'}</td>
        <td class="num">${ws.paidTotal !== null ? formatMoneyFull(ws.paidTotal, '') : '—'}</td>
        <td class="num">${ws.overdueTotal !== null ? formatMoneyFull(ws.overdueTotal, '') : '—'}</td>
        <td class="num">${ws.costTotal !== null ? formatMoneyFull(ws.costTotal, '') : '—'}</td>
      </tr>`
    )
    .join('');

  const reviewsHtml = reviews
    .filter((r) => r.summary.trim() !== '')
    .map(
      (r) => `
      <div class="card">
        <h3>${r.label} (${r.periodRange})</h3>
        <p><strong>Summary:</strong> ${r.summary}</p>
        ${r.highlights ? `<p><strong>Highlights:</strong> ${r.highlights}</p>` : ''}
        ${r.risks ? `<p><strong>Risks:</strong> ${r.risks}</p>` : ''}
        ${r.correctiveActions ? `<p><strong>Corrective Actions:</strong> ${r.correctiveActions}</p>` : ''}
      </div>`
    )
    .join('');

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${workspace.name} — Offline Report</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #FAF9F6; color: #1F1A17; margin: 0; padding: 32px; line-height: 1.5; }
    .wrap { max-width: 1120px; margin: 0 auto; }
    h1 { color: #0D4A2E; margin: 0 0 4px; font-size: 24px; }
    .sub { color: #6B5B51; font-size: 14px; margin-bottom: 24px; }
    .kpis { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; margin-bottom: 28px; }
    .card { background: #fff; border: 1px solid #E5DDD3; border-radius: 10px; padding: 16px; margin-bottom: 16px; }
    .kpi-title { font-size: 12px; color: #6B5B51; font-weight: 600; text-transform: uppercase; }
    .kpi-val { font-size: 28px; font-weight: 700; color: #3B2314; margin: 6px 0; font-variant-numeric: tabular-nums; }
    table { width: 100%; border-collapse: collapse; background: #fff; border: 1px solid #E5DDD3; margin-bottom: 28px; font-size: 13px; }
    th, td { border-bottom: 1px solid #E5DDD3; padding: 9px 12px; text-align: left; }
    th { background: #F3EFEA; color: #3B2314; font-weight: 600; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .status { font-weight: 600; font-size: 11px; padding: 2px 8px; border-radius: 4px; }
    .on-track { background: #DCFCE7; color: #15803D; }
    .at-risk { background: #FEF3C7; color: #B45309; }
    .behind { background: #FEE2E2; color: #B91C1C; }
    .in-progress { background: #F1F5F9; color: #475569; }
  </style>
</head>
<body>
  <div class="wrap">
    <h1>${workspace.name}</h1>
    <div class="sub">Fiscal Year ${workspace.fiscalYear} · Exported ${new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}</div>
    <div class="kpis">
      <div class="card">
        <div class="kpi-title">Containers Year-to-Date</div>
        <div class="kpi-val">${computed.ytdCompletedActualContainers} / ${computed.ytdCompletedPlanContainers.toFixed(2)}</div>
        <div>${Math.round(computed.ytdContainersPct)}% attained · ${computed.ytdContainersStatus}</div>
      </div>
      <div class="card">
        <div class="kpi-title">Full-Year Progress</div>
        <div class="kpi-val">${computed.fullYearProgressPct.toFixed(1)}%</div>
        <div>${computed.fullYearActualContainers} of ${computed.annualPlanContainers.toFixed(2)} containers · Need ≈${Math.round(computed.neededPerMonth)}/mo</div>
      </div>
      <div class="card">
        <div class="kpi-title">Sales Year-to-Date</div>
        <div class="kpi-val">${formatMoneyM(computed.ytdCompletedActualSales)}</div>
        <div>of ${formatMoneyM(computed.ytdCompletedPlanSales)} planned (${Math.round(computed.ytdSalesPct)}%)</div>
      </div>
    </div>
    <h2>Month by Month</h2>
    <table>
      <thead><tr><th>Month</th><th class="num">Plan</th><th class="num">Actual</th><th class="num">%</th><th>Status</th><th class="num">Sales Plan</th><th class="num">Sales Actual</th><th class="num">Cumul. %</th></tr></thead>
      <tbody>${monthRowsHtml}</tbody>
    </table>
    <h2>Active Weekly Logs</h2>
    <table>
      <thead><tr><th>Meeting</th><th class="num">Week</th><th>Range</th><th class="num">Pace</th><th class="num">Loaded</th><th>Status</th><th class="num">Sent</th><th class="num">Waiting</th><th class="num">Paid</th><th class="num">Overdue</th><th class="num">Cost (Birr)</th></tr></thead>
      <tbody>${activeWeeksHtml}</tbody>
    </table>
    <h2>Executive Reviews</h2>
    ${reviewsHtml || '<p>No period review narratives logged yet.</p>'}
  </div>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `daye-bensa-logistics-report-${new Date().toISOString().slice(0, 10)}.html`;
  a.click();
  URL.revokeObjectURL(url);
}
