import {
  buildGeoJsonPolygonFromCircle,
  formatPkrDecimal,
  mapAttendanceStatus,
  mapContract01ProfileToUi,
  mapInvoiceStatus,
  parsePkrAmount,
  toPktIsoTimestamp,
  validateGeoJsonPolygon,
} from './contract-mappers';

describe('Contract 00-08 Mappers & Helpers', () => {
  it('parses and formats Contract 00/05 fixed 2-decimal PKR strings', () => {
    expect(parsePkrAmount('20700.00')).toBe(20700);
    expect(parsePkrAmount('17940.50')).toBe(17940.5);
    expect(formatPkrDecimal(20700)).toBe('20700.00');
  });

  it('maps Contract 01 nested StudentProfile into UI StudentProfile', () => {
    const profile = mapContract01ProfileToUi({
      profileScope: 'FULL',
      id: 'stu-1',
      residencyStatus: 'ACTIVE',
      personal: {
        fullName: 'Student Example',
        cmsId: '401001',
        dateOfBirth: '2004-05-14',
        gender: 'MALE',
      },
      academic: {
        school: 'SEECS',
        degree: 'BS Computer Science',
        semester: 6,
      },
      contact: {
        phone: '+92-300-0000001',
        email: 'student@example.edu.pk',
      },
      guardian: {
        name: 'Guardian Name',
        contactNumber: '+92-300-0000002',
        relationship: 'Father',
      },
      hostel: {
        hostelId: 'h-1',
        hostelName: 'Zakariya Hostel',
        roomAllocation: {
          floorNumber: 1,
          floorLabel: 'First Floor',
          roomNumber: '101',
          bedLabel: 'A',
        },
      },
    });

    expect(profile.cmsId).toBe('401001');
    expect(profile.residencyStatus).toBe('Active');
    expect(profile.floor).toBe('First Floor');
    expect(profile.roomNumber).toBe('101');
    expect(profile.bedLabel).toBe('A');
  });

  it('maps Contract 03 attendance enums and null record -> Not Marked (Decision P4)', () => {
    expect(mapAttendanceStatus('PRESENT_GPS')).toBe('Present');
    expect(mapAttendanceStatus('PRESENT_MANUAL')).toBe('Manually Verified');
    expect(mapAttendanceStatus('ON_LEAVE')).toBe('On Leave');
    expect(mapAttendanceStatus('ABSENT')).toBe('Absent');
    expect(mapAttendanceStatus(null)).toBe('Not Marked');
  });

  it('generates and validates closed RFC 7946 GeoJSON Polygon from centre + radius (Decision P2)', () => {
    const poly = buildGeoJsonPolygonFromCircle(33.6422, 72.9901, 100);
    expect(poly.type).toBe('Polygon');
    expect(poly.coordinates[0].length).toBeGreaterThanOrEqual(4);
    expect(poly.coordinates[0][0]).toEqual(poly.coordinates[0][poly.coordinates[0].length - 1]);
    expect(validateGeoJsonPolygon(poly)).toBeNull();
  });

  it('maps Contract 04 PKT ISO timestamps and Contract 05 invoice statuses', () => {
    expect(toPktIsoTimestamp('2026-12-15', '10:00:00')).toBe('2026-12-15T10:00:00+05:00');
    expect(mapInvoiceStatus('PENDING_VERIFICATION')).toBe('Pending Verification');
    expect(mapInvoiceStatus('PAID')).toBe('Paid');
  });
});
