/**
 * Client-side report exporters (PDF via jsPDF/autotable, Excel via ExcelJS).
 * Libraries are lazy-loaded so they don't bloat the initial bundle.
 */
export interface ExportColumn<T> {
  header: string;
  value: (row: T) => string | number | null | undefined;
  width?: number;
}

export interface ExportSpec<T> {
  title: string;
  subtitle?: string;
  fileName: string;
  summary?: { label: string; value: string | number }[];
  columns: ExportColumn<T>[];
  rows: T[];
}

const download = (blob: Blob, name: string) => {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export async function exportPdf<T>(spec: ExportSpec<T>) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const width = doc.internal.pageSize.getWidth();

  doc.setFillColor(79, 70, 229);
  doc.rect(0, 0, width, 64, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text(spec.title, 32, 30);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(spec.subtitle ?? 'Data Reconciliation & Validation Framework', 32, 48);
  doc.text(`Generated ${new Date().toLocaleString()}`, width - 32, 48, { align: 'right' });

  let y = 92;
  if (spec.summary?.length) {
    const boxW = (width - 64 - (spec.summary.length - 1) * 10) / spec.summary.length;
    spec.summary.forEach((s, i) => {
      const x = 32 + i * (boxW + 10);
      doc.setFillColor(243, 244, 255);
      doc.roundedRect(x, y - 16, boxW, 46, 6, 6, 'F');
      doc.setTextColor(100, 116, 139);
      doc.setFontSize(8);
      doc.text(s.label.toUpperCase(), x + 10, y);
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(14);
      doc.setFont('helvetica', 'bold');
      doc.text(String(s.value), x + 10, y + 20);
      doc.setFont('helvetica', 'normal');
    });
    y += 50;
  }

  autoTable(doc, {
    startY: y,
    head: [spec.columns.map((c) => c.header)],
    body: spec.rows.map((r) => spec.columns.map((c) => String(c.value(r) ?? ''))),
    styles: { fontSize: 8, cellPadding: 5, textColor: [30, 41, 59] },
    headStyles: { fillColor: [30, 27, 75], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { left: 32, right: 32 },
    didDrawPage: () => {
      const h = doc.internal.pageSize.getHeight();
      doc.setFontSize(8);
      doc.setTextColor(148, 163, 184);
      doc.text(`DRVF · Confidential · Page ${doc.getNumberOfPages()}`, width / 2, h - 16, { align: 'center' });
    },
  });

  doc.save(`${spec.fileName}.pdf`);
}

export async function exportExcel<T>(spec: ExportSpec<T>) {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  wb.creator = 'DRVF';
  wb.created = new Date();

  if (spec.summary?.length) {
    const s = wb.addWorksheet('Summary');
    s.addRow([spec.title]).font = { bold: true, size: 16, color: { argb: 'FF4F46E5' } };
    s.addRow([spec.subtitle ?? '']);
    s.addRow([`Generated ${new Date().toLocaleString()}`]).font = { italic: true, color: { argb: 'FF64748B' } };
    s.addRow([]);
    spec.summary.forEach((m) => {
      const r = s.addRow([m.label, m.value]);
      r.getCell(1).font = { bold: true };
    });
    s.getColumn(1).width = 32;
    s.getColumn(2).width = 22;
  }

  const ws = wb.addWorksheet('Data', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = spec.columns.map((c) => ({ header: c.header, width: c.width ?? Math.max(12, c.header.length + 4) }));
  spec.rows.forEach((r) => ws.addRow(spec.columns.map((c) => c.value(r) ?? '')));
  const header = ws.getRow(1);
  header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF312E81' } };
  header.alignment = { vertical: 'middle' };
  header.height = 22;
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: spec.columns.length } };

  const buffer = await wb.xlsx.writeBuffer();
  download(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${spec.fileName}.xlsx`);
}

/** Parses an uploaded CSV/XLSX file into row objects (header row = keys). */
export async function parseSpreadsheet(file: File): Promise<Record<string, unknown>[]> {
  if (/\.csv$/i.test(file.name)) return parseCsv(await file.text());
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const ws = wb.worksheets[0];
  if (!ws) return [];
  const headers: string[] = [];
  ws.getRow(1).eachCell((cell, col) => { headers[col] = String(cell.value ?? `column_${col}`).trim(); });
  const rows: Record<string, unknown>[] = [];
  ws.eachRow((row, idx) => {
    if (idx === 1) return;
    const obj: Record<string, unknown> = {};
    headers.forEach((h, col) => {
      if (!h) return;
      const v = row.getCell(col).value;
      obj[h] = v instanceof Date ? v.toISOString().slice(0, 10) : v && typeof v === 'object' && 'result' in v ? (v as { result: unknown }).result : v ?? null;
    });
    rows.push(obj);
  });
  return rows;
}

export function parseCsv(text: string): Record<string, unknown>[] {
  const records: string[][] = [];
  let field = '';
  let row: string[] = [];
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); records.push(row); row = []; field = '';
    } else field += c;
  }
  if (field || row.length) { row.push(field); records.push(row); }
  const [header, ...body] = records.filter((r) => r.some((v) => v.trim() !== ''));
  if (!header) return [];
  return body.map((r) =>
    Object.fromEntries(header.map((h, i) => {
      const raw = r[i]?.trim() ?? '';
      const num = raw !== '' && !Number.isNaN(Number(raw)) ? Number(raw) : null;
      return [h.trim(), raw === '' ? null : num ?? raw];
    })),
  );
}
