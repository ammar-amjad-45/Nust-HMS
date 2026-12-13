import { generateNustChallanPdfBuffer } from './challan-pdf.util';

describe('challan-pdf.util', () => {
  it('generates a valid 3-copy landscape A4 PDF 1.4 buffer with accurate xref and escaped strings', () => {
    const buffer = generateNustChallanPdfBuffer({
      challanNumber: 'CH-202612-0001',
      oneBillReference: '10012026120001',
      billingMonth: '2026-12',
      issueDate: '2026-12-01',
      dueDate: '2026-12-10',
      studentName: 'Ali Hamza (Test)',
      cmsId: '401001',
      guardianName: 'Tariq Mahmood',
      school: 'SEECS',
      department: 'BS Computer Science',
      hostelName: 'Zakariya Hostel',
      hostelCode: 'ZAK',
      roomNumber: '101',
      monthlyRatePkr: '20700.00',
      eligibleMessOffDays: 4,
      messOffDeductionPkr: '2760.00',
      baseMessAmountPkr: '17940.00',
      refundableSecurityPkr: '0.00',
      adjustmentsTotalPkr: '0.00',
      lateFineAppliedPkr: '0.00',
      currentTotalPayablePkr: '17940.00',
      lateFineStages: [
        { stage: 1, daysAfterDueDate: 1, percentage: 5, applicableFromDate: '2026-12-11' },
        { stage: 2, daysAfterDueDate: 10, percentage: 10, applicableFromDate: '2026-12-20' },
        { stage: 3, daysAfterDueDate: 20, percentage: 15, applicableFromDate: '2026-12-30' },
      ],
      status: 'UNPAID',
    });

    const text = buffer.toString('latin1');
    expect(text.startsWith('%PDF-1.4\n')).toBe(true);
    expect(text.endsWith('%%EOF\n')).toBe(true);
    expect(text).toContain('/MediaBox [0 0 842 595]');
    expect(text).toContain('(BANK COPY)');
    expect(text).toContain('(OFFICE COPY)');
    expect(text).toContain('(STUDENT COPY)');
    expect(text).toContain('(CH-202612-0001)');
    expect(text).toContain('(10012026120001)');
    expect(text).toContain('(Ali Hamza \\(Test\\))');
    expect(text).toContain('Full payment only - partial payments not accepted.');

    // Verify startxref points directly to the xref header
    const match = /startxref\n(\d+)\n%%EOF\n$/.exec(text);
    expect(match).not.toBeNull();
    const xrefOffset = Number(match![1]);
    expect(text.slice(xrefOffset, xrefOffset + 4)).toBe('xref');
  });
});
