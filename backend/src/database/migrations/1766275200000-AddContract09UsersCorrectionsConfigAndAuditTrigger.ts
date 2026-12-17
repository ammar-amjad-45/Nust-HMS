import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddContract09UsersCorrectionsConfigAndAuditTrigger1766275200000
  implements MigrationInterface
{
  name = 'AddContract09UsersCorrectionsConfigAndAuditTrigger1766275200000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "users"
      ADD COLUMN "confidential_complaints_authorized" boolean NOT NULL DEFAULT false;
    `);

    await queryRunner.query(`
      UPDATE "users"
      SET "confidential_complaints_authorized" = true
      WHERE "role" = 'SYSTEM_ADMIN' AND "deleted_at" IS NULL;
    `);

    await queryRunner.query(`
      CREATE TABLE "profile_correction_requests" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "reference_code" varchar(30) NOT NULL,
        "student_id" uuid NOT NULL,
        "hostel_id" uuid NULL,
        "field_key" varchar(60) NOT NULL,
        "field_label" varchar(120) NOT NULL,
        "field_category" varchar(20) NOT NULL,
        "current_value" text NULL,
        "requested_value" text NOT NULL,
        "requested_changes" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "reason" text NOT NULL,
        "attachment_urls" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "status" varchar(20) NOT NULL DEFAULT 'PENDING',
        "reviewed_by_user_id" uuid NULL,
        "review_remarks" text NULL,
        "reviewed_at" timestamptz NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        "deleted_at" timestamptz NULL,
        CONSTRAINT "pk_profile_correction_requests" PRIMARY KEY ("id"),
        CONSTRAINT "uq_profile_corrections_reference_code" UNIQUE ("reference_code"),
        CONSTRAINT "fk_profile_corrections_student" FOREIGN KEY ("student_id")
          REFERENCES "students"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_profile_corrections_hostel" FOREIGN KEY ("hostel_id")
          REFERENCES "hostels"("id") ON DELETE SET NULL,
        CONSTRAINT "fk_profile_corrections_reviewed_by" FOREIGN KEY ("reviewed_by_user_id")
          REFERENCES "users"("id") ON DELETE SET NULL,
        CONSTRAINT "chk_profile_corrections_category" CHECK ("field_category" IN ('ORDINARY', 'SENSITIVE')),
        CONSTRAINT "chk_profile_corrections_status" CHECK ("status" IN ('PENDING', 'APPROVED', 'REJECTED'))
      );
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_profile_corrections_student_created"
        ON "profile_correction_requests" ("student_id", "created_at");
      CREATE INDEX "idx_profile_corrections_hostel_category_status"
        ON "profile_correction_requests" ("hostel_id", "field_category", "status");
    `);

    await queryRunner.query(`
      INSERT INTO "system_settings" ("key", "value", "description")
      VALUES
        (
          'academic_session_policy',
          '{"sessionName":"Fall 2026","startDate":"2026-09-01","endDate":"2027-01-31","delayedClearanceDays":7}'::jsonb,
          'Active academic session window and delayed clearance SLA threshold'
        ),
        (
          'notification_channels_policy',
          '{"inAppEnabled":true,"emailEnabled":false,"smsEnabled":false}'::jsonb,
          'System-wide notification delivery channel toggles'
        )
      ON CONFLICT ("key") DO NOTHING;
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION "prevent_append_only_mutation"()
      RETURNS TRIGGER AS $$
      BEGIN
        RAISE EXCEPTION 'Table "%" is append-only; % operations are prohibited.', TG_TABLE_NAME, TG_OP
          USING ERRCODE = '55000';
      END;
      $$ LANGUAGE plpgsql;

      CREATE TRIGGER "trg_audit_logs_immutable"
      BEFORE UPDATE OR DELETE ON "audit_logs"
      FOR EACH ROW
      EXECUTE FUNCTION "prevent_append_only_mutation"();
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TRIGGER IF EXISTS "trg_audit_logs_immutable" ON "audit_logs";
      DROP FUNCTION IF EXISTS "prevent_append_only_mutation"();
    `);

    await queryRunner.query(`
      DELETE FROM "system_settings"
      WHERE "key" IN ('academic_session_policy', 'notification_channels_policy');
    `);

    await queryRunner.query(`
      DROP TABLE IF EXISTS "profile_correction_requests";
    `);

    await queryRunner.query(`
      ALTER TABLE "users"
      DROP COLUMN IF EXISTS "confidential_complaints_authorized";
    `);
  }
}
