import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddComplaintsAnnouncementsAndNotifications1766102400000
  implements MigrationInterface
{
  name = 'AddComplaintsAnnouncementsAndNotifications1766102400000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "complaints" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "reference_code" varchar(30) NOT NULL,
        "student_id" uuid NOT NULL,
        "hostel_id" uuid NOT NULL,
        "category" varchar(30) NOT NULL,
        "is_confidential_against_manager" boolean NOT NULL DEFAULT false,
        "subject" varchar(200) NOT NULL,
        "description" text NOT NULL,
        "attachment_urls" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "status" varchar(20) NOT NULL DEFAULT 'SUBMITTED',
        "handled_by_user_id" uuid NULL,
        "handled_at" timestamptz NULL,
        "resolution_remarks" text NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        "deleted_at" timestamptz NULL,
        CONSTRAINT "pk_complaints" PRIMARY KEY ("id"),
        CONSTRAINT "uq_complaints_reference_code" UNIQUE ("reference_code"),
        CONSTRAINT "fk_complaints_student" FOREIGN KEY ("student_id")
          REFERENCES "students"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_complaints_hostel" FOREIGN KEY ("hostel_id")
          REFERENCES "hostels"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_complaints_handled_by" FOREIGN KEY ("handled_by_user_id")
          REFERENCES "users"("id") ON DELETE SET NULL,
        CONSTRAINT "chk_complaints_category" CHECK ("category" IN ('MESS_SERVICE', 'CLEANLINESS', 'AMENITIES', 'STAFF_BEHAVIOUR', 'ADMIN_GRIEVANCE', 'OTHER')),
        CONSTRAINT "chk_complaints_status" CHECK ("status" IN ('SUBMITTED', 'UNDER_REVIEW', 'RESOLVED', 'DISMISSED')),
        CONSTRAINT "chk_complaints_confidential_grievance" CHECK ("category" <> 'ADMIN_GRIEVANCE' OR "is_confidential_against_manager" = true)
      );
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_complaints_hostel_conf_status" ON "complaints" ("hostel_id", "is_confidential_against_manager", "status");
      CREATE INDEX "idx_complaints_student_created" ON "complaints" ("student_id", "created_at");
    `);

    await queryRunner.query(`
      CREATE TABLE "announcements" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "title" varchar(200) NOT NULL,
        "body" text NOT NULL,
        "scope" varchar(25) NOT NULL,
        "hostel_id" uuid NULL,
        "priority" varchar(20) NOT NULL DEFAULT 'NORMAL',
        "is_active" boolean NOT NULL DEFAULT true,
        "published_at" timestamptz NOT NULL DEFAULT now(),
        "expires_at" timestamptz NULL,
        "published_by_user_id" uuid NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        "deleted_at" timestamptz NULL,
        CONSTRAINT "pk_announcements" PRIMARY KEY ("id"),
        CONSTRAINT "fk_announcements_hostel" FOREIGN KEY ("hostel_id")
          REFERENCES "hostels"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_announcements_published_by" FOREIGN KEY ("published_by_user_id")
          REFERENCES "users"("id") ON DELETE RESTRICT,
        CONSTRAINT "chk_announcements_scope" CHECK ("scope" IN ('UNIVERSITY_WIDE', 'HOSTEL_SPECIFIC')),
        CONSTRAINT "chk_announcements_priority" CHECK ("priority" IN ('NORMAL', 'IMPORTANT', 'URGENT')),
        CONSTRAINT "chk_announcements_scope_hostel" CHECK (
          ("scope" = 'UNIVERSITY_WIDE' AND "hostel_id" IS NULL) OR
          ("scope" = 'HOSTEL_SPECIFIC' AND "hostel_id" IS NOT NULL)
        )
      );
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_announcements_scope_hostel_active_pub"
        ON "announcements" ("scope", "hostel_id", "is_active", "published_at" DESC);
    `);

    await queryRunner.query(`
      CREATE TABLE "notifications" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "user_id" uuid NOT NULL,
        "type" varchar(30) NOT NULL,
        "title" varchar(200) NOT NULL,
        "message" text NOT NULL,
        "reference_type" varchar(60) NULL,
        "reference_id" uuid NULL,
        "is_read" boolean NOT NULL DEFAULT false,
        "read_at" timestamptz NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_notifications" PRIMARY KEY ("id"),
        CONSTRAINT "fk_notifications_user" FOREIGN KEY ("user_id")
          REFERENCES "users"("id") ON DELETE RESTRICT,
        CONSTRAINT "chk_notifications_type" CHECK ("type" IN ('ATTENDANCE', 'LEAVE', 'MESS_BILLING', 'MAINTENANCE', 'VISITOR', 'VEHICLE', 'COMPLAINT', 'ANNOUNCEMENT', 'CLEARANCE', 'SYSTEM'))
      );
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_notifications_user_read_created"
        ON "notifications" ("user_id", "is_read", "created_at" DESC);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "notifications";`);
    await queryRunner.query(`DROP TABLE IF EXISTS "announcements";`);
    await queryRunner.query(`DROP TABLE IF EXISTS "complaints";`);
  }
}
