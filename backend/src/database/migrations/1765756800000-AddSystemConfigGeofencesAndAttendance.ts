import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSystemConfigGeofencesAndAttendance1765756800000
  implements MigrationInterface
{
  name = 'AddSystemConfigGeofencesAndAttendance1765756800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "postgis";`);

    await queryRunner.query(`
      CREATE TABLE "system_settings" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "key" varchar(100) NOT NULL,
        "value" jsonb NOT NULL,
        "description" text NULL,
        "updated_by_user_id" uuid NULL,
        "effective_from" timestamptz NOT NULL DEFAULT now(),
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_system_settings" PRIMARY KEY ("id"),
        CONSTRAINT "uq_system_settings_key" UNIQUE ("key"),
        CONSTRAINT "fk_system_settings_updated_by" FOREIGN KEY ("updated_by_user_id")
          REFERENCES "users"("id") ON DELETE SET NULL
      );
    `);

    await queryRunner.query(`
      INSERT INTO "system_settings" ("key", "value", "description")
      VALUES (
        'attendance_policy',
        '{"windowStartTime":"22:30","windowEndTime":"23:30","timezone":"Asia/Karachi","gpsAccuracyThresholdMeters":50,"maxGpsAttempts":3}'::jsonb,
        'Nightly GPS attendance window, accuracy threshold, and maximum attempts policy'
      )
      ON CONFLICT ("key") DO NOTHING;
    `);

    await queryRunner.query(`
      CREATE TABLE "hostel_geofences" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "hostel_id" uuid NOT NULL,
        "boundary" geometry(Polygon, 4326) NOT NULL,
        "is_active" boolean NOT NULL DEFAULT true,
        "updated_by_user_id" uuid NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_hostel_geofences" PRIMARY KEY ("id"),
        CONSTRAINT "uq_hostel_geofences_hostel_id" UNIQUE ("hostel_id"),
        CONSTRAINT "fk_hostel_geofences_hostel" FOREIGN KEY ("hostel_id")
          REFERENCES "hostels"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_hostel_geofences_updated_by" FOREIGN KEY ("updated_by_user_id")
          REFERENCES "users"("id") ON DELETE SET NULL
      );
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_hostel_geofences_boundary_gist" ON "hostel_geofences" USING GIST ("boundary");
    `);

    await queryRunner.query(`
      CREATE TABLE "attendance_records" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "student_id" uuid NOT NULL,
        "hostel_id" uuid NOT NULL,
        "attendance_date" date NOT NULL,
        "status" varchar(30) NOT NULL,
        "verification_method" varchar(20) NOT NULL,
        "submitted_at" timestamptz NOT NULL,
        "latitude" double precision NULL,
        "longitude" double precision NULL,
        "accuracy_meters" double precision NULL,
        "verified_by_user_id" uuid NULL,
        "manual_reason" text NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_attendance_records" PRIMARY KEY ("id"),
        CONSTRAINT "uq_attendance_records_student_date" UNIQUE ("student_id", "attendance_date"),
        CONSTRAINT "fk_attendance_records_student" FOREIGN KEY ("student_id")
          REFERENCES "students"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_attendance_records_hostel" FOREIGN KEY ("hostel_id")
          REFERENCES "hostels"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_attendance_records_verified_by" FOREIGN KEY ("verified_by_user_id")
          REFERENCES "users"("id") ON DELETE SET NULL,
        CONSTRAINT "chk_attendance_records_status" CHECK ("status" IN ('PRESENT_GPS', 'PRESENT_MANUAL', 'ABSENT', 'ON_LEAVE')),
        CONSTRAINT "chk_attendance_records_verification_method" CHECK ("verification_method" IN ('GPS', 'MANUAL', 'SYSTEM'))
      );
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_attendance_records_hostel_date" ON "attendance_records" ("hostel_id", "attendance_date");
      CREATE INDEX "idx_attendance_records_student_date" ON "attendance_records" ("student_id", "attendance_date");
    `);

    await queryRunner.query(`
      CREATE TABLE "attendance_attempts" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "student_id" uuid NOT NULL,
        "hostel_id" uuid NULL,
        "attendance_date" date NOT NULL,
        "attempt_number" smallint NOT NULL,
        "latitude" double precision NOT NULL,
        "longitude" double precision NOT NULL,
        "accuracy_meters" double precision NOT NULL,
        "outcome" varchar(40) NOT NULL,
        "failure_message" text NULL,
        "attempted_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_attendance_attempts" PRIMARY KEY ("id"),
        CONSTRAINT "uq_attendance_attempts_student_date_num" UNIQUE ("student_id", "attendance_date", "attempt_number"),
        CONSTRAINT "fk_attendance_attempts_student" FOREIGN KEY ("student_id")
          REFERENCES "students"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_attendance_attempts_hostel" FOREIGN KEY ("hostel_id")
          REFERENCES "hostels"("id") ON DELETE SET NULL,
        CONSTRAINT "chk_attendance_attempts_number" CHECK ("attempt_number" >= 1),
        CONSTRAINT "chk_attendance_attempts_outcome" CHECK ("outcome" IN ('PASSED', 'FAILED_ACCURACY', 'FAILED_OUTSIDE_GEOFENCE', 'FAILED_WINDOW_CLOSED', 'FAILED_NO_GEOFENCE'))
      );
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_attendance_attempts_hostel_date" ON "attendance_attempts" ("hostel_id", "attendance_date");
    `);

    await queryRunner.query(`
      CREATE TABLE "attendance_corrections" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "attendance_record_id" uuid NOT NULL,
        "corrected_by_user_id" uuid NOT NULL,
        "previous_status" varchar(30) NOT NULL,
        "new_status" varchar(30) NOT NULL,
        "previous_verification_method" varchar(20) NOT NULL,
        "new_verification_method" varchar(20) NOT NULL,
        "reason" text NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_attendance_corrections" PRIMARY KEY ("id"),
        CONSTRAINT "fk_attendance_corrections_record" FOREIGN KEY ("attendance_record_id")
          REFERENCES "attendance_records"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_attendance_corrections_corrected_by" FOREIGN KEY ("corrected_by_user_id")
          REFERENCES "users"("id") ON DELETE RESTRICT
      );
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_attendance_corrections_record_id" ON "attendance_corrections" ("attendance_record_id");
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "attendance_corrections";`);
    await queryRunner.query(`DROP TABLE IF EXISTS "attendance_attempts";`);
    await queryRunner.query(`DROP TABLE IF EXISTS "attendance_records";`);
    await queryRunner.query(`DROP TABLE IF EXISTS "hostel_geofences";`);
    await queryRunner.query(`DROP TABLE IF EXISTS "system_settings";`);
  }
}
