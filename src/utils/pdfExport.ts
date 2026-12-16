import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { PeriodReview, WorkspaceConfig } from '../types/logistics';
import {
  DashboardComputation,
  formatMoneyFull,
  formatMoneyM,
} from './calculations';

type LastAutoTableDoc = jsPDF & { lastAutoTable?: { finalY: number } };

function addHeaderBanner(
  doc: jsPDF,
  title: string,
  subtitle: string
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFillColor(13, 74, 46); // #0D4A2E
  doc.rect(0, 0, pageWidth, 26, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('DAYE BENSA BUSINESS PLC', 14, 10.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(title, 14, 17);

  doc.setFontSize(8.5);
  doc.setTextColor(225, 240, 232);
  doc.text(subtitle, 14, 22.5);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(8.5);
  doc.text(
    `Generated: ${new Date().toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })}`,
    pageWidth - 14,
    11,
    { align: 'right' }
  );

  return 33;
}

export function exportDashboardPdf(params: {
  mode: 'director' | 'manager';
  workspace: WorkspaceConfig;
  computed: DashboardComputation;
  reviews: PeriodReview[];
}): void {
  const { mode, workspace, computed, reviews } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' }) as LastAutoTableDoc;
  const pageWidth = doc.internal.pageSize.getWidth();

  const latestWeek = computed.latestActiveWeek;
  const payWeek = computed.latestPaymentWeek;
  const minuteWeek = computed.latestMinuteWeek;

  const title =
    mode === 'director'
      ? 'Top Management Executive Summary — Coffee Director (Kirubel)'
      : 'Logistics & Documentation — Manager Dashboard Report';
  const subtitle = `${workspace.fiscalYear} · Latest update: ${
    latestWeek ? `Week ${latestWeek.week.weekNo} (${latestWeek.week.meetingDate})` : 'Current Period'
  }`;

  let y = addHeaderBanner(doc, title, subtitle);

  // 6 KPI Cards (2 rows x 3 cols)
  const kpis = [
    {
      label: 'FULL-YEAR PROGRESS',
      value: `${computed.fullYearProgressPct.toFixed(1)}%`,
      sub: `${computed.fullYearActualContainers} / ${computed.annualPlanContainers.toFixed(2)} cont · Need ~${Math.round(computed.neededPerMonth)}/mo`,
      highlight: true,
    },
    {
      label: 'CONTAINERS YTD (COMPLETED)',
      value: `${computed.ytdCompletedActualContainers}`,
      sub: `of ${computed.ytdCompletedPlanContainers.toFixed(2)} planned (${Math.round(computed.ytdContainersPct)}%) · ${computed.ytdContainersStatus || '—'}`,
      highlight: false,
    },
    {
      label: 'SALES YTD (USD)',
      value: formatMoneyM(computed.ytdCompletedActualSales),
      sub: `of ${formatMoneyM(computed.ytdCompletedPlanSales)} YTD plan · Goal ${formatMoneyM(computed.annualPlanSales)}`,
      highlight: false,
    },
    {
      label: `THIS MONTH (${computed.currentMonthRow.plan.shortLabel.toUpperCase()})`,
      value: `${computed.currentMonthRow.actualUsed ?? 0}`,
      sub: `of ${computed.currentMonthRow.plan.planContainers.toFixed(2)} cont · ${computed.currentMonthRow.docsSent ?? 0} docs sent`,
      highlight: false,
    },
    {
      label: 'OVERDUE RECEIVABLES',
      value: payWeek?.overdueTotal ? formatMoneyM(payWeek.overdueTotal) : '$0.00M',
      sub: `Waiting collection: ${payWeek?.waitingTotal ? formatMoneyM(payWeek.waitingTotal) : '$0.00M'}`,
      highlight: false,
    },
    {
      label: 'OPEN ACTIONS & ESCALATIONS',
      value: `${computed.totalOpenActions}`,
      sub: `Open actions · ${minuteWeek?.escalations.filter((e) => e.decision.trim()).length ?? 0} latest escalations`,
      highlight: false,
    },
  ];

  const colGap = 4;
  const marginX = 14;
  const cardW = (pageWidth - marginX * 2 - colGap * 2) / 3;
  const cardH = 22;

  kpis.forEach((k, i) => {
    const row = Math.floor(i / 3);
    const col = i % 3;
    const x = marginX + col * (cardW + colGap);
    const cy = y + row * (cardH + 4);

    if (k.highlight) {
      doc.setFillColor(234, 243, 238);
      doc.setDrawColor(13, 74, 46);
    } else {
      doc.setFillColor(250, 249, 246);
      doc.setDrawColor(229, 221, 211);
    }
    doc.roundedRect(x, cy, cardW, cardH, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(107, 91, 81);
    doc.text(k.label, x + 3, cy + 5.5);

    doc.setFontSize(14);
    doc.setTextColor(59, 35, 20);
    doc.text(k.value, x + 3, cy + 13);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(92, 75, 64);
    const lines = doc.splitTextToSize(k.sub, cardW - 6);
    doc.text(lines.slice(0, 1), x + 3, cy + 18.5);
  });

  y += cardH * 2 + 12;

  // Quarter & Half-Year Roll-Up
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(59, 35, 20);
  doc.text('Quarter & Half-Year Target Roll-Up', 14, y);

  autoTable(doc, {
    startY: y + 3,
    margin: { left: 14, right: 14 },
    styles: { fontSize: 8, cellPadding: 2.2, textColor: [31, 26, 23] },
    headStyles: { fillColor: [243, 239, 234], textColor: [59, 35, 20], fontStyle: 'bold' },
    head: [['Period', 'Plan (cont.)', 'Actual', '% Attained', 'Status', 'Period End']],
    body: computed.periodRollups.map((p) => [
      p.label,
      p.plan.toFixed(2),
      p.actual !== null ? String(p.actual) : '—',
      p.pct !== null ? `${Math.round(p.pct)}%` : '—',
      p.status || '—',
      p.lastMonth,
    ]),
  });

  y = (doc.lastAutoTable?.finalY ?? y + 30) + 8;

  // Month-by-Month Performance
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(59, 35, 20);
  doc.text('Month-by-Month Container & Sales Performance', 14, y);

  autoTable(doc, {
    startY: y + 3,
    margin: { left: 14, right: 14 },
    styles: { fontSize: 7.5, cellPadding: 2, textColor: [31, 26, 23] },
    headStyles: { fillColor: [13, 74, 46], textColor: [255, 255, 255], fontStyle: 'bold' },
    head: [['Month', 'Plan', 'Actual', '%', 'Status', 'Sales Plan', 'Sales Actual', 'Cumul. %']],
    body: [
      ...computed.monthRows.map((r) => [
        r.plan.label,
        r.plan.planContainers.toFixed(2),
        r.actualUsed !== null ? String(r.actualUsed) : '—',
        r.attainedPct !== null ? `${Math.round(r.attainedPct)}%` : '—',
        r.status || '—',
        formatMoneyM(r.plan.planSalesUsd),
        r.salesActual !== null ? formatMoneyM(r.salesActual) : '—',
        r.cumulativePct !== null ? `${Math.round(r.cumulativePct)}%` : '—',
      ]),
      [
        'FULL YEAR',
        computed.annualPlanContainers.toFixed(2),
        String(computed.fullYearActualContainers),
        `${Math.round(computed.fullYearProgressPct)}%`,
        '',
        formatMoneyM(computed.annualPlanSales),
        formatMoneyM(computed.annualActualSales),
        `${Math.round(computed.fullYearProgressPct)}%`,
      ],
    ],
  });

  y = (doc.lastAutoTable?.finalY ?? y + 40) + 8;

  // Escalations & Executive Reviews on next space / page if needed
  const escalations = computed.weekSummaries
    .filter((ws) => ws.week.escalations.some((e) => e.decision.trim() !== ''))
    .reverse()
    .flatMap((ws) =>
      ws.week.escalations
        .filter((e) => e.decision.trim() !== '')
        .map((e) => [
          `Wk ${ws.week.weekNo}`,
          e.decision,
          e.owner || 'Management',
          e.neededBy || '—',
        ])
    )
    .slice(0, 8);

  if (escalations.length > 0) {
    if (y > 235) {
      doc.addPage();
      y = 18;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(59, 35, 20);
    doc.text('Management Escalations & Decisions Needed', 14, y);

    autoTable(doc, {
      startY: y + 3,
      margin: { left: 14, right: 14 },
      styles: { fontSize: 8, cellPadding: 2.2, textColor: [31, 26, 23] },
      headStyles: { fillColor: [243, 239, 234], textColor: [59, 35, 20], fontStyle: 'bold' },
      head: [['Week', 'Decision Needed', 'Owner', 'Needed By']],
      body: escalations,
    });
    y = (doc.lastAutoTable?.finalY ?? y + 30) + 8;
  }

  const activeReviews = [...reviews]
    .sort((a, b) => a.order - b.order)
    .filter((r) => r.summary.trim() !== '');

  if (activeReviews.length > 0) {
    if (y > 230) {
      doc.addPage();
      y = 18;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(59, 35, 20);
    doc.text('Executive Period Reviews Summary', 14, y);

    autoTable(doc, {
      startY: y + 3,
      margin: { left: 14, right: 14 },
      styles: { fontSize: 8, cellPadding: 2.5, textColor: [31, 26, 23] },
      headStyles: { fillColor: [13, 74, 46], textColor: [255, 255, 255], fontStyle: 'bold' },
      head: [['Period', 'Summary & Key Risks', 'Corrective Focus', 'Sign-Off']],
      body: activeReviews.map((r) => [
        `${r.label}\n(${r.periodRange})`,
        [r.summary, r.risks ? `Risk: ${r.risks}` : ''].filter(Boolean).join('\n'),
        r.correctiveActions || '—',
        r.supervisorSignOff || '—',
      ]),
    });
  }

  const dateStr = new Date().toISOString().slice(0, 10);
  const filename =
    mode === 'director'
      ? `daye-bensa-director-executive-report-${dateStr}.pdf`
      : `daye-bensa-manager-dashboard-${dateStr}.pdf`;
  doc.save(filename);
}

export function exportExecutiveReviewsPdf(params: {
  workspace: WorkspaceConfig;
  computed: DashboardComputation;
  reviews: PeriodReview[];
  focusReviewKey?: PeriodReview['reviewKey'];
}): void {
  const { workspace, computed, reviews, focusReviewKey } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' }) as LastAutoTableDoc;

  const targetReviews = [...reviews]
    .sort((a, b) => a.order - b.order)
    .filter((r) => (focusReviewKey ? r.reviewKey === focusReviewKey : true));

  const title = focusReviewKey
    ? `Executive Review Report — ${targetReviews[0]?.label || focusReviewKey}`
    : 'Quarterly & Half-Year Executive Reviews (2026/27)';

  let y = addHeaderBanner(doc, title, `${workspace.name} · ${workspace.fiscalYear}`);

  const rollupMap = new Map(computed.periodRollups.map((p) => [p.key, p]));

  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    styles: { fontSize: 8, cellPadding: 2.2, textColor: [31, 26, 23] },
    headStyles: { fillColor: [243, 239, 234], textColor: [59, 35, 20], fontStyle: 'bold' },
    head: [['Period', 'Plan (cont.)', 'Actual', '% Attained', 'Status', 'Range']],
    body: targetReviews.map((r) => {
      const rp = rollupMap.get(r.reviewKey);
      return [
        r.label,
        rp ? rp.plan.toFixed(2) : '—',
        rp?.actual !== null && rp?.actual !== undefined ? String(rp.actual) : '—',
        rp?.pct !== null && rp?.pct !== undefined ? `${Math.round(rp.pct)}%` : '—',
        rp?.status || '—',
        r.periodRange,
      ];
    }),
  });

  y = (doc.lastAutoTable?.finalY ?? y + 25) + 8;

  for (const r of targetReviews) {
    if (y > 240) {
      doc.addPage();
      y = 18;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(13, 74, 46);
    doc.text(`${r.label} (${r.periodRange})`, 14, y);
    y += 3;

    autoTable(doc, {
      startY: y,
      margin: { left: 14, right: 14 },
      styles: { fontSize: 8, cellPadding: 2.4, textColor: [31, 26, 23] },
      columnStyles: { 0: { cellWidth: 40, fontStyle: 'bold', fillColor: [250, 246, 240] } },
      body: [
        ['Summary', r.summary || 'Not logged yet'],
        ['Highlights', r.highlights || '—'],
        ['Key Risks', r.risks || '—'],
        ['Corrective Actions', r.correctiveActions || '—'],
        ['Supervisor Sign-Off', r.supervisorSignOff || '—'],
        [
          'Latest Pay Snapshot',
          computed.latestPaymentWeek
            ? `Paid ${formatMoneyFull(computed.latestPaymentWeek.paidTotal)} · Overdue ${formatMoneyFull(computed.latestPaymentWeek.overdueTotal)}`
            : '—',
        ],
      ],
    });

    y = (doc.lastAutoTable?.finalY ?? y + 40) + 8;
  }

  const dateStr = new Date().toISOString().slice(0, 10);
  const fileSuffix = focusReviewKey ? focusReviewKey.toLowerCase() : 'all-reviews';
  doc.save(`daye-bensa-${fileSuffix}-executive-report-${dateStr}.pdf`);
}
