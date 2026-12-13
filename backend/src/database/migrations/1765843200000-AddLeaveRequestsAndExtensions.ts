import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddLeaveRequestsAndExtensions1765843200000
  implements MigrationInterface
{
  name = 'AddLeaveRequestsAndExtensions1765843200000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "leave_requests" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "reference_code" varchar(30) NOT NULL,
        "student_id" uuid NOT NULL,
        "hostel_id" uuid NOT NULL,
        "departure_at" timestamptz NOT NULL,
        "expected_return_at" timestamptz NOT NULL,
        "actual_return_at" timestamptz NULL,
        "destination" varchar(200) NOT NULL,
        "reason" text NOT NULL,
        "supporting_document_url" text NULL,
        "status" varchar(20) NOT NULL DEFAULT 'PENDING',
        "return_status" varchar(20) NOT NULL DEFAULT 'NOT_APPLICABLE',
        "decided_by_user_id" uuid NULL,
        "decided_at" timestamptz NULL,
        "manager_remarks" text NULL,
        "cancellation_status" varchar(20) NOT NULL DEFAULT 'NONE',
        "cancellation_reason" text NULL,
        "cancellation_requested_at" timestamptz NULL,
        "cancellation_decided_by_user_id" uuid NULL,
        "cancellation_decided_at" timestamptz NULL,
        "cancellation_decision_remarks" text NULL,
        "return_recorded_by_user_id" uuid NULL,
        "return_recorded_at" timestamptz NULL,
        "return_remarks" text NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        "deleted_at" timestamptz NULL,
        CONSTRAINT "pk_leave_requests" PRIMARY KEY ("id"),
        CONSTRAINT "uq_leave_requests_reference_code" UNIQUE ("reference_code"),
        CONSTRAINT "fk_leave_requests_student" FOREIGN KEY ("student_id")
          REFERENCES "students"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_leave_requests_hostel" FOREIGN KEY ("hostel_id")
          REFERENCES "hostels"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_leave_requests_decided_by" FOREIGN KEY ("decided_by_user_id")
          REFERENCES "users"("id") ON DELETE SET NULL,
        CONSTRAINT "fk_leave_requests_cancel_decided_by" FOREIGN KEY ("cancellation_decided_by_user_id")
          REFERENCES "users"("id") ON DELETE SET NULL,
        CONSTRAINT "fk_leave_requests_return_recorded_by" FOREIGN KEY ("return_recorded_by_user_id")
          REFERENCES "users"("id") ON DELETE SET NULL,
        CONSTRAINT "chk_leave_requests_dates" CHECK ("expected_return_at" > "departure_at"),
        CONSTRAINT "chk_leave_requests_actual_return" CHECK ("actual_return_at" IS NULL OR "actual_return_at" >= "departure_at"),
        CONSTRAINT "chk_leave_requests_status" CHECK ("status" IN ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED')),
        CONSTRAINT "chk_leave_requests_return_status" CHECK ("return_status" IN ('NOT_APPLICABLE', 'AWAITING_RETURN', 'RETURNED')),
        CONSTRAINT "chk_leave_requests_cancellation_status" CHECK ("cancellation_status" IN ('NONE', 'PENDING', 'APPROVED', 'REJECTED'))
      );
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_leave_requests_student_status" ON "leave_requests" ("student_id", "status");
      CREATE INDEX "idx_leave_requests_hostel_status_return" ON "leave_requests" ("hostel_id", "status", "return_status");
      CREATE INDEX "idx_leave_requests_hostel_expected_return" ON "leave_requests" ("hostel_id", "expected_return_at");
    `);

    await queryRunner.query(`
      CREATE TABLE "leave_extensions" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "leave_request_id" uuid NOT NULL,
        "previous_expected_return_at" timestamptz NOT NULL,
        "requested_return_at" timestamptz NOT NULL,
        "reason" text NOT NULL,
        "status" varchar(20) NOT NULL DEFAULT 'PENDING',
        "decided_by_user_id" uuid NULL,
        "decided_at" timestamptz NULL,
        "manager_remarks" text NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_leave_extensions" PRIMARY KEY ("id"),
        CONSTRAINT "fk_leave_extensions_leave_request" FOREIGN KEY ("leave_request_id")
          REFERENCES "leave_requests"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_leave_extensions_decided_by" FOREIGN KEY ("decided_by_user_id")
          REFERENCES "users"("id") ON DELETE SET NULL,
        CONSTRAINT "chk_leave_extensions_dates" CHECK ("requested_return_at" > "previous_expected_return_at"),
        CONSTRAINT "chk_leave_extensions_status" CHECK ("status" IN ('PENDING', 'APPROVED', 'REJECTED'))
      );
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_leave_extensions_leave_status" ON "leave_extensions" ("leave_request_id", "status");
      CREATE UNIQUE INDEX "uq_leave_extensions_one_pending_per_leave" ON "leave_extensions" ("leave_request_id") WHERE "status" = 'PENDING';
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "leave_extensions";`);
    await queryRunner.query(`DROP TABLE IF EXISTS "leave_requests";`);
  }
}
