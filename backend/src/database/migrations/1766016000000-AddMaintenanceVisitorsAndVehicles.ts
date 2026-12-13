import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddMaintenanceVisitorsAndVehicles1766016000000
  implements MigrationInterface
{
  name = 'AddMaintenanceVisitorsAndVehicles1766016000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "maintenance_requests" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "reference_code" varchar(30) NOT NULL,
        "student_id" uuid NOT NULL,
        "hostel_id" uuid NOT NULL,
        "room_id" uuid NULL,
        "category" varchar(30) NOT NULL,
        "priority" varchar(20) NOT NULL DEFAULT 'MEDIUM',
        "location_description" varchar(200) NOT NULL,
        "description" text NOT NULL,
        "photo_urls" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "status" varchar(20) NOT NULL DEFAULT 'PENDING',
        "assigned_to_name" varchar(150) NULL,
        "assigned_to_contact" varchar(50) NULL,
        "assigned_by_user_id" uuid NULL,
        "assigned_at" timestamptz NULL,
        "completed_by_user_id" uuid NULL,
        "completed_at" timestamptz NULL,
        "completion_remarks" text NULL,
        "completion_evidence_url" text NULL,
        "student_resolution_confirmed" boolean NOT NULL DEFAULT false,
        "student_confirmed_at" timestamptz NULL,
        "student_confirmation_remarks" text NULL,
        "reopen_count" smallint NOT NULL DEFAULT 0,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        "deleted_at" timestamptz NULL,
        CONSTRAINT "pk_maintenance_requests" PRIMARY KEY ("id"),
        CONSTRAINT "uq_maintenance_requests_reference_code" UNIQUE ("reference_code"),
        CONSTRAINT "fk_maintenance_requests_student" FOREIGN KEY ("student_id")
          REFERENCES "students"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_maintenance_requests_hostel" FOREIGN KEY ("hostel_id")
          REFERENCES "hostels"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_maintenance_requests_room" FOREIGN KEY ("room_id")
          REFERENCES "rooms"("id") ON DELETE SET NULL,
        CONSTRAINT "fk_maintenance_requests_assigned_by" FOREIGN KEY ("assigned_by_user_id")
          REFERENCES "users"("id") ON DELETE SET NULL,
        CONSTRAINT "fk_maintenance_requests_completed_by" FOREIGN KEY ("completed_by_user_id")
          REFERENCES "users"("id") ON DELETE SET NULL,
        CONSTRAINT "chk_maintenance_requests_category" CHECK ("category" IN ('ELECTRICAL', 'PLUMBING', 'FURNITURE', 'CLEANING', 'OTHER')),
        CONSTRAINT "chk_maintenance_requests_priority" CHECK ("priority" IN ('LOW', 'MEDIUM', 'HIGH', 'URGENT')),
        CONSTRAINT "chk_maintenance_requests_status" CHECK ("status" IN ('PENDING', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED')),
        CONSTRAINT "chk_maintenance_requests_reopen_count" CHECK ("reopen_count" >= 0)
      );
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_maintenance_requests_hostel_status" ON "maintenance_requests" ("hostel_id", "status");
      CREATE INDEX "idx_maintenance_requests_student_created" ON "maintenance_requests" ("student_id", "created_at");
    `);

    await queryRunner.query(`
      CREATE TABLE "maintenance_status_history" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "maintenance_request_id" uuid NOT NULL,
        "changed_by_user_id" uuid NULL,
        "previous_status" varchar(20) NULL,
        "new_status" varchar(20) NOT NULL,
        "remarks" text NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_maintenance_status_history" PRIMARY KEY ("id"),
        CONSTRAINT "fk_maintenance_status_history_request" FOREIGN KEY ("maintenance_request_id")
          REFERENCES "maintenance_requests"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_maintenance_status_history_changed_by" FOREIGN KEY ("changed_by_user_id")
          REFERENCES "users"("id") ON DELETE SET NULL,
        CONSTRAINT "chk_maintenance_status_history_prev" CHECK ("previous_status" IS NULL OR "previous_status" IN ('PENDING', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED')),
        CONSTRAINT "chk_maintenance_status_history_new" CHECK ("new_status" IN ('PENDING', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED'))
      );
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_maintenance_status_history_request_id" ON "maintenance_status_history" ("maintenance_request_id");
    `);

    await queryRunner.query(`
      CREATE TABLE "visitor_requests" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "reference_code" varchar(30) NOT NULL,
        "student_id" uuid NOT NULL,
        "hostel_id" uuid NOT NULL,
        "visitor_name" varchar(150) NOT NULL,
        "visitor_cnic" varchar(30) NOT NULL,
        "visitor_phone" varchar(30) NOT NULL,
        "relationship" varchar(60) NOT NULL,
        "visit_date" date NOT NULL,
        "expected_arrival_time" varchar(5) NOT NULL,
        "purpose" text NOT NULL,
        "status" varchar(20) NOT NULL DEFAULT 'PENDING',
        "decided_by_user_id" uuid NULL,
        "decided_at" timestamptz NULL,
        "manager_remarks" text NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        "deleted_at" timestamptz NULL,
        CONSTRAINT "pk_visitor_requests" PRIMARY KEY ("id"),
        CONSTRAINT "uq_visitor_requests_reference_code" UNIQUE ("reference_code"),
        CONSTRAINT "fk_visitor_requests_student" FOREIGN KEY ("student_id")
          REFERENCES "students"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_visitor_requests_hostel" FOREIGN KEY ("hostel_id")
          REFERENCES "hostels"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_visitor_requests_decided_by" FOREIGN KEY ("decided_by_user_id")
          REFERENCES "users"("id") ON DELETE SET NULL,
        CONSTRAINT "chk_visitor_requests_status" CHECK ("status" IN ('PENDING', 'APPROVED', 'REJECTED'))
      );
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_visitor_requests_hostel_visit_date" ON "visitor_requests" ("hostel_id", "visit_date");
      CREATE INDEX "idx_visitor_requests_hostel_status" ON "visitor_requests" ("hostel_id", "status");
      CREATE INDEX "idx_visitor_requests_student_created" ON "visitor_requests" ("student_id", "created_at");
    `);

    await queryRunner.query(`
      CREATE TABLE "vehicle_registrations" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "reference_code" varchar(30) NOT NULL,
        "student_id" uuid NOT NULL,
        "hostel_id" uuid NOT NULL,
        "registration_number" varchar(40) NOT NULL,
        "vehicle_type" varchar(20) NOT NULL,
        "make_model" varchar(120) NOT NULL,
        "colour" varchar(40) NOT NULL,
        "ownership_info" varchar(200) NOT NULL,
        "engine_number" varchar(80) NULL,
        "chassis_number" varchar(80) NULL,
        "driving_licence_number" varchar(80) NULL,
        "parking_reason" text NULL,
        "document_urls" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "status" varchar(20) NOT NULL DEFAULT 'PENDING',
        "decided_by_user_id" uuid NULL,
        "decided_at" timestamptz NULL,
        "manager_remarks" text NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        "deleted_at" timestamptz NULL,
        CONSTRAINT "pk_vehicle_registrations" PRIMARY KEY ("id"),
        CONSTRAINT "uq_vehicle_registrations_reference_code" UNIQUE ("reference_code"),
        CONSTRAINT "fk_vehicle_registrations_student" FOREIGN KEY ("student_id")
          REFERENCES "students"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_vehicle_registrations_hostel" FOREIGN KEY ("hostel_id")
          REFERENCES "hostels"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_vehicle_registrations_decided_by" FOREIGN KEY ("decided_by_user_id")
          REFERENCES "users"("id") ON DELETE SET NULL,
        CONSTRAINT "chk_vehicle_registrations_type" CHECK ("vehicle_type" IN ('CAR', 'MOTORCYCLE', 'BICYCLE', 'OTHER')),
        CONSTRAINT "chk_vehicle_registrations_status" CHECK ("status" IN ('PENDING', 'APPROVED', 'REJECTED'))
      );
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_vehicle_registrations_hostel_status" ON "vehicle_registrations" ("hostel_id", "status");
      CREATE INDEX "idx_vehicle_registrations_student_created" ON "vehicle_registrations" ("student_id", "created_at");
      CREATE UNIQUE INDEX "uq_vehicle_registrations_active_reg"
        ON "vehicle_registrations" (UPPER("registration_number"))
        WHERE "status" IN ('PENDING', 'APPROVED') AND "deleted_at" IS NULL;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE IF EXISTS "vehicle_registrations";`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "visitor_requests";`);
    await queryRunner.query(
      `DROP TABLE IF EXISTS "maintenance_status_history";`,
    );
    await queryRunner.query(
      `DROP TABLE IF EXISTS "maintenance_requests";`,
    );
  }
}
