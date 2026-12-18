import ExcelJS from 'exceljs';
import {
  ActivityLogItem,
  MonthlyPlan,
  ShipmentRow,
  ShipmentStage,
  WeeklyEntry,
} from '../types/logistics';
import {
  extractShipments,
  formatShortDate,
  isIsoDate,
  SHIPMENT_STAGES,
  todayIso,
  UnifiedShipmentItem,
} from './portalHelpers';

export interface ExportShipmentsExcelOptions {
  shipments: UnifiedShipmentItem[];
  activeFilter: 'all' | ShipmentStage;
  officerFilterLabel?: string;
  searchQuery: string;
  preparedBy?: string;
}

const STAGE_STYLE: Record<
  ShipmentStage,
  { label: string; fill: string; text: string }
> = {
  clue: { label: 'Upcoming', fill: 'FFF1F4F2', text: 'FF4E5D55' },
  loaded: { label: 'Loaded', fill: 'FFE8F3EE', text: 'FF0E6B45' },
  vessel: { label: 'On vessel', fill: 'FFFDF2E2', text: 'FF9A6212' },
  sent: { label: 'Docs sent', fill: 'FFEBF3FD', text: 'FF1558B0' },
  paid: { label: 'Paid', fill: 'FFDDF2E8', text: 'FF0A5236' },
};

function describeWhereItIs(s: UnifiedShipmentItem, today: string): string {
  if (s.stage === 'clue') return `Waiting to load (Wk ${s.weekNo} clue)`;
  if (s.stage === 'loaded') {
    if (isIsoDate(s.vesselPlan)) {
      const late = s.vesselPlan < today ? ' · Vessel date passed' : '';
      return `Loaded · Wk ${s.weekNo} (Vessel planned ${formatShortDate(s.vesselPlan)}${late})`;
    }
    return `Loaded · Wk ${s.weekNo}`;
  }
  if (s.stage === 'vessel') {
    return s.stageDate ? `On vessel (${formatShortDate(s.stageDate)})` : 'On vessel';
  }
  if (s.stage === 'sent') {
    return s.stageDate ? `Docs sent to bank (${formatShortDate(s.stageDate)})` : 'Docs sent to bank';
  }
  return s.stageDate ? `Paid & closed (${formatShortDate(s.stageDate)})` : 'Paid & closed';
}

export async function exportShipmentsExcel({
  shipments,
  activeFilter,
  officerFilterLabel,
  searchQuery,
  preparedBy,
}: ExportShipmentsExcelOptions): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = preparedBy || 'Daye Bensa Business PLC';
  workbook.created = new Date();

  const today = todayIso();
  const filterLabel =
    activeFilter === 'all'
      ? 'All Stages'
      : SHIPMENT_STAGES.find((st) => st.key === activeFilter)?.label || activeFilter;
  const officerNote = officerFilterLabel || 'All Officers';

  const sheet = workbook.addWorksheet('Shipments', {
    views: [{ state: 'frozen', ySplit: 5 }],
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });

  // 1. Title Banner (Row 1)
  sheet.mergeCells('A1:J1');
  const titleCell = sheet.getCell('A1');
  titleCell.value = 'DAYE BENSA BUSINESS PLC — CARGO SHIPMENTS EXPORT';
  titleCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0E6B45' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  sheet.getRow(1).height = 30;

  // 2. Filter & Metadata Bar (Row 2)
  sheet.mergeCells('A2:J2');
  const metaCell = sheet.getCell('A2');
  const searchNote = searchQuery.trim() ? `Search: "${searchQuery.trim()}"` : 'Search: None';
  const generatedLabel = new Date().toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  metaCell.value = `Stage: ${filterLabel}   |   Officer: ${officerNote}   |   ${searchNote}   |   Prepared By: ${
    preparedBy || 'Logistics Team'
  }   |   Exported: ${generatedLabel}`;
  metaCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF0A5236' } };
  metaCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8F3EE' } };
  metaCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  sheet.getRow(2).height = 20;

  // 3. KPI Summary Strip (Row 3)
  const totalContainers = shipments.reduce((acc, s) => acc + (s.containers || 0), 0);
  const countByStage = (stage: ShipmentStage) =>
    shipments.filter((s) => s.stage === stage).length;
  sheet.mergeCells('A3:J3');
  const summaryStrip = sheet.getCell('A3');
  summaryStrip.value = `Shipments Shown: ${shipments.length}   |   Total Containers: ${totalContainers.toLocaleString(
    'en-US',
    { maximumFractionDigits: 2 }
  )}   |   Upcoming: ${countByStage('clue')}   |   Loaded: ${countByStage(
    'loaded'
  )}   |   On Vessel: ${countByStage('vessel')}   |   Docs Sent: ${countByStage(
    'sent'
  )}   |   Paid: ${countByStage('paid')}`;
  summaryStrip.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF15201A' } };
  summaryStrip.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF4F7F5' } };
  summaryStrip.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  summaryStrip.border = { bottom: { style: 'thin', color: { argb: 'FFD5DFDA' } } };
  sheet.getRow(3).height = 20;

  // 4. Spacer Row (Row 4)
  sheet.getRow(4).height = 8;

  // 5. Table Headers (Row 5)
  const headers = [
    'Contract No.',
    'Buyer',
    'Certificate No.',
    'Containers',
    'Stage',
    'Where It Is / Status',
    'Week',
    'Stage / Vessel Date',
    'Handled By',
    'Notes / Remarks',
  ];

  const headerRow = sheet.getRow(5);
  headerRow.height = 24;
  headers.forEach((label, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = label;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0A5236' } };
    cell.alignment = {
      vertical: 'middle',
      horizontal: idx === 3 ? 'right' : idx === 4 || idx === 6 ? 'center' : 'left',
      wrapText: true,
    };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF0A5236' } },
      bottom: { style: 'medium', color: { argb: 'FF0E6B45' } },
      left: { style: 'thin', color: { argb: 'FF138254' } },
      right: { style: 'thin', color: { argb: 'FF138254' } },
    };
  });

  // Enable Excel AutoFilter on Header Row
  sheet.autoFilter = {
    from: { row: 5, column: 1 },
    to: { row: 5, column: headers.length },
  };

  // Track max length per column for auto-fitting
  const colWidths = headers.map((h) => h.length + 4);

  // 6. Data Rows (Row 6+)
  const startRow = 6;
  shipments.forEach((s, i) => {
    const rowIdx = startRow + i;
    const row = sheet.getRow(rowIdx);
    const isEven = i % 2 === 1;
    const baseFill = isEven ? 'FFF8FAF9' : 'FFFFFFFF';
    const stageMeta = STAGE_STYLE[s.stage];
    const vesselLate =
      s.stage === 'loaded' && isIsoDate(s.vesselPlan) && s.vesselPlan < today;
    const dateVal =
      s.stage === 'loaded'
        ? s.vesselPlan
          ? formatShortDate(s.vesselPlan)
          : ''
        : s.stageDate
        ? formatShortDate(s.stageDate)
        : '';

    const values: Array<string | number | null> = [
      s.contractNo,
      s.buyer || '—',
      s.certNo || '—',
      s.containers,
      stageMeta.label,
      describeWhereItIs(s, today),
      `Wk ${s.weekNo}`,
      dateVal || '—',
      s.owner || '—',
      s.remark || '',
    ];

    let maxLines = 1;

    values.forEach((val, colIdx) => {
      const cell = row.getCell(colIdx + 1);
      cell.value = val === null ? '' : val;
      cell.font = {
        name: 'Calibri',
        size: 10,
        bold: colIdx === 0 || colIdx === 3 || colIdx === 4,
        color: { argb: 'FF15201A' },
      };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: baseFill } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: colIdx === 3 ? 'right' : colIdx === 4 || colIdx === 6 ? 'center' : 'left',
        wrapText: colIdx === 1 || colIdx === 5 || colIdx === 9,
      };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE4EAE6' } },
        bottom: { style: 'thin', color: { argb: 'FFE4EAE6' } },
        left: { style: 'thin', color: { argb: 'FFE4EAE6' } },
        right: { style: 'thin', color: { argb: 'FFE4EAE6' } },
      };

      if (colIdx === 3 && typeof val === 'number') {
        cell.numFmt = '#,##0.##';
      }

      if (colIdx === 4) {
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: vesselLate ? 'FFFDECEC' : stageMeta.fill },
        };
        cell.font = {
          name: 'Calibri',
          size: 10,
          bold: true,
          color: { argb: vesselLate ? 'FFB3261E' : stageMeta.text },
        };
      }

      if (colIdx === 5 && vesselLate) {
        cell.font = {
          name: 'Calibri',
          size: 10,
          bold: true,
          color: { argb: 'FFB3261E' },
        };
      }

      const strLen = String(val ?? '').length;
      if (colIdx === 9 && strLen > 40) {
        maxLines = Math.max(maxLines, Math.ceil(strLen / 40));
      }
      colWidths[colIdx] = Math.min(48, Math.max(colWidths[colIdx], strLen + 4));
    });

    row.height = Math.max(20, maxLines * 15);
  });

  // 7. Total Row
  const totalRowIdx = startRow + shipments.length;
  const totalRow = sheet.getRow(totalRowIdx);
  totalRow.height = 24;
  for (let colIdx = 0; colIdx < headers.length; colIdx++) {
    const cell = totalRow.getCell(colIdx + 1);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8F3EE' } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0A5236' } };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF0E6B45' } },
      bottom: { style: 'double', color: { argb: 'FF0E6B45' } },
      left: { style: 'thin', color: { argb: 'FFCBE0D5' } },
      right: { style: 'thin', color: { argb: 'FFCBE0D5' } },
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: colIdx === 3 ? 'right' : 'left',
    };

    if (colIdx === 0) {
      cell.value = `TOTAL (${shipments.length} shipments)`;
    } else if (colIdx === 3) {
      cell.value =
        shipments.length > 0
          ? { formula: `SUM(D${startRow}:D${totalRowIdx - 1})`, result: totalContainers }
          : 0;
      cell.numFmt = '#,##0.##';
    }
  }

  // Apply calculated widths
  const minWidths = [16, 20, 14, 13, 13, 34, 9, 17, 15, 32];
  colWidths.forEach((w, idx) => {
    sheet.getColumn(idx + 1).width = Math.max(minWidths[idx] || 12, w);
  });

  // 8. Second Worksheet: Stage Summary
  const summarySheet = workbook.addWorksheet('Stage Summary');
  summarySheet.mergeCells('A1:D1');
  const sTitle = summarySheet.getCell('A1');
  sTitle.value = 'DAYE BENSA — FILTERED SHIPMENTS BY STAGE';
  sTitle.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
  sTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0E6B45' } };
  sTitle.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  summarySheet.getRow(1).height = 28;

  summarySheet.mergeCells('A2:D2');
  const sSub = summarySheet.getCell('A2');
  sSub.value = `Stage: ${filterLabel}   |   Officer: ${officerNote}   |   ${searchNote}   |   Exported: ${today}`;
  sSub.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF0A5236' } };
  sSub.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8F3EE' } };
  sSub.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  summarySheet.getRow(2).height = 20;

  summarySheet.getRow(3).height = 8;

  const sHeaders = ['Stage', 'Shipments Count', 'Share of Filtered', 'Total Containers'];
  const sHeaderRow = summarySheet.getRow(4);
  sHeaderRow.height = 24;
  sHeaders.forEach((h, idx) => {
    const cell = sHeaderRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0A5236' } };
    cell.alignment = { vertical: 'middle', horizontal: idx === 0 ? 'left' : 'right' };
  });

  SHIPMENT_STAGES.forEach((st, idx) => {
    const row = summarySheet.getRow(5 + idx);
    row.height = 21;
    const rowsForStage = shipments.filter((s) => s.stage === st.key);
    const stageContainers = rowsForStage.reduce((acc, s) => acc + (s.containers || 0), 0);
    const share = shipments.length > 0 ? rowsForStage.length / shipments.length : 0;

    const c1 = row.getCell(1);
    c1.value = st.label;
    c1.font = { name: 'Calibri', size: 10, bold: true, color: { argb: STAGE_STYLE[st.key].text } };
    c1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: STAGE_STYLE[st.key].fill } };

    const c2 = row.getCell(2);
    c2.value = rowsForStage.length;
    c2.numFmt = '#,##0';
    c2.alignment = { vertical: 'middle', horizontal: 'right' };

    const c3 = row.getCell(3);
    c3.value = share;
    c3.numFmt = '0.0%';
    c3.alignment = { vertical: 'middle', horizontal: 'right' };

    const c4 = row.getCell(4);
    c4.value = stageContainers;
    c4.numFmt = '#,##0.##';
    c4.alignment = { vertical: 'middle', horizontal: 'right' };

    [c1, c2, c3, c4].forEach((c) => {
      c.border = {
        top: { style: 'thin', color: { argb: 'FFE4EAE6' } },
        bottom: { style: 'thin', color: { argb: 'FFE4EAE6' } },
        left: { style: 'thin', color: { argb: 'FFE4EAE6' } },
        right: { style: 'thin', color: { argb: 'FFE4EAE6' } },
      };
    });
  });

  const sTotalRow = summarySheet.getRow(5 + SHIPMENT_STAGES.length);
  sTotalRow.height = 23;
  const sTotals = [
    'TOTAL',
    { formula: `SUM(B5:B${4 + SHIPMENT_STAGES.length})`, result: shipments.length },
    { formula: `SUM(C5:C${4 + SHIPMENT_STAGES.length})`, result: shipments.length > 0 ? 1 : 0 },
    { formula: `SUM(D5:D${4 + SHIPMENT_STAGES.length})`, result: totalContainers },
  ];
  sTotals.forEach((val, idx) => {
    const cell = sTotalRow.getCell(idx + 1);
    cell.value = val;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0A5236' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8F3EE' } };
    cell.alignment = { vertical: 'middle', horizontal: idx === 0 ? 'left' : 'right' };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF0E6B45' } },
      bottom: { style: 'double', color: { argb: 'FF0E6B45' } },
    };
    if (idx === 1) cell.numFmt = '#,##0';
    if (idx === 2) cell.numFmt = '0.0%';
    if (idx === 3) cell.numFmt = '#,##0.##';
  });

  summarySheet.getColumn(1).width = 22;
  summarySheet.getColumn(2).width = 18;
  summarySheet.getColumn(3).width = 18;
  summarySheet.getColumn(4).width = 18;

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `dbc-shipments-${activeFilter}-${today}.xlsx`;
  anchor.click();
  URL.revokeObjectURL(url);
}

export async function exportFullHistoryReportExcel(params: {
  weeks: WeeklyEntry[];
  activity: ActivityLogItem[];
  preparedBy?: string;
}): Promise<void> {
  const { weeks, activity, preparedBy } = params;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = preparedBy || 'Daye Bensa Business PLC';
  workbook.created = new Date();

  const today = todayIso();
  const shipments = extractShipments(weeks).sort((a, b) => a.weekNo - b.weekNo);
  const sortedWeeks = [...weeks].sort((a, b) => a.order - b.order);

  // Sheet 1: Shipment History
  const shipSheet = workbook.addWorksheet('Shipment History', {
    views: [{ state: 'frozen', ySplit: 4 }],
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });

  shipSheet.mergeCells('A1:K1');
  const shTitle = shipSheet.getCell('A1');
  shTitle.value = 'DAYE BENSA BUSINESS PLC — COMPLETE SHIPMENT HISTORY REPORT';
  shTitle.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
  shTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0E6B45' } };
  shTitle.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  shipSheet.getRow(1).height = 28;

  shipSheet.mergeCells('A2:K2');
  const shMeta = shipSheet.getCell('A2');
  shMeta.value = `Prepared By: ${preparedBy || 'Logistics Team'}   |   Total Shipments Logged: ${
    shipments.length
  }   |   Activity Events: ${activity.length}   |   Exported: ${today}`;
  shMeta.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF0A5236' } };
  shMeta.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8F3EE' } };
  shMeta.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  shipSheet.getRow(2).height = 20;
  shipSheet.getRow(3).height = 8;

  const shHeaders = [
    'Week',
    'Meeting Date',
    'Contract No.',
    'Buyer',
    'Cert No.',
    'Containers',
    'Current Stage',
    'Stage Date',
    'Vessel Planned',
    'Handled By',
    'Milestones & Notes',
  ];
  const shHeaderRow = shipSheet.getRow(4);
  shHeaderRow.height = 24;
  shHeaders.forEach((h, idx) => {
    const cell = shHeaderRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0A5236' } };
    cell.alignment = { vertical: 'middle', horizontal: idx === 5 ? 'right' : 'left' };
  });

  shipSheet.autoFilter = {
    from: { row: 4, column: 1 },
    to: { row: 4, column: shHeaders.length },
  };

  shipments.forEach((s, i) => {
    const row = shipSheet.getRow(5 + i);
    const milestoneNotes = SHIPMENT_STAGES.map((st) => {
      const m = s.milestones?.[st.key];
      if (!m?.est && !m?.actual) return '';
      return `${st.label}: Est ${m?.est || '—'} / Act ${m?.actual || '—'}`;
    })
      .filter(Boolean)
      .join(' | ');
    const combinedNote = [s.remark, milestoneNotes].filter(Boolean).join(' — ');
    const vals = [
      `Wk ${s.weekNo}`,
      s.meetingDate || '—',
      s.contractNo,
      s.buyer || '—',
      s.certNo || '—',
      s.containers ?? '',
      STAGE_STYLE[s.stage]?.label || s.stage,
      s.stageDate || '—',
      s.vesselPlan || '—',
      s.owner || '—',
      combinedNote || '—',
    ];
    vals.forEach((v, colIdx) => {
      const cell = row.getCell(colIdx + 1);
      cell.value = v;
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF15201A' } };
      if (colIdx === 5 && typeof v === 'number') cell.numFmt = '#,##0.##';
      cell.alignment = {
        vertical: 'middle',
        horizontal: colIdx === 5 ? 'right' : 'left',
        wrapText: colIdx === 10,
      };
      cell.border = {
        bottom: { style: 'thin', color: { argb: 'FFE4EAE6' } },
      };
    });
    row.height = 20;
  });

  [10, 16, 16, 20, 13, 12, 14, 14, 14, 16, 42].forEach((w, i) => {
    shipSheet.getColumn(i + 1).width = w;
  });

  // Sheet 2: Activity Log
  const actSheet = workbook.addWorksheet('Activity Log', {
    views: [{ state: 'frozen', ySplit: 4 }],
  });
  actSheet.mergeCells('A1:D1');
  const aTitle = actSheet.getCell('A1');
  aTitle.value = 'DAYE BENSA BUSINESS PLC — COMPLETE TEAM ACTIVITY LOG';
  aTitle.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
  aTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0E6B45' } };
  aTitle.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  actSheet.getRow(1).height = 28;

  actSheet.mergeCells('A2:D2');
  const aMeta = actSheet.getCell('A2');
  aMeta.value = `Logged Actions: ${activity.length}   |   Exported: ${today}`;
  aMeta.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF0A5236' } };
  aMeta.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8F3EE' } };
  actSheet.getRow(2).height = 20;
  actSheet.getRow(3).height = 8;

  const aHeaders = ['Date', 'Time', 'Officer / Team Member', 'Activity Description'];
  const aHeaderRow = actSheet.getRow(4);
  aHeaderRow.height = 24;
  aHeaders.forEach((h, idx) => {
    const cell = aHeaderRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0A5236' } };
  });

  activity.forEach((item, idx) => {
    const dt = new Date(item.at);
    const row = actSheet.getRow(5 + idx);
    row.getCell(1).value = Number.isNaN(dt.getTime()) ? '—' : dt.toISOString().slice(0, 10);
    row.getCell(2).value = Number.isNaN(dt.getTime())
      ? '—'
      : dt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    row.getCell(3).value = item.who || '—';
    row.getCell(4).value = item.text || '—';
    for (let c = 1; c <= 4; c++) {
      row.getCell(c).font = { name: 'Calibri', size: 10, color: { argb: 'FF15201A' } };
      row.getCell(c).border = { bottom: { style: 'thin', color: { argb: 'FFE4EAE6' } } };
    }
    row.height = 20;
  });

  [14, 10, 22, 58].forEach((w, i) => {
    actSheet.getColumn(i + 1).width = w;
  });

  // Sheet 3: Weekly History Summary
  const wkSheet = workbook.addWorksheet('Weekly Summary', {
    views: [{ state: 'frozen', ySplit: 4 }],
  });
  wkSheet.mergeCells('A1:G1');
  const wTitle = wkSheet.getCell('A1');
  wTitle.value = 'DAYE BENSA BUSINESS PLC — WEEK-BY-WEEK LOGISTICS SNAPSHOT';
  wTitle.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
  wTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0E6B45' } };
  wkSheet.getRow(1).height = 28;
  wkSheet.getRow(3).height = 8;

  const wHeaders = [
    'Week',
    'Range',
    'Meeting Date',
    'Shipments',
    'Containers',
    'B/L Corrections',
    'Open Challenges',
  ];
  const wHeaderRow = wkSheet.getRow(4);
  wHeaderRow.height = 24;
  wHeaders.forEach((h, idx) => {
    const cell = wHeaderRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0A5236' } };
  });

  sortedWeeks.forEach((wk, idx) => {
    const row = wkSheet.getRow(5 + idx);
    const contTotal = wk.shipments.reduce((acc, s) => acc + (s.containers || 0), 0);
    const openCh = wk.challenges.filter((c) => c.challenge.trim() && c.status !== 'Closed').length;
    [
      `Wk ${wk.weekNo}`,
      wk.weekRange,
      wk.meetingDate,
      wk.shipments.length,
      contTotal,
      wk.blCorrectionsRaised ?? wk.docsWaiting.blCorrection.length,
      openCh,
    ].forEach((val, colIdx) => {
      const cell = row.getCell(colIdx + 1);
      cell.value = val;
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF15201A' } };
      cell.border = { bottom: { style: 'thin', color: { argb: 'FFE4EAE6' } } };
    });
    row.height = 20;
  });
  [10, 18, 16, 12, 14, 16, 16].forEach((w, i) => {
    wkSheet.getColumn(i + 1).width = w;
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `dbc-full-activity-history-${today}.xlsx`;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function exportFullHistoryCsv(params: {
  weeks: WeeklyEntry[];
  activity: ActivityLogItem[];
}): void {
  const { weeks, activity } = params;
  const today = todayIso();
  const q = (v: string | number | null | undefined) =>
    `"${String(v ?? '').replace(/"/g, '""')}"`;

  const shipments = extractShipments(weeks).sort((a, b) => a.weekNo - b.weekNo);
  const lines: string[] = [
    ['Section', 'Week / Date', 'Contract / Officer', 'Buyer / Details', 'Cert No.', 'Containers', 'Stage', 'Stage Date', 'Vessel Plan', 'Note'].map(q).join(','),
  ];

  shipments.forEach((s) => {
    lines.push(
      [
        'Shipment',
        `Wk ${s.weekNo} (${s.meetingDate})`,
        s.contractNo,
        s.buyer,
        s.certNo,
        s.containers ?? '',
        STAGE_STYLE[s.stage]?.label || s.stage,
        s.stageDate,
        s.vesselPlan,
        `${s.owner}${s.remark ? ` — ${s.remark}` : ''}`,
      ]
        .map(q)
        .join(',')
    );
  });

  activity.forEach((a) => {
    const dt = new Date(a.at);
    const stamp = Number.isNaN(dt.getTime()) ? '' : dt.toISOString().replace('T', ' ').slice(0, 16);
    lines.push(
      ['Activity', stamp, a.who, a.text, '', '', '', '', '', ''].map(q).join(',')
    );
  });

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `dbc-full-activity-history-${today}.csv`;
  anchor.click();
  URL.revokeObjectURL(url);
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function cellText(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
    return String(val).trim();
  }
  if (val instanceof Date) {
    return val.toISOString().slice(0, 10);
  }
  if (typeof val === 'object') {
    if ('result' in val && val.result !== undefined) return String(val.result).trim();
    if ('text' in val && typeof val.text === 'string') return val.text.trim();
    if ('richText' in val && Array.isArray(val.richText)) {
      return val.richText.map((r) => r.text).join('').trim();
    }
  }
  return '';
}

async function readSpreadsheetRows(file: File): Promise<string[][]> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.csv') || file.type.includes('csv')) {
    const text = await file.text();
    return text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map(splitCsvLine);
  }
  const buffer = await file.arrayBuffer();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) return [];
  const rows: string[][] = [];
  sheet.eachRow((row) => {
    const vals: string[] = [];
    const maxCol = Math.max(row.cellCount, 12);
    for (let c = 1; c <= maxCol; c++) {
      vals.push(cellText(row.getCell(c).value));
    }
    if (vals.some((v) => v !== '')) {
      rows.push(vals);
    }
  });
  return rows;
}

function normalizeStageInput(raw: string, containers: number | null): ShipmentStage {
  const s = raw.trim().toLowerCase();
  if (s.includes('paid') || s.includes('close')) return 'paid';
  if (s.includes('sent') || s.includes('bank')) return 'sent';
  if (s.includes('vessel') || s.includes('ship')) return 'vessel';
  if (s.includes('load') || s.includes('train')) return 'loaded';
  if (s.includes('clue') || s.includes('upcom') || s.includes('wait')) return 'clue';
  return (containers ?? 0) > 0 ? 'loaded' : 'clue';
}

function parseFlexibleNumber(raw: string): number | null {
  const cleaned = raw.replace(/[$,\s]/g, '');
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export interface ImportedShipmentCandidate {
  row: ShipmentRow;
}

export async function parseShipmentsFromExcelFile(file: File): Promise<{
  items: ImportedShipmentCandidate[];
  warnings: string[];
}> {
  const rows = await readSpreadsheetRows(file);
  const warnings: string[] = [];
  if (rows.length < 2) {
    return { items: [], warnings: ['The uploaded file appears empty or has no data rows.'] };
  }

  let headerIdx = rows.findIndex((r) => {
    const joined = r.join(' ').toLowerCase();
    return joined.includes('contract') || (joined.includes('buyer') && joined.includes('container'));
  });
  if (headerIdx < 0) headerIdx = 0;

  const headers = rows[headerIdx].map((h) => h.toLowerCase());
  const colIdx = (needles: string[]) =>
    headers.findIndex((h) => needles.some((n) => h.includes(n)));

  const cContract = colIdx(['contract', 'shipment']);
  const cBuyer = colIdx(['buyer', 'client', 'customer']);
  const cCert = colIdx(['cert', 'ico']);
  const cCont = colIdx(['container', 'qty', 'fcl']);
  const cStage = colIdx(['stage', 'status']);
  const cDate = colIdx(['stage date', 'date']);
  const cVessel = colIdx(['vessel']);
  const cOwner = colIdx(['handled', 'owner', 'officer', 'who']);
  const cNote = colIdx(['note', 'remark']);

  if (cContract < 0) {
    warnings.push('Could not find a "Contract" header column; using first column as contract no.');
  }

  const items: ImportedShipmentCandidate[] = [];
  for (let i = headerIdx + 1; i < rows.length; i++) {
    const r = rows[i];
    const contractVal = (cContract >= 0 ? r[cContract] : r[0]) || '';
    const trimmedContract = contractVal.trim();
    if (!trimmedContract || /^total\b/i.test(trimmedContract)) continue;

    const containers = cCont >= 0 ? parseFlexibleNumber(r[cCont] || '') : null;
    const stageRaw = cStage >= 0 ? r[cStage] || '' : '';
    const stage = normalizeStageInput(stageRaw, containers);
    const stageDate = cDate >= 0 && isIsoDate(r[cDate]) ? r[cDate] : todayIso();
    const vesselPlan = cVessel >= 0 && isIsoDate(r[cVessel]) ? r[cVessel] : '';

    items.push({
      row: {
        contractNo: trimmedContract.slice(0, 120),
        buyer: (cBuyer >= 0 ? r[cBuyer] : r[1] || '').slice(0, 120),
        certNo: (cCert >= 0 ? r[cCert] : '').slice(0, 80),
        containers,
        stage,
        stageDate,
        vesselPlan,
        owner: (cOwner >= 0 && r[cOwner] ? r[cOwner] : 'Rhobot').slice(0, 80),
        remark: (cNote >= 0 ? r[cNote] : '').slice(0, 300),
      },
    });
  }

  return { items, warnings };
}

export interface ImportedMonthlyActualCandidate {
  monthKey: string;
  monthLabel: string;
  actualContainers: number | null;
  actualSalesUsd: number | null;
}

export async function parseMonthlyActualsFromExcelFile(
  file: File,
  months: MonthlyPlan[]
): Promise<{
  matched: ImportedMonthlyActualCandidate[];
  unmatched: string[];
}> {
  const rows = await readSpreadsheetRows(file);
  if (rows.length < 2) return { matched: [], unmatched: [] };

  let headerIdx = rows.findIndex((r) => {
    const joined = r.join(' ').toLowerCase();
    return joined.includes('month') && (joined.includes('actual') || joined.includes('container') || joined.includes('value') || joined.includes('sales'));
  });
  if (headerIdx < 0) headerIdx = 0;

  const headers = rows[headerIdx].map((h) => h.toLowerCase());
  const cMonth = headers.findIndex((h) => h.includes('month'));
  let cActCont = headers.findIndex(
    (h) => h.includes('actual') && (h.includes('cont') || h.includes('fcl') || !h.includes('value') && !h.includes('usd') && !h.includes('sales') && !h.includes('%'))
  );
  if (cActCont < 0) {
    cActCont = headers.findIndex((h) => h.includes('container') && !h.includes('plan'));
  }
  const cActSales = headers.findIndex(
    (h) =>
      (h.includes('actual') && (h.includes('value') || h.includes('usd') || h.includes('sales'))) ||
      h.includes('sales actual')
  );

  const monthLookup = (raw: string): MonthlyPlan | undefined => {
    const norm = raw.trim().toLowerCase();
    if (!norm || norm.startsWith('total')) return undefined;
    return months.find((m) => {
      const sl = m.shortLabel.toLowerCase();
      const lbl = m.label.toLowerCase();
      const monPrefix = sl.slice(0, 3);
      return (
        m.monthKey.toLowerCase() === norm ||
        sl === norm ||
        lbl === norm ||
        norm === monPrefix ||
        norm.startsWith(`${monPrefix} `) ||
        norm.startsWith(`${monPrefix}-`) ||
        (monPrefix === 'apr' && norm === 'april') ||
        (monPrefix === 'jul' && norm === 'july') ||
        (monPrefix === 'jun' && norm === 'june')
      );
    });
  };

  const matched: ImportedMonthlyActualCandidate[] = [];
  const unmatched: string[] = [];

  for (let i = headerIdx + 1; i < rows.length; i++) {
    const r = rows[i];
    const mName = (cMonth >= 0 ? r[cMonth] : r[0]) || '';
    if (!mName.trim() || /^total/i.test(mName.trim())) continue;

    const foundMonth = monthLookup(mName);
    if (!foundMonth) {
      unmatched.push(mName.trim());
      continue;
    }

    const actualContainers = cActCont >= 0 ? parseFlexibleNumber(r[cActCont] || '') : null;
    const actualSalesUsd = cActSales >= 0 ? parseFlexibleNumber(r[cActSales] || '') : null;
    if (actualContainers === null && actualSalesUsd === null) continue;

    matched.push({
      monthKey: foundMonth.monthKey,
      monthLabel: foundMonth.label,
      actualContainers,
      actualSalesUsd,
    });
  }

  return { matched, unmatched };
}
