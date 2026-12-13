import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitAuthAndStudents1765584000000 implements MigrationInterface {
    name = 'InitAuthAndStudents1765584000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
      CREATE TABLE "hostels" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "name" varchar(120) NOT NULL,
        "code" varchar(20) NOT NULL,
        "gender_type" varchar(10) NOT NULL,
        "is_active" boolean NOT NULL DEFAULT true,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        "deleted_at" timestamptz NULL,
        CONSTRAINT "pk_hostels" PRIMARY KEY ("id"),
        CONSTRAINT "uq_hostels_name" UNIQUE ("name"),
        CONSTRAINT "uq_hostels_code" UNIQUE ("code"),
        CONSTRAINT "chk_hostels_gender_type" CHECK ("gender_type" IN ('MALE', 'FEMALE'))
      );
    `);

        await queryRunner.query(`
      CREATE TABLE "users" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "identifier" varchar(100) NOT NULL,
        "full_name" varchar(150) NOT NULL,
        "password_hash" text NOT NULL,
        "role" varchar(30) NOT NULL,
        "staff_title" varchar(30) NULL,
        "assigned_hostel_id" uuid NULL,
        "status" varchar(20) NOT NULL DEFAULT 'ACTIVE',
        "last_login_at" timestamptz NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        "deleted_at" timestamptz NULL,
        CONSTRAINT "pk_users" PRIMARY KEY ("id"),
        CONSTRAINT "uq_users_identifier" UNIQUE ("identifier"),
        CONSTRAINT "fk_users_assigned_hostel" FOREIGN KEY ("assigned_hostel_id")
          REFERENCES "hostels"("id") ON DELETE SET NULL,
        CONSTRAINT "chk_users_role" CHECK ("role" IN ('STUDENT', 'HOSTEL_MANAGER', 'SYSTEM_ADMIN')),
        CONSTRAINT "chk_users_staff_title" CHECK ("staff_title" IS NULL OR "staff_title" IN ('MANAGER', 'CARETAKER', 'ADMIN')),
        CONSTRAINT "chk_users_status" CHECK ("status" IN ('ACTIVE', 'INACTIVE', 'SUSPENDED'))
      );
    `);

        await queryRunner.query(`
      CREATE INDEX "idx_users_assigned_hostel_id" ON "users" ("assigned_hostel_id");
    `);

        await queryRunner.query(`
      CREATE TABLE "refresh_tokens" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "user_id" uuid NOT NULL,
        "family_id" uuid NOT NULL,
        "token_hash" varchar(64) NOT NULL,
        "expires_at" timestamptz NOT NULL,
        "revoked_at" timestamptz NULL,
        "replaced_by_token_id" uuid NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_refresh_tokens" PRIMARY KEY ("id"),
        CONSTRAINT "uq_refresh_tokens_token_hash" UNIQUE ("token_hash"),
        CONSTRAINT "fk_refresh_tokens_user" FOREIGN KEY ("user_id")
          REFERENCES "users"("id") ON DELETE CASCADE
      );
    `);

        await queryRunner.query(`
      CREATE INDEX "idx_refresh_tokens_user_id" ON "refresh_tokens" ("user_id");
      CREATE INDEX "idx_refresh_tokens_family_id" ON "refresh_tokens" ("family_id");
    `);

        await queryRunner.query(`
      CREATE TABLE "students" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "user_id" uuid NOT NULL,
        "hostel_id" uuid NULL,
        "cms_id" varchar(50) NOT NULL,
        "photo_url" text NULL,
        "date_of_birth" date NULL,
        "gender" varchar(10) NOT NULL,
        "school" varchar(100) NOT NULL,
        "department" varchar(120) NOT NULL,
        "degree" varchar(120) NOT NULL,
        "semester" smallint NOT NULL,
        "phone" varchar(30) NOT NULL,
        "email" varchar(150) NOT NULL,
        "permanent_address" text NOT NULL,
        "present_address" text NOT NULL,
        "guardian_name" varchar(150) NOT NULL,
        "guardian_contact" varchar(30) NOT NULL,
        "guardian_relationship" varchar(50) NOT NULL,
        "residency_status" varchar(30) NOT NULL DEFAULT 'PENDING_ALLOCATION',
        "joining_date" date NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        "deleted_at" timestamptz NULL,
        CONSTRAINT "pk_students" PRIMARY KEY ("id"),
        CONSTRAINT "uq_students_user_id" UNIQUE ("user_id"),
        CONSTRAINT "uq_students_cms_id" UNIQUE ("cms_id"),
        CONSTRAINT "fk_students_user" FOREIGN KEY ("user_id")
          REFERENCES "users"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_students_hostel" FOREIGN KEY ("hostel_id")
          REFERENCES "hostels"("id") ON DELETE SET NULL,
        CONSTRAINT "chk_students_gender" CHECK ("gender" IN ('MALE', 'FEMALE')),
        CONSTRAINT "chk_students_semester" CHECK ("semester" >= 1 AND "semester" <= 12),
        CONSTRAINT "chk_students_residency_status" CHECK ("residency_status" IN ('PENDING_ALLOCATION', 'ACTIVE', 'FROZEN', 'CLEARED'))
      );
    `);

        await queryRunner.query(`
      CREATE INDEX "idx_students_hostel_id" ON "students" ("hostel_id");
    `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "students";`);
        await queryRunner.query(`DROP TABLE IF EXISTS "refresh_tokens";`);
        await queryRunner.query(`DROP TABLE IF EXISTS "users";`);
        await queryRunner.query(`DROP TABLE IF EXISTS "hostels";`);
    }
}