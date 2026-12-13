import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSemesterFreezeAndClearance1766188800000
  implements MigrationInterface
{
  name = 'AddSemesterFreezeAndClearance1766188800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "semester_freeze_requests" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "reference_code" varchar(30) NOT NULL,
        "student_id" uuid NOT NULL,
        "hostel_id" uuid NOT NULL,
        "leaving_date" date NOT NULL,
        "expected_rejoin_date" date NOT NULL,
        "reason" text NOT NULL,
        "supporting_document_url" text NULL,
        "status" varchar(30) NOT NULL DEFAULT 'PENDING_MANAGER_REVIEW',
        "manager_reviewed_by_user_id" uuid NULL,
        "manager_reviewed_at" timestamptz NULL,
        "manager_remarks" text NULL,
        "final_decided_by_user_id" uuid NULL,
        "final_decided_at" timestamptz NULL,
        "final_authorized_by_name" varchar(150) NULL,
        "final_remarks" text NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        "deleted_at" timestamptz NULL,
        CONSTRAINT "pk_semester_freeze_requests" PRIMARY KEY ("id"),
        CONSTRAINT "uq_semester_freeze_reference_code" UNIQUE ("reference_code"),
        CONSTRAINT "fk_semester_freeze_student" FOREIGN KEY ("student_id")
          REFERENCES "students"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_semester_freeze_hostel" FOREIGN KEY ("hostel_id")
          REFERENCES "hostels"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_semester_freeze_manager_user" FOREIGN KEY ("manager_reviewed_by_user_id")
          REFERENCES "users"("id") ON DELETE SET NULL,
        CONSTRAINT "fk_semester_freeze_final_user" FOREIGN KEY ("final_decided_by_user_id")
          REFERENCES "users"("id") ON DELETE SET NULL,
        CONSTRAINT "chk_semester_freeze_dates" CHECK ("expected_rejoin_date" > "leaving_date"),
        CONSTRAINT "chk_semester_freeze_status" CHECK ("status" IN ('PENDING_MANAGER_REVIEW', 'FORWARDED_TO_DD_HOSTELS', 'APPROVED', 'REJECTED'))
      );
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_semester_freeze_hostel_status" ON "semester_freeze_requests" ("hostel_id", "status");
      CREATE INDEX "idx_semester_freeze_student_created" ON "semester_freeze_requests" ("student_id", "created_at");
      CREATE UNIQUE INDEX "uq_semester_freeze_one_open_per_student"
        ON "semester_freeze_requests" ("student_id")
        WHERE "status" IN ('PENDING_MANAGER_REVIEW', 'FORWARDED_TO_DD_HOSTELS') AND "deleted_at" IS NULL;
    `);

    await queryRunner.query(`
      CREATE TABLE "clearance_requests" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "reference_code" varchar(30) NOT NULL,
        "student_id" uuid NOT NULL,
        "hostel_id" uuid NOT NULL,
        "planned_checkout_date" date NOT NULL,
        "reason" text NOT NULL,
        "status" varchar(30) NOT NULL DEFAULT 'HOSTEL_CLEARANCE_PENDING',
        "hostel_stage_status" varchar(20) NOT NULL DEFAULT 'PENDING',
        "room_condition_ok" boolean NULL,
        "inventory_checked_ok" boolean NULL,
        "keys_and_card_returned" boolean NULL,
        "damage_charges_pkr" numeric(12,2) NOT NULL DEFAULT '0.00',
        "hostel_verified_by_user_id" uuid NULL,
        "hostel_verified_at" timestamptz NULL,
        "hostel_remarks" text NULL,
        "mess_stage_status" varchar(20) NOT NULL DEFAULT 'PENDING',
        "unpaid_mess_dues_snapshot" numeric(12,2) NOT NULL DEFAULT '0.00',
        "mess_authorized_by_name" varchar(150) NULL,
        "mess_verified_by_user_id" uuid NULL,
        "mess_verified_at" timestamptz NULL,
        "mess_remarks" text NULL,
        "fee_stage_status" varchar(20) NOT NULL DEFAULT 'PENDING',
        "security_refund_amount_pkr" numeric(12,2) NOT NULL DEFAULT '0.00',
        "fee_authorized_by_name" varchar(150) NULL,
        "fee_verified_by_user_id" uuid NULL,
        "fee_verified_at" timestamptz NULL,
        "fee_remarks" text NULL,
        "completed_at" timestamptz NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        "deleted_at" timestamptz NULL,
        CONSTRAINT "pk_clearance_requests" PRIMARY KEY ("id"),
        CONSTRAINT "uq_clearance_reference_code" UNIQUE ("reference_code"),
        CONSTRAINT "fk_clearance_student" FOREIGN KEY ("student_id")
          REFERENCES "students"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_clearance_hostel" FOREIGN KEY ("hostel_id")
          REFERENCES "hostels"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_clearance_hostel_verified_by" FOREIGN KEY ("hostel_verified_by_user_id")
          REFERENCES "users"("id") ON DELETE SET NULL,
        CONSTRAINT "fk_clearance_mess_verified_by" FOREIGN KEY ("mess_verified_by_user_id")
          REFERENCES "users"("id") ON DELETE SET NULL,
        CONSTRAINT "fk_clearance_fee_verified_by" FOREIGN KEY ("fee_verified_by_user_id")
          REFERENCES "users"("id") ON DELETE SET NULL,
        CONSTRAINT "chk_clearance_status" CHECK ("status" IN ('CHECKOUT_REQUESTED', 'HOSTEL_CLEARANCE_PENDING', 'MESS_CLEARANCE_PENDING', 'FEE_CLEARANCE_PENDING', 'FULLY_CLEARED', 'REJECTED')),
        CONSTRAINT "chk_clearance_hostel_stage" CHECK ("hostel_stage_status" IN ('PENDING', 'CLEARED', 'HOLD')),
        CONSTRAINT "chk_clearance_mess_stage" CHECK ("mess_stage_status" IN ('PENDING', 'CLEARED', 'HOLD')),
        CONSTRAINT "chk_clearance_fee_stage" CHECK ("fee_stage_status" IN ('PENDING', 'CLEARED', 'HOLD'))
      );
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_clearance_hostel_status" ON "clearance_requests" ("hostel_id", "status");
      CREATE INDEX "idx_clearance_student_created" ON "clearance_requests" ("student_id", "created_at");
      CREATE UNIQUE INDEX "uq_clearance_one_open_per_student"
        ON "clearance_requests" ("student_id")
        WHERE "status" IN ('CHECKOUT_REQUESTED', 'HOSTEL_CLEARANCE_PENDING', 'MESS_CLEARANCE_PENDING', 'FEE_CLEARANCE_PENDING') AND "deleted_at" IS NULL;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "clearance_requests";`);
    await queryRunner.query(
      `DROP TABLE IF EXISTS "semester_freeze_requests";`,
    );
  }
}
