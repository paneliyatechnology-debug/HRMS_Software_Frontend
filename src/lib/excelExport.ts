import type * as XLSXType from 'xlsx';

/**
 * Exports a 2D array of rows to an .xlsx workbook with auto-fitted column widths
 * and row heights based on the cell contents.
 */
export async function exportAutoFitExcel(
  rows: Array<Array<string | number | boolean | null | undefined>>,
  fileName: string,
  sheetName = 'Sheet1'
): Promise<void> {
  const XLSX = await import('xlsx');
  const normalizedRows = rows.map((row) =>
    row.map((cell) => (cell === null || cell === undefined ? '' : cell))
  );

  const ws = XLSX.utils.aoa_to_sheet(normalizedRows);

  // Auto-calculate column widths from header & data lengths
  const colCount = normalizedRows.reduce((max, r) => Math.max(max, r.length), 0);
  const colWidths: XLSXType.ColInfo[] = [];
  for (let c = 0; c < colCount; c++) {
    let maxLen = 8;
    for (let r = 0; r < normalizedRows.length; r++) {
      const val = String(normalizedRows[r]?.[c] ?? '');
      const longestLine = val
        .split(/\r?\n/)
        .reduce((m, line) => Math.max(m, line.length), 0);
      if (longestLine > maxLen) {
        maxLen = longestLine;
      }
    }
    colWidths.push({ wch: Math.min(maxLen + 4, 60) });
  }
  ws['!cols'] = colWidths;

  // Auto-calculate row heights based on line breaks & wrapped text
  const rowHeights: XLSXType.RowInfo[] = normalizedRows.map((row, rowIdx) => {
    let maxLines = 1;
    row.forEach((cell, colIdx) => {
      const str = String(cell ?? '');
      const colWch = colWidths[colIdx]?.wch || 12;
      const lines = str.split(/\r?\n/).reduce((sum, line) => {
        return sum + Math.max(1, Math.ceil(line.length / Math.max(1, colWch - 2)));
      }, 0);
      if (lines > maxLines) maxLines = lines;
    });
    const baseHeight = rowIdx === 0 ? 24 : 20;
    return { hpt: Math.max(baseHeight, maxLines * 16 + 4) };
  });
  ws['!rows'] = rowHeights;

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31) || 'Sheet1');

  const finalName = fileName.toLowerCase().endsWith('.xlsx')
    ? fileName
    : `${fileName.replace(/\.csv$/i, '')}.xlsx`;

  XLSX.writeFile(wb, finalName);
}
