import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddMessBillingMenuAndFeedback1765929600000
  implements MigrationInterface
{
  name = 'AddMessBillingMenuAndFeedback1765929600000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      INSERT INTO "system_settings" ("key", "value", "description")
      VALUES (
        'mess_billing_policy',
        '{"monthlyRatePkr":"20700.00","referenceDaysPerMonth":31,"maxMessOffDaysPerMonth":12,"defaultDueDayOfMonth":10,"lateFineMode":"REPLACEMENT","lateFineStages":[{"stage":1,"daysAfterDueDate":1,"percentage":5},{"stage":2,"daysAfterDueDate":10,"percentage":10},{"stage":3,"daysAfterDueDate":20,"percentage":15}],"effectiveFrom":"2026-12-01T00:00:00.000Z"}'::jsonb,
        'Monthly mess billing rate, mess-off allowance, due day, and late-fine stages policy'
      )
      ON CONFLICT ("key") DO NOTHING;
    `);

    await queryRunner.query(`
      CREATE TABLE "mess_invoices" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "challan_number" varchar(40) NOT NULL,
        "one_bill_reference" varchar(40) NOT NULL,
        "student_id" uuid NOT NULL,
        "hostel_id" uuid NOT NULL,
        "billing_month" varchar(7) NOT NULL,
        "issue_date" date NOT NULL,
        "due_date" date NOT NULL,
        "days_in_month" smallint NOT NULL,
        "monthly_rate_snapshot" numeric(12,2) NOT NULL,
        "daily_rate_snapshot" numeric(12,2) NOT NULL,
        "eligible_mess_off_days" smallint NOT NULL DEFAULT 0,
        "mess_off_deduction" numeric(12,2) NOT NULL DEFAULT '0.00',
        "refundable_security" numeric(12,2) NOT NULL DEFAULT '0.00',
        "base_mess_amount" numeric(12,2) NOT NULL,
        "adjustments_total" numeric(12,2) NOT NULL DEFAULT '0.00',
        "late_fine_schedule_snapshot" jsonb NOT NULL,
        "late_fine_applied" numeric(12,2) NOT NULL DEFAULT '0.00',
        "total_payable" numeric(12,2) NOT NULL,
        "status" varchar(30) NOT NULL DEFAULT 'UNPAID',
        "room_number_snapshot" varchar(30) NULL,
        "has_attendance_discrepancy" boolean NOT NULL DEFAULT false,
        "discrepancy_count" smallint NOT NULL DEFAULT 0,
        "generated_by_user_id" uuid NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_mess_invoices" PRIMARY KEY ("id"),
        CONSTRAINT "uq_mess_invoices_challan_number" UNIQUE ("challan_number"),
        CONSTRAINT "uq_mess_invoices_one_bill_ref" UNIQUE ("one_bill_reference"),
        CONSTRAINT "uq_mess_invoices_student_month" UNIQUE ("student_id", "billing_month"),
        CONSTRAINT "fk_mess_invoices_student" FOREIGN KEY ("student_id")
          REFERENCES "students"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_mess_invoices_hostel" FOREIGN KEY ("hostel_id")
          REFERENCES "hostels"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_mess_invoices_generated_by" FOREIGN KEY ("generated_by_user_id")
          REFERENCES "users"("id") ON DELETE SET NULL,
        CONSTRAINT "chk_mess_invoices_status" CHECK ("status" IN ('UNPAID', 'PENDING_VERIFICATION', 'PAID')),
        CONSTRAINT "chk_mess_invoices_mess_off_days" CHECK ("eligible_mess_off_days" BETWEEN 0 AND 31),
        CONSTRAINT "chk_mess_invoices_days_in_month" CHECK ("days_in_month" BETWEEN 28 AND 31)
      );
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_mess_invoices_hostel_month_status" ON "mess_invoices" ("hostel_id", "billing_month", "status");
      CREATE INDEX "idx_mess_invoices_student_month" ON "mess_invoices" ("student_id", "billing_month");
    `);

    await queryRunner.query(`
      CREATE TABLE "mess_invoice_adjustments" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "invoice_id" uuid NOT NULL,
        "adjusted_by_user_id" uuid NOT NULL,
        "amount_delta" numeric(12,2) NOT NULL,
        "previous_total_payable" numeric(12,2) NOT NULL,
        "new_total_payable" numeric(12,2) NOT NULL,
        "reason" text NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_mess_invoice_adjustments" PRIMARY KEY ("id"),
        CONSTRAINT "fk_mess_invoice_adjustments_invoice" FOREIGN KEY ("invoice_id")
          REFERENCES "mess_invoices"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_mess_invoice_adjustments_user" FOREIGN KEY ("adjusted_by_user_id")
          REFERENCES "users"("id") ON DELETE RESTRICT
      );
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_mess_invoice_adjustments_invoice_id" ON "mess_invoice_adjustments" ("invoice_id");
    `);

    await queryRunner.query(`
      CREATE TABLE "mess_payment_verifications" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "invoice_id" uuid NOT NULL,
        "responsible_department" varchar(40) NOT NULL DEFAULT 'ACCOUNTS_DEPARTMENT',
        "authorized_by_name" varchar(150) NOT NULL,
        "recorded_by_user_id" uuid NOT NULL,
        "payment_channel" varchar(30) NOT NULL,
        "bank_transaction_ref" varchar(100) NOT NULL,
        "amount_verified" numeric(12,2) NOT NULL,
        "paid_at" timestamptz NOT NULL,
        "verified_at" timestamptz NOT NULL,
        "remarks" text NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_mess_payment_verifications" PRIMARY KEY ("id"),
        CONSTRAINT "uq_mess_payment_verifications_invoice_id" UNIQUE ("invoice_id"),
        CONSTRAINT "fk_mess_payment_verifications_invoice" FOREIGN KEY ("invoice_id")
          REFERENCES "mess_invoices"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_mess_payment_verifications_recorded_by" FOREIGN KEY ("recorded_by_user_id")
          REFERENCES "users"("id") ON DELETE RESTRICT,
        CONSTRAINT "chk_mess_payment_verifications_dept" CHECK ("responsible_department" IN ('ACCOUNTS_DEPARTMENT', 'MESS_DEPARTMENT', 'DD_HOSTELS')),
        CONSTRAINT "chk_mess_payment_verifications_channel" CHECK ("payment_channel" IN ('ASKARI_BANK', 'ONE_BILL', 'OTHER_BANK'))
      );
    `);

    await queryRunner.query(`
      CREATE TABLE "mess_menus" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "hostel_id" uuid NOT NULL,
        "day_of_week" varchar(15) NOT NULL,
        "meal_type" varchar(15) NOT NULL,
        "start_time" varchar(5) NOT NULL,
        "end_time" varchar(5) NOT NULL,
        "items" jsonb NOT NULL,
        "notes" text NULL,
        "updated_by_user_id" uuid NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_mess_menus" PRIMARY KEY ("id"),
        CONSTRAINT "uq_mess_menus_hostel_day_meal" UNIQUE ("hostel_id", "day_of_week", "meal_type"),
        CONSTRAINT "fk_mess_menus_hostel" FOREIGN KEY ("hostel_id")
          REFERENCES "hostels"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_mess_menus_updated_by" FOREIGN KEY ("updated_by_user_id")
          REFERENCES "users"("id") ON DELETE SET NULL,
        CONSTRAINT "chk_mess_menus_day_of_week" CHECK ("day_of_week" IN ('MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY')),
        CONSTRAINT "chk_mess_menus_meal_type" CHECK ("meal_type" IN ('BREAKFAST', 'LUNCH', 'DINNER'))
      );
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_mess_menus_hostel_id" ON "mess_menus" ("hostel_id");
    `);

    await queryRunner.query(`
      CREATE TABLE "mess_feedback" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "student_id" uuid NOT NULL,
        "hostel_id" uuid NOT NULL,
        "meal_date" date NOT NULL,
        "meal_type" varchar(15) NOT NULL,
        "category" varchar(30) NOT NULL,
        "rating" smallint NOT NULL,
        "comment" text NULL,
        "status" varchar(20) NOT NULL DEFAULT 'SUBMITTED',
        "reviewed_by_user_id" uuid NULL,
        "reviewed_at" timestamptz NULL,
        "staff_remarks" text NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_mess_feedback" PRIMARY KEY ("id"),
        CONSTRAINT "fk_mess_feedback_student" FOREIGN KEY ("student_id")
          REFERENCES "students"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_mess_feedback_hostel" FOREIGN KEY ("hostel_id")
          REFERENCES "hostels"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_mess_feedback_reviewed_by" FOREIGN KEY ("reviewed_by_user_id")
          REFERENCES "users"("id") ON DELETE SET NULL,
        CONSTRAINT "chk_mess_feedback_rating" CHECK ("rating" BETWEEN 1 AND 5),
        CONSTRAINT "chk_mess_feedback_meal_type" CHECK ("meal_type" IN ('BREAKFAST', 'LUNCH', 'DINNER')),
        CONSTRAINT "chk_mess_feedback_category" CHECK ("category" IN ('FOOD_QUALITY', 'QUANTITY', 'HYGIENE', 'MENU_VARIETY')),
        CONSTRAINT "chk_mess_feedback_status" CHECK ("status" IN ('SUBMITTED', 'REVIEWED', 'ADDRESSED'))
      );
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_mess_feedback_hostel_meal_date" ON "mess_feedback" ("hostel_id", "meal_date");
      CREATE INDEX "idx_mess_feedback_student_created" ON "mess_feedback" ("student_id", "created_at");
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "mess_feedback";`);
    await queryRunner.query(`DROP TABLE IF EXISTS "mess_menus";`);
    await queryRunner.query(`DROP TABLE IF EXISTS "mess_payment_verifications";`);
    await queryRunner.query(`DROP TABLE IF EXISTS "mess_invoice_adjustments";`);
    await queryRunner.query(`DROP TABLE IF EXISTS "mess_invoices";`);
    await queryRunner.query(
      `DELETE FROM "system_settings" WHERE "key" = 'mess_billing_policy';`,
    );
  }
}
