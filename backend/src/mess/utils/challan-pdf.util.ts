export interface ChallanLateFineStage {
  stage: number;
  daysAfterDueDate: number;
  percentage: number;
  applicableFromDate: string;
}

export interface NustChallanPdfData {
  challanNumber: string;
  oneBillReference: string;
  billingMonth: string;
  issueDate: string;
  dueDate: string;
  studentName: string;
  cmsId: string;
  guardianName: string;
  school: string;
  department: string;
  hostelName: string;
  hostelCode: string;
  roomNumber: string | null;
  monthlyRatePkr: string;
  eligibleMessOffDays: number;
  messOffDeductionPkr: string;
  baseMessAmountPkr: string;
  refundableSecurityPkr: string;
  adjustmentsTotalPkr: string;
  lateFineAppliedPkr: string;
  currentTotalPayablePkr: string;
  lateFineStages: ChallanLateFineStage[];
  status: string;
}

function toAsciiSafe(input: string): string {
  return String(input ?? '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^\x20-\x7E]/g, ' ')
    .trim();
}

function escapePdfText(input: string): string {
  return toAsciiSafe(input)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function truncateText(input: string, maxChars: number): string {
  const safe = toAsciiSafe(input);
  if (safe.length <= maxChars) {
    return safe;
  }
  return `${safe.slice(0, Math.max(0, maxChars - 3))}...`;
}

function drawText(
  ops: string[],
  x: number,
  y: number,
  text: string,
  font: 'F1' | 'F2' = 'F1',
  size = 7.5,
): void {
  ops.push(
    `BT /${font} ${size.toFixed(1)} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td (${escapePdfText(text)}) Tj ET`,
  );
}

function drawLine(
  ops: string[],
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  width = 0.5,
  dashed = false,
): void {
  ops.push('q');
  ops.push(`${width.toFixed(2)} w`);
  if (dashed) {
    ops.push('[4 4] 0 d');
  }
  ops.push(`${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`);
  ops.push('Q');
}

function drawRect(
  ops: string[],
  x: number,
  y: number,
  w: number,
  h: number,
  width = 0.8,
): void {
  ops.push(`q ${width.toFixed(2)} w ${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re S Q`);
}

function drawKeyValueRow(
  ops: string[],
  x: number,
  colWidth: number,
  y: number,
  label: string,
  value: string,
  bold = false,
  fontSize = 7.4,
): void {
  const padding = 8;
  drawText(ops, x + padding, y, label, bold ? 'F2' : 'F1', fontSize);
  const valSafe = toAsciiSafe(value);
  // Estimate right alignment width (~4.1 pt per char at 7.4pt Helvetica)
  const approxWidth = valSafe.length * (fontSize * 0.55);
  const valX = Math.max(x + 125, x + colWidth - padding - approxWidth);
  drawText(ops, valX, y, valSafe, bold ? 'F2' : 'F1', fontSize);
}

export function generateNustChallanPdfBuffer(data: NustChallanPdfData): Buffer {
  const pageWidth = 842;
  const pageHeight = 595;
  const margin = 16;
  const colWidth = 258;
  const colGap = 18;
  const boxTop = pageHeight - margin;
  const boxBottom = margin;
  const boxHeight = boxTop - boxBottom;

  const ops: string[] = [];
  const copies = ['BANK COPY', 'OFFICE COPY', 'STUDENT COPY'];

  // Dashed vertical cut lines between copies
  const cutX1 = margin + colWidth + colGap / 2;
  const cutX2 = margin + colWidth * 2 + colGap * 1.5;
  drawLine(ops, cutX1, 10, cutX1, pageHeight - 10, 0.6, true);
  drawLine(ops, cutX2, 10, cutX2, pageHeight - 10, 0.6, true);

  copies.forEach((copyTitle, idx) => {
    const x = margin + idx * (colWidth + colGap);
    const pad = 8;

    // Outer frame
    drawRect(ops, x, boxBottom, colWidth, boxHeight, 0.9);

    // Header banner
    let y = boxTop - 16;
    drawText(
      ops,
      x + pad,
      y,
      'NUST HOSTEL MANAGEMENT SYSTEM - MESS FEE CHALLAN',
      'F2',
      7.4,
    );
    y -= 13;
    drawText(ops, x + pad, y, copyTitle, 'F2', 8.5);
    drawText(
      ops,
      x + colWidth - 92,
      y,
      `STATUS: ${truncateText(data.status, 19)}`,
      'F2',
      7.2,
    );
    y -= 7;
    drawLine(ops, x, y, x + colWidth, y, 0.8);

    // Payment channels & references
    y -= 13;
    drawKeyValueRow(ops, x, colWidth, y, 'Challan No:', data.challanNumber, true);
    y -= 12;
    drawKeyValueRow(
      ops,
      x,
      colWidth,
      y,
      '1BILL Reference:',
      data.oneBillReference,
      true,
    );
    y -= 12;
    drawKeyValueRow(
      ops,
      x,
      colWidth,
      y,
      'Payment Channels:',
      'Askari Bank / 1BILL',
      false,
    );
    y -= 12;
    drawKeyValueRow(ops, x, colWidth, y, 'Billing Month:', data.billingMonth, true);
    y -= 12;
    drawKeyValueRow(ops, x, colWidth, y, 'Issue Date:', data.issueDate, false);
    y -= 12;
    drawKeyValueRow(ops, x, colWidth, y, 'Due Date:', data.dueDate, true);

    y -= 8;
    drawLine(ops, x + pad, y, x + colWidth - pad, y, 0.5);

    // Student & Hostel details
    y -= 13;
    drawText(ops, x + pad, y, 'STUDENT & RESIDENCY DETAILS', 'F2', 7.3);
    y -= 12;
    drawKeyValueRow(
      ops,
      x,
      colWidth,
      y,
      'Student Name:',
      truncateText(data.studentName, 24),
      true,
    );
    y -= 12;
    drawKeyValueRow(ops, x, colWidth, y, 'CMS ID:', data.cmsId, false);
    y -= 12;
    drawKeyValueRow(
      ops,
      x,
      colWidth,
      y,
      'Father/Guardian:',
      truncateText(data.guardianName, 22),
      false,
    );
    y -= 12;
    drawKeyValueRow(
      ops,
      x,
      colWidth,
      y,
      'School / Dept:',
      truncateText(`${data.school} / ${data.department}`, 24),
      false,
    );
    y -= 12;
    drawKeyValueRow(
      ops,
      x,
      colWidth,
      y,
      'Hostel / Room:',
      truncateText(
        `${data.hostelName} (${data.hostelCode}) / ${data.roomNumber ?? 'Unassigned'}`,
        24,
      ),
      false,
    );

    y -= 8;
    drawLine(ops, x + pad, y, x + colWidth - pad, y, 0.5);

    // Fee Breakdown
    y -= 13;
    drawText(ops, x + pad, y, 'FEE BREAKDOWN (PKR)', 'F2', 7.3);
    y -= 12;
    drawKeyValueRow(
      ops,
      x,
      colWidth,
      y,
      'Monthly Mess Rate:',
      `PKR ${data.monthlyRatePkr}`,
      false,
    );
    y -= 12;
    drawKeyValueRow(
      ops,
      x,
      colWidth,
      y,
      `Mess-Off Deduction (${data.eligibleMessOffDays} days):`,
      `- PKR ${data.messOffDeductionPkr}`,
      false,
    );
    y -= 12;
    drawKeyValueRow(
      ops,
      x,
      colWidth,
      y,
      'Base Mess Bill:',
      `PKR ${data.baseMessAmountPkr}`,
      true,
    );
    y -= 12;
    drawKeyValueRow(
      ops,
      x,
      colWidth,
      y,
      'Refundable Security:',
      `PKR ${data.refundableSecurityPkr}`,
      false,
    );
    y -= 12;
    drawKeyValueRow(
      ops,
      x,
      colWidth,
      y,
      'Adjustments:',
      `PKR ${data.adjustmentsTotalPkr}`,
      false,
    );
    y -= 12;
    drawKeyValueRow(
      ops,
      x,
      colWidth,
      y,
      'Applicable Late Fine:',
      `PKR ${data.lateFineAppliedPkr}`,
      false,
    );

    y -= 7;
    drawLine(ops, x + pad, y, x + colWidth - pad, y, 0.9);
    y -= 14;
    drawKeyValueRow(
      ops,
      x,
      colWidth,
      y,
      'GRAND TOTAL PAYABLE (PKR):',
      data.currentTotalPayablePkr,
      true,
      7.8,
    );
    y -= 7;
    drawLine(ops, x + pad, y, x + colWidth - pad, y, 0.9);

    // Late Fine Schedule
    y -= 14;
    drawText(ops, x + pad, y, 'LATE PAYMENT FINE SCHEDULE', 'F2', 7.2);
    const stages = [...data.lateFineStages].sort((a, b) => a.stage - b.stage);
    for (const s of stages.slice(0, 4)) {
      y -= 11;
      drawText(
        ops,
        x + pad,
        y,
        `Stage ${s.stage} (${s.percentage}%): From ${s.applicableFromDate} (+${s.daysAfterDueDate}d)`,
        'F1',
        6.9,
      );
    }

    // Notice & Signature footer
    y = boxBottom + 44;
    drawLine(ops, x + pad, y + 12, x + colWidth - pad, y + 12, 0.5);
    drawText(
      ops,
      x + pad,
      y,
      'Full payment only - partial payments not accepted.',
      'F2',
      7.0,
    );
    drawText(
      ops,
      x + pad,
      y - 12,
      'Payable at Askari Bank branches or via 1BILL.',
      'F1',
      6.8,
    );
    drawText(
      ops,
      x + pad,
      boxBottom + 10,
      'Bank Stamp / Accounts Dept Verification',
      'F1',
      6.8,
    );
  });

  const contentStream = ops.join('\n');
  const contentLength = Buffer.byteLength(contentStream, 'latin1');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n`,
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
    `6 0 obj\n<< /Length ${contentLength} >>\nstream\n${contentStream}\nendstream\nendobj\n`,
  ];

  const header = '%PDF-1.4\n';
  const parts: string[] = [header];
  const offsets: number[] = [0];
  let currentOffset = Buffer.byteLength(header, 'latin1');

  for (const obj of objects) {
    offsets.push(currentOffset);
    parts.push(obj);
    currentOffset += Buffer.byteLength(obj, 'latin1');
  }

  const xrefOffset = currentOffset;
  const xrefLines: string[] = [
    `xref\n0 ${objects.length + 1}\n`,
    '0000000000 65535 f \n',
  ];

  for (let i = 1; i < offsets.length; i++) {
    xrefLines.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }

  const trailer =
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n` +
    `startxref\n${xrefOffset}\n%%EOF\n`;

  parts.push(...xrefLines, trailer);
  return Buffer.from(parts.join(''), 'latin1');
}
