import { VehicleStatus, VehicleType } from '../../common/constants/enums';
import { VehicleRegistration } from '../entities/vehicle-registration.entity';

export interface VehicleRegistrationResponseDto {
  id: string;
  referenceCode: string;
  student: {
    id: string;
    cmsId: string;
    fullName: string;
    roomNumber: string | null;
  };
  hostel: {
    id: string;
    name: string;
    code: string;
  };
  registrationNumber: string;
  vehicleType: VehicleType;
  makeModel: string;
  colour: string;
  ownershipInfo: string;
  engineNumber: string | null;
  chassisNumber: string | null;
  drivingLicenceNumber: string | null;
  parkingReason: string | null;
  documentUrls: string[];
  status: VehicleStatus;
  decidedBy: {
    id: string;
    fullName: string;
    identifier: string;
  } | null;
  decidedAt: string | null;
  managerRemarks: string | null;
  createdAt: string;
  updatedAt: string;
}

export function toVehicleRegistrationResponseDto(
  vehicle: VehicleRegistration,
  roomNumber: string | null = null,
): VehicleRegistrationResponseDto {
  return {
    id: vehicle.id,
    referenceCode: vehicle.referenceCode,
    student: {
      id: vehicle.student.id,
      cmsId: vehicle.student.cmsId,
      fullName: vehicle.student.user?.fullName ?? '',
      roomNumber,
    },
    hostel: {
      id: vehicle.hostel.id,
      name: vehicle.hostel.name,
      code: vehicle.hostel.code,
    },
    registrationNumber: vehicle.registrationNumber,
    vehicleType: vehicle.vehicleType,
    makeModel: vehicle.makeModel,
    colour: vehicle.colour,
    ownershipInfo: vehicle.ownershipInfo,
    engineNumber: vehicle.engineNumber,
    chassisNumber: vehicle.chassisNumber,
    drivingLicenceNumber: vehicle.drivingLicenceNumber,
    parkingReason: vehicle.parkingReason,
    documentUrls: Array.isArray(vehicle.documentUrls)
      ? vehicle.documentUrls
      : [],
    status: vehicle.status,
    decidedBy: vehicle.decidedByUser
      ? {
          id: vehicle.decidedByUser.id,
          fullName: vehicle.decidedByUser.fullName,
          identifier: vehicle.decidedByUser.identifier,
        }
      : null,
    decidedAt: vehicle.decidedAt ? vehicle.decidedAt.toISOString() : null,
    managerRemarks: vehicle.managerRemarks,
    createdAt: vehicle.createdAt.toISOString(),
    updatedAt: vehicle.updatedAt.toISOString(),
  };
}
