-- 001_schema_and_constraint_verification.sql
-- Transactional database verification suite aligned 1:1 with Person 2's TypeORM Migrations #1-#8.
-- Runs cleanly on nust_hms_test inside BEGIN ... ROLLBACK without leaving test data behind.

BEGIN;

-- 1. Verify all 30 TypeORM domain tables + migrations table + PostGIS extension exist
DO $$
DECLARE
    v_table_count INTEGER;
    v_postgis_ext INTEGER;
BEGIN
    SELECT COUNT(*)::INTEGER INTO v_postgis_ext
    FROM pg_extension
    WHERE extname = 'postgis';

    IF v_postgis_ext <> 1 THEN
        RAISE EXCEPTION 'Expected postgis extension to be installed';
    END IF;

    SELECT COUNT(*)::INTEGER INTO v_table_count
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
      AND table_name IN (
        'migrations',
        'hostels', 'users', 'refresh_tokens', 'students',
        'audit_logs', 'floors', 'rooms', 'beds', 'room_allocations',
        'system_settings', 'hostel_geofences', 'attendance_records', 'attendance_attempts', 'attendance_corrections',
        'leave_requests', 'leave_extensions',
        'mess_invoices', 'mess_invoice_adjustments', 'mess_payment_verifications', 'mess_menus', 'mess_feedback',
        'maintenance_requests', 'maintenance_status_history', 'visitor_requests', 'vehicle_registrations',
        'complaints', 'announcements', 'notifications',
        'semester_freeze_requests', 'clearance_requests'
      );

    IF v_table_count <> 31 THEN
        RAISE EXCEPTION 'Expected 31 tables (30 domain + migrations), found %', v_table_count;
    END IF;
END $$;

-- 2. Verify system_settings UNIQUE(key) constraint works cleanly
DO $$
DECLARE
    v_rejected BOOLEAN := FALSE;
BEGIN
    INSERT INTO public.system_settings (key, value, description)
    VALUES ('db_verify_temp_key', '{"enabled":true}'::jsonb, 'Temporary verification row');

    BEGIN
        INSERT INTO public.system_settings (key, value, description)
        VALUES ('db_verify_temp_key', '{"enabled":false}'::jsonb, 'Duplicate key test');
    EXCEPTION WHEN unique_violation THEN
        v_rejected := TRUE;
    END;

    IF NOT v_rejected THEN
        RAISE EXCEPTION 'uq_system_settings_key failed to reject duplicate key';
    END IF;
END $$;

-- 3. PostGIS Geofence verification: inside, boundary-edge (ST_Covers), and outside
DO $$
DECLARE
    v_hostel_id UUID;
    v_inside BOOLEAN;
    v_edge BOOLEAN;
    v_outside BOOLEAN;
BEGIN
    INSERT INTO public.hostels (name, code, gender_type)
    VALUES ('DB Test Hostel', 'DBT1', 'MALE')
    RETURNING id INTO v_hostel_id;

    INSERT INTO public.hostel_geofences (hostel_id, boundary, is_active)
    VALUES (
        v_hostel_id,
        ST_SetSRID(ST_GeomFromText('POLYGON((72.989 33.6415, 72.991 33.6415, 72.991 33.643, 72.989 33.643, 72.989 33.6415))'), 4326),
        TRUE
    );

    SELECT
        ST_Covers(boundary, ST_SetSRID(ST_MakePoint(72.990, 33.6422), 4326)),
        ST_Covers(boundary, ST_SetSRID(ST_MakePoint(72.990, 33.6415), 4326)),
        ST_Covers(boundary, ST_SetSRID(ST_MakePoint(72.992, 33.6422), 4326))
    INTO v_inside, v_edge, v_outside
    FROM public.hostel_geofences
    WHERE hostel_id = v_hostel_id;

    IF NOT v_inside THEN
        RAISE EXCEPTION 'PostGIS inside point ST_Covers failed';
    END IF;
    IF NOT v_edge THEN
        RAISE EXCEPTION 'PostGIS exact boundary-edge ST_Covers failed';
    END IF;
    IF v_outside THEN
        RAISE EXCEPTION 'PostGIS outside point ST_Covers unexpectedly returned TRUE';
    END IF;
END $$;

-- 4. Room allocation partial unique guards, confidential grievance check, announcement scope check, and decimal arithmetic
DO $$
DECLARE
    v_hostel_id UUID;
    v_mgr_id UUID;
    v_stu_user_1 UUID;
    v_stu_user_2 UUID;
    v_student_1 UUID;
    v_student_2 UUID;
    v_floor_id UUID;
    v_room_id UUID;
    v_bed_1 UUID;
    v_bed_2 UUID;
    v_rejected BOOLEAN;
    v_daily NUMERIC(12,2);
BEGIN
    INSERT INTO public.hostels (name, code, gender_type)
    VALUES ('DB Guard Hostel', 'DBT2', 'MALE')
    RETURNING id INTO v_hostel_id;

    INSERT INTO public.users (identifier, full_name, password_hash, role, staff_title, assigned_hostel_id)
    VALUES ('dbt.mgr', 'DB Test Manager', '$2b$12$SyntheticHashPlaceholder000000000000000000000000001', 'HOSTEL_MANAGER', 'MANAGER', v_hostel_id)
    RETURNING id INTO v_mgr_id;

    INSERT INTO public.users (identifier, full_name, password_hash, role, assigned_hostel_id)
    VALUES ('990001', 'DB Test Student 1', '$2b$12$SyntheticHashPlaceholder000000000000000000000000002', 'STUDENT', v_hostel_id)
    RETURNING id INTO v_stu_user_1;

    INSERT INTO public.users (identifier, full_name, password_hash, role, assigned_hostel_id)
    VALUES ('990002', 'DB Test Student 2', '$2b$12$SyntheticHashPlaceholder000000000000000000000000003', 'STUDENT', v_hostel_id)
    RETURNING id INTO v_stu_user_2;

    INSERT INTO public.students (
        user_id, hostel_id, cms_id, gender, school, department, degree, semester,
        phone, email, permanent_address, present_address, guardian_name, guardian_contact, guardian_relationship, residency_status
    ) VALUES (
        v_stu_user_1, v_hostel_id, '990001', 'MALE', 'SEECS', 'CS', 'BS CS', 4,
        '+92-300-0000011', 's1@test.edu.pk', 'Addr 1', 'Hostel 1', 'G1', '+92-300-0000012', 'Father', 'ACTIVE'
    ) RETURNING id INTO v_student_1;

    INSERT INTO public.students (
        user_id, hostel_id, cms_id, gender, school, department, degree, semester,
        phone, email, permanent_address, present_address, guardian_name, guardian_contact, guardian_relationship, residency_status
    ) VALUES (
        v_stu_user_2, v_hostel_id, '990002', 'MALE', 'SEECS', 'CS', 'BS CS', 4,
        '+92-300-0000013', 's2@test.edu.pk', 'Addr 2', 'Hostel 2', 'G2', '+92-300-0000014', 'Father', 'ACTIVE'
    ) RETURNING id INTO v_student_2;

    INSERT INTO public.floors (hostel_id, floor_number, label)
    VALUES (v_hostel_id, 1, 'Floor 1') RETURNING id INTO v_floor_id;

    INSERT INTO public.rooms (hostel_id, floor_id, room_number, room_type, capacity)
    VALUES (v_hostel_id, v_floor_id, '101', 'DOUBLE', 2) RETURNING id INTO v_room_id;

    INSERT INTO public.beds (room_id, hostel_id, bed_label)
    VALUES (v_room_id, v_hostel_id, 'A') RETURNING id INTO v_bed_1;
    INSERT INTO public.beds (room_id, hostel_id, bed_label)
    VALUES (v_room_id, v_hostel_id, 'B') RETURNING id INTO v_bed_2;

    -- Allocate Bed A to Student 1
    INSERT INTO public.room_allocations (student_id, hostel_id, floor_id, room_id, bed_id, allocated_by_user_id, is_active)
    VALUES (v_student_1, v_hostel_id, v_floor_id, v_room_id, v_bed_1, v_mgr_id, TRUE);

    -- Second active bed for Student 1 must fail (uq_room_allocations_active_student)
    v_rejected := FALSE;
    BEGIN
        INSERT INTO public.room_allocations (student_id, hostel_id, floor_id, room_id, bed_id, allocated_by_user_id, is_active)
        VALUES (v_student_1, v_hostel_id, v_floor_id, v_room_id, v_bed_2, v_mgr_id, TRUE);
    EXCEPTION WHEN unique_violation THEN
        v_rejected := TRUE;
    END;
    IF NOT v_rejected THEN
        RAISE EXCEPTION 'uq_room_allocations_active_student failed to block second active bed for same student';
    END IF;

    -- Second student on occupied Bed A must fail (uq_room_allocations_active_bed)
    v_rejected := FALSE;
    BEGIN
        INSERT INTO public.room_allocations (student_id, hostel_id, floor_id, room_id, bed_id, allocated_by_user_id, is_active)
        VALUES (v_student_2, v_hostel_id, v_floor_id, v_room_id, v_bed_1, v_mgr_id, TRUE);
    EXCEPTION WHEN unique_violation THEN
        v_rejected := TRUE;
    END;
    IF NOT v_rejected THEN
        RAISE EXCEPTION 'uq_room_allocations_active_bed failed to block double occupancy of Bed A';
    END IF;

    -- ADMIN_GRIEVANCE with is_confidential_against_manager=false must fail (chk_complaints_confidential_grievance)
    v_rejected := FALSE;
    BEGIN
        INSERT INTO public.complaints (reference_code, student_id, hostel_id, category, is_confidential_against_manager, subject, description)
        VALUES ('CM-DBT-0001', v_student_1, v_hostel_id, 'ADMIN_GRIEVANCE', FALSE, 'Test', 'Must fail');
    EXCEPTION WHEN check_violation THEN
        v_rejected := TRUE;
    END;
    IF NOT v_rejected THEN
        RAISE EXCEPTION 'chk_complaints_confidential_grievance failed';
    END IF;

    -- UNIVERSITY_WIDE announcement with non-null hostel_id must fail (chk_announcements_scope_hostel)
    v_rejected := FALSE;
    BEGIN
        INSERT INTO public.announcements (title, body, scope, hostel_id, published_by_user_id)
        VALUES ('Test', 'Body', 'UNIVERSITY_WIDE', v_hostel_id, v_mgr_id);
    EXCEPTION WHEN check_violation THEN
        v_rejected := TRUE;
    END;
    IF NOT v_rejected THEN
        RAISE EXCEPTION 'chk_announcements_scope_hostel failed';
    END IF;

    -- Exact numeric(12,2) arithmetic check
    v_daily := ROUND(20700.00 / 31, 2);
    IF v_daily <> 667.74 THEN
        RAISE EXCEPTION 'Expected 667.74 daily rate, got %', v_daily;
    END IF;
END $$;

ROLLBACK;
