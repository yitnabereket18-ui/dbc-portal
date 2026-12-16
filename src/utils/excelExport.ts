import ExcelJS from 'exceljs';
import { ShipmentStage } from '../types/logistics';
import {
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
