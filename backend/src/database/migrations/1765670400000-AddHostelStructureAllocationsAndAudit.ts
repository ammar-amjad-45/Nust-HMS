import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddHostelStructureAllocationsAndAudit1765670400000
  implements MigrationInterface
{
  name = 'AddHostelStructureAllocationsAndAudit1765670400000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "users"
        ADD COLUMN "phone" varchar(30) NULL,
        ADD COLUMN "email" varchar(150) NULL;
    `);

    await queryRunner.query(`
      CREATE TABLE "audit_logs" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "actor_user_id" uuid NULL,
        "actor_role" varchar(30) NULL,
        "action" varchar(100) NOT NULL,
        "entity_type" varchar(60) NOT NULL,
        "entity_id" uuid NULL,
        "hostel_id" uuid NULL,
        "previous_values" jsonb NULL,
        "new_values" jsonb NULL,
        "reason" text NULL,
        "result" varchar(20) NOT NULL DEFAULT 'SUCCESS',
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_audit_logs" PRIMARY KEY ("id"),
        CONSTRAINT "fk_audit_logs_actor_user" FOREIGN KEY ("actor_user_id")
          REFERENCES "users"("id") ON DELETE SET NULL,
        CONSTRAINT "fk_audit_logs_hostel" FOREIGN KEY ("hostel_id")
          REFERENCES "hostels"("id") ON DELETE SET NULL,
        CONSTRAINT "chk_audit_logs_result" CHECK ("result" IN ('SUCCESS', 'FAILURE'))
      );
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_audit_logs_created_at_desc" ON "audit_logs" ("created_at" DESC);
      CREATE INDEX "idx_audit_logs_actor_user_id" ON "audit_logs" ("actor_user_id");
      CREATE INDEX "idx_audit_logs_hostel_id" ON "audit_logs" ("hostel_id");
      CREATE INDEX "idx_audit_logs_action" ON "audit_logs" ("action");
      CREATE INDEX "idx_audit_logs_entity_type_id" ON "audit_logs" ("entity_type", "entity_id");
    `);

    await queryRunner.query(`
      CREATE TABLE "floors" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "hostel_id" uuid NOT NULL,
        "floor_number" smallint NOT NULL,
        "label" varchar(60) NOT NULL,
        "is_active" boolean NOT NULL DEFAULT true,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        "deleted_at" timestamptz NULL,
        CONSTRAINT "pk_floors" PRIMARY KEY ("id"),
        CONSTRAINT "uq_floors_hostel_number" UNIQUE ("hostel_id", "floor_number"),
        CONSTRAINT "fk_floors_hostel" FOREIGN KEY ("hostel_id")
          REFERENCES "hostels"("id") ON DELETE RESTRICT
      );
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_floors_hostel_id" ON "floors" ("hostel_id");
    `);

    await queryRunner.query(`
      CREATE TABLE "rooms" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "hostel_id" uuid NOT NULL,
        "floor_id" uuid NOT NULL,
        "room_number" varchar(30) NOT NULL,
        "room_type" varchar(30) NOT NULL,
        "capacity" smallint NOT NULL,
        "status" varchar(20) NOT NULL DEFAULT 'AVAILABLE',
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        "deleted_at" timestamptz NULL,
        CONSTRAINT "pk_rooms" PRIMARY KEY ("id"),
        CONSTRAINT "uq_rooms_hostel_number" UNIQUE ("hostel_id", "room_number"),
        CONSTRAINT "fk_rooms_hostel" FOREIGN KEY ("hostel_id")
          REFERENCES "hostels"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_rooms_floor" FOREIGN KEY ("floor_id")
          REFERENCES "floors"("id") ON DELETE RESTRICT,
        CONSTRAINT "chk_rooms_room_type" CHECK ("room_type" IN ('SINGLE', 'DOUBLE', 'TRIPLE', 'QUAD')),
        CONSTRAINT "chk_rooms_capacity" CHECK ("capacity" BETWEEN 1 AND 10),
        CONSTRAINT "chk_rooms_status" CHECK ("status" IN ('AVAILABLE', 'OCCUPIED', 'MAINTENANCE', 'INACTIVE'))
      );
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_rooms_hostel_id" ON "rooms" ("hostel_id");
      CREATE INDEX "idx_rooms_floor_id" ON "rooms" ("floor_id");
    `);

    await queryRunner.query(`
      CREATE TABLE "beds" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "room_id" uuid NOT NULL,
        "hostel_id" uuid NOT NULL,
        "bed_label" varchar(20) NOT NULL,
        "status" varchar(20) NOT NULL DEFAULT 'AVAILABLE',
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        "deleted_at" timestamptz NULL,
        CONSTRAINT "pk_beds" PRIMARY KEY ("id"),
        CONSTRAINT "uq_beds_room_label" UNIQUE ("room_id", "bed_label"),
        CONSTRAINT "fk_beds_room" FOREIGN KEY ("room_id")
          REFERENCES "rooms"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_beds_hostel" FOREIGN KEY ("hostel_id")
          REFERENCES "hostels"("id") ON DELETE RESTRICT,
        CONSTRAINT "chk_beds_status" CHECK ("status" IN ('AVAILABLE', 'OCCUPIED', 'MAINTENANCE', 'INACTIVE'))
      );
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_beds_room_id" ON "beds" ("room_id");
      CREATE INDEX "idx_beds_hostel_id" ON "beds" ("hostel_id");
    `);

    await queryRunner.query(`
      CREATE TABLE "room_allocations" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "student_id" uuid NOT NULL,
        "hostel_id" uuid NOT NULL,
        "floor_id" uuid NOT NULL,
        "room_id" uuid NOT NULL,
        "bed_id" uuid NOT NULL,
        "allocated_by_user_id" uuid NOT NULL,
        "released_by_user_id" uuid NULL,
        "allocated_at" timestamptz NOT NULL DEFAULT now(),
        "released_at" timestamptz NULL,
        "is_active" boolean NOT NULL DEFAULT true,
        "release_reason" varchar(120) NULL,
        "remarks" text NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_room_allocations" PRIMARY KEY ("id"),
        CONSTRAINT "fk_room_allocations_student" FOREIGN KEY ("student_id")
          REFERENCES "students"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_room_allocations_hostel" FOREIGN KEY ("hostel_id")
          REFERENCES "hostels"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_room_allocations_floor" FOREIGN KEY ("floor_id")
          REFERENCES "floors"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_room_allocations_room" FOREIGN KEY ("room_id")
          REFERENCES "rooms"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_room_allocations_bed" FOREIGN KEY ("bed_id")
          REFERENCES "beds"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_room_allocations_allocated_by" FOREIGN KEY ("allocated_by_user_id")
          REFERENCES "users"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_room_allocations_released_by" FOREIGN KEY ("released_by_user_id")
          REFERENCES "users"("id") ON DELETE SET NULL
      );
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_room_allocations_student_id" ON "room_allocations" ("student_id");
      CREATE INDEX "idx_room_allocations_hostel_id" ON "room_allocations" ("hostel_id");
      CREATE INDEX "idx_room_allocations_room_id" ON "room_allocations" ("room_id");
      CREATE INDEX "idx_room_allocations_bed_id" ON "room_allocations" ("bed_id");
      CREATE UNIQUE INDEX "uq_room_allocations_active_bed" ON "room_allocations" ("bed_id") WHERE "is_active" = true;
      CREATE UNIQUE INDEX "uq_room_allocations_active_student" ON "room_allocations" ("student_id") WHERE "is_active" = true;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "room_allocations";`);
    await queryRunner.query(`DROP TABLE IF EXISTS "beds";`);
    await queryRunner.query(`DROP TABLE IF EXISTS "rooms";`);
    await queryRunner.query(`DROP TABLE IF EXISTS "floors";`);
    await queryRunner.query(`DROP TABLE IF EXISTS "audit_logs";`);
    await queryRunner.query(`
      ALTER TABLE "users"
        DROP COLUMN IF EXISTS "email",
        DROP COLUMN IF EXISTS "phone";
    `);
  }
}
