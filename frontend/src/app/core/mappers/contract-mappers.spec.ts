import {
  buildGeoJsonPolygonFromCircle,
  formatPkrDecimal,
  mapAttendanceStatus,
  mapContract01ProfileToUi,
  mapHostelStructureToOverview,
  mapHostelSummaryToAdminRecord,
  mapInvoiceStatus,
  mapMessInvoicesToStudentOverview,
  mapStudentRoomDtoToUi,
  parsePkrAmount,
  toContractComplaintCategory,
  toContractMaintenanceCategory,
  toContractPaymentChannel,
  toContractVehicleType,
  toPktIsoTimestamp,
  validateGeoJsonPolygon,
} from './contract-mappers';
import {
  mapAdminReportDto,
  mapLeaveDtoToManagerRecord,
  mapManagerReportsDto,
} from './portal-response-mappers';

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
    expect(mapInvoiceStatus('UNPAID', true)).toBe('Overdue');
  });

  it('maps Contract 02 hostels, structure, my-room, Contract 05 invoices, and Contract 04/08 DTOs', () => {
    const hostel = mapHostelSummaryToAdminRecord({
      id: 'h-1',
      name: 'Zakariya Hostel',
      code: 'ZAK',
      genderType: 'MALE',
      isActive: true,
      occupancy: {
        totalFloors: 2,
        totalRooms: 4,
        totalBeds: 8,
        occupiedBeds: 3,
        availableBeds: 5,
        pendingAllocationsCount: 1,
      },
    });
    expect(hostel.gender).toBe('Boys');
    expect(hostel.active).toBe(true);
    expect(hostel.totalBeds).toBe(8);

    const structure = mapHostelStructureToOverview({
      hostel: {
        id: 'h-1',
        name: 'Zakariya Hostel',
        genderType: 'MALE',
        occupancy: { totalFloors: 1, totalBeds: 2, occupiedBeds: 1, availableBeds: 1 },
      },
      floors: [
        {
          id: 'f-1',
          floorNumber: 1,
          rooms: [
            {
              id: 'r-1',
              roomNumber: '101',
              status: 'AVAILABLE',
              beds: [{ id: 'b-1', bedLabel: 'A', status: 'AVAILABLE', activeOccupant: null }],
            },
          ],
        },
      ],
    });
    expect(structure.rooms.length).toBe(1);
    expect(structure.rooms[0].beds[0].letter).toBe('A');

    const myRoom = mapStudentRoomDtoToUi({
      residencyStatus: 'ACTIVE',
      hostel: { hostelId: 'h-1', hostelName: 'Zakariya Hostel' },
      currentAllocation: {
        floorNumber: 1,
        floorLabel: 'First Floor',
        roomNumber: '101',
        roomType: 'DOUBLE',
        bedLabel: 'A',
        allocatedAt: '2026-12-01T00:00:00Z',
        roommates: [],
      },
      managerContacts: [{ fullName: 'Tariq Mahmood' }],
      allocationHistory: [],
    });
    expect(myRoom.roomNumber).toBe('101');
    expect(myRoom.roomCapacity).toBe(2);
    expect(myRoom.hostelManagerName).toBe('Tariq Mahmood');

    const mess = mapMessInvoicesToStudentOverview({
      overview: { totalInvoices: 1 },
      invoices: [
        {
          id: 'inv-1',
          billingMonth: '2026-12',
          issueDate: '2026-12-01',
          dueDate: '2026-12-10',
          daysInMonth: 31,
          oneBillReference: '10012026120001',
          status: 'UNPAID',
          isOverdue: true,
          baseMessAmount: '18000.00',
          eligibleMessOffDays: 4,
          messOffDeduction: '2700.00',
          refundableSecurity: '0.00',
          adjustmentsTotal: '0.00',
          lateFineApplied: '900.00',
          applicableLateFineStage: 1,
          currentTotalPayable: '18900.00',
          paymentVerification: null,
        },
      ],
    });
    expect(mess.currentInvoice?.status).toBe('Overdue');
    expect(mess.currentInvoice?.baseMessChargesPkr).toBe(18000);
    expect(mess.currentInvoice?.totalPayablePkr).toBe(18900);
    expect(mess.currentInvoice?.fines[0]?.amountPkr).toBe(900);

    const leave = mapLeaveDtoToManagerRecord({
      id: 'lv-1',
      referenceCode: 'LV-2026-0001',
      student: { id: 's-1', cmsId: '401001', fullName: 'Ali' },
      hostel: { id: 'h-1', name: 'Zakariya Hostel', code: 'ZAK' },
      departureAt: '2026-12-15T10:00:00Z',
      expectedReturnAt: '2026-12-20T18:00:00Z',
      destination: 'Lahore',
      reason: 'Family event',
      status: 'APPROVED',
      returnStatus: 'AWAITING_RETURN',
      cancellationStatus: 'NONE',
      isOverdue: false,
      extensions: [{ id: 'ext-99', requestedReturnAt: '2026-12-22T18:00:00Z', status: 'PENDING' }],
      createdAt: '2026-12-14T10:00:00Z',
      updatedAt: '2026-12-14T10:00:00Z',
    });
    expect(leave.status).toBe('Extension requested');
    expect(leave.pendingExtensionId).toBe('ext-99');

    const mgrRep = mapManagerReportsDto({
      hostelName: 'Zakariya Hostel',
      occupancy: { hostels: [{ totalBeds: 10, occupiedBeds: 4, availableBeds: 6, occupancyRatePercentage: 40, pendingAllocationsCount: 2 }] },
      attendance: { dailyBreakdown: [{ attendanceDate: '2026-12-15', presentGps: 3, presentManual: 1, totalRecords: 4 }] },
      messBilling: { invoiceCount: 4, statusCounts: { paid: 2, pendingVerification: 1, unpaid: 1 }, totalCollectedPkr: '36000.00', totalOutstandingPkr: '18000.00' },
      maintenance: { totalRequests: 2, byCategory: [{ category: 'ELECTRICAL', count: 2, completedCount: 1 }] },
    });
    expect(mgrRep.occupancyByFloor.length).toBe(2);
    expect(mgrRep.attendanceLast7Nights.length).toBe(1);
    expect(mgrRep.csvSummaryRows.length).toBeGreaterThan(0);

    const adminOcc = mapAdminReportDto('occupancy', {
      hostels: [{ hostelId: 'h-1', hostelName: 'Zakariya Hostel', totalFloors: 2, totalRooms: 4, totalBeds: 8, occupiedBeds: 3, occupancyRatePercentage: 37.5 }],
    });
    expect(adminOcc.rows.length).toBe(1);
    expect(adminOcc.rows[0].hostelName).toBe('Zakariya Hostel');
  });

  it('maps maintenance, complaint, vehicle, and payment channel dropdowns strictly to canonical backend enums', () => {
    expect(toContractMaintenanceCategory('ELECTRICAL')).toBe('ELECTRICAL');
    expect(toContractMaintenanceCategory('Carpentry')).toBe('FURNITURE');
    expect(toContractMaintenanceCategory('Furniture & Carpentry')).toBe('FURNITURE');
    expect(toContractMaintenanceCategory('Internet')).toBe('OTHER');

    expect(toContractComplaintCategory('Mess')).toBe('MESS_SERVICE');
    expect(toContractComplaintCategory('Room')).toBe('AMENITIES');
    expect(toContractComplaintCategory('Staff conduct')).toBe('STAFF_BEHAVIOUR');
    expect(toContractComplaintCategory('Security')).toBe('OTHER');
    expect(toContractComplaintCategory('ADMIN_GRIEVANCE')).toBe('ADMIN_GRIEVANCE');

    expect(toContractVehicleType('Motorcycle')).toBe('MOTORCYCLE');
    expect(toContractVehicleType('Other')).toBe('OTHER');

    expect(toContractPaymentChannel('1BILL')).toBe('ONE_BILL');
    expect(toContractPaymentChannel('Bank deposit')).toBe('OTHER_BANK');
    expect(toContractPaymentChannel('Askari Bank')).toBe('ASKARI_BANK');
  });
});
