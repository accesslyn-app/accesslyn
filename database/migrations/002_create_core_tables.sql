BEGIN;

-- =====================================================
-- ACCESSLYN DATABASE MIGRATION 002
-- Core Database Tables
-- =====================================================

CREATE TABLE public.profiles (
    id UUID PRIMARY KEY
        REFERENCES auth.users(id)
        ON DELETE CASCADE,

    full_name TEXT,

    role TEXT NOT NULL DEFAULT 'user'
        CHECK (role IN ('user', 'admin')),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.facilities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    name TEXT NOT NULL,

    description TEXT,

    category TEXT NOT NULL
        CHECK (
            category IN (
                'hospital',
                'clinic',
                'pharmacy',
                'medical_center',
                'other'
            )
        ),

    address TEXT,

    latitude DOUBLE PRECISION NOT NULL
        CHECK (latitude BETWEEN -90 AND 90),

    longitude DOUBLE PRECISION NOT NULL
        CHECK (longitude BETWEEN -180 AND 180),

    location extensions.geography(Point, 4326)
        GENERATED ALWAYS AS (
            extensions.ST_SetSRID(
                extensions.ST_MakePoint(longitude, latitude),
                4326
            )::extensions.geography
        ) STORED,

    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (
            status IN (
                'pending',
                'verified',
                'rejected'
            )
        ),

    created_by UUID REFERENCES public.profiles(id),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.accessibility_features (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    facility_id UUID NOT NULL
        REFERENCES public.facilities(id)
        ON DELETE CASCADE,

    feature_type TEXT NOT NULL
        CHECK (
            feature_type IN (
                'wheelchair_ramp',
                'elevator',
                'accessible_entrance',
                'accessible_toilet',
                'tactile_paving',
                'handrail',
                'accessible_parking'
            )
        ),

    is_available BOOLEAN NOT NULL DEFAULT FALSE,

    condition TEXT
        CHECK (
            condition IN (
                'good',
                'moderate',
                'poor',
                'unknown'
            )
        ),

    details JSONB NOT NULL DEFAULT '{}'::jsonb,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (facility_id, feature_type)
);

CREATE TABLE public.accessibility_reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    facility_id UUID NOT NULL
        REFERENCES public.facilities(id)
        ON DELETE CASCADE,

    user_id UUID NOT NULL
        REFERENCES public.profiles(id),

    feature_type TEXT NOT NULL,

    description TEXT NOT NULL,

    measurements JSONB NOT NULL DEFAULT '{}'::jsonb,

    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (
            status IN (
                'pending',
                'under_review',
                'verified',
                'rejected'
            )
        ),

    submitted_latitude DOUBLE PRECISION
        CHECK (submitted_latitude BETWEEN -90 AND 90),

    submitted_longitude DOUBLE PRECISION
        CHECK (submitted_longitude BETWEEN -180 AND 180),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.report_images (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    report_id UUID NOT NULL
        REFERENCES public.accessibility_reports(id)
        ON DELETE CASCADE,

    storage_path TEXT NOT NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.ai_verifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    report_id UUID NOT NULL UNIQUE
        REFERENCES public.accessibility_reports(id)
        ON DELETE CASCADE,

    model_name TEXT,

    confidence_score DOUBLE PRECISION
        CHECK (confidence_score BETWEEN 0 AND 1),

    is_consistent BOOLEAN,

    analysis_result JSONB NOT NULL DEFAULT '{}'::jsonb,

    verification_status TEXT NOT NULL DEFAULT 'pending'
        CHECK (
            verification_status IN (
                'pending',
                'approved',
                'rejected',
                'needs_review'
            )
        ),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.accessibility_ratings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    facility_id UUID NOT NULL UNIQUE
        REFERENCES public.facilities(id)
        ON DELETE CASCADE,

    overall_score DOUBLE PRECISION
        CHECK (overall_score BETWEEN 0 AND 100),

    ramp_score DOUBLE PRECISION
        CHECK (ramp_score BETWEEN 0 AND 100),

    entrance_score DOUBLE PRECISION
        CHECK (entrance_score BETWEEN 0 AND 100),

    elevator_score DOUBLE PRECISION
        CHECK (elevator_score BETWEEN 0 AND 100),

    tactile_paving_score DOUBLE PRECISION
        CHECK (tactile_paving_score BETWEEN 0 AND 100),

    calculated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    actor_id UUID
        REFERENCES public.profiles(id),

    action TEXT NOT NULL,

    entity_type TEXT NOT NULL,

    entity_id UUID,

    details JSONB NOT NULL DEFAULT '{}'::jsonb,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =====================================================
-- DATABASE INDEXES
-- =====================================================

CREATE INDEX idx_facilities_location
ON public.facilities
USING GIST (location);

CREATE INDEX idx_facilities_status
ON public.facilities (status);

CREATE INDEX idx_facilities_category
ON public.facilities (category);

CREATE INDEX idx_accessibility_features_facility
ON public.accessibility_features (facility_id);

CREATE INDEX idx_reports_facility
ON public.accessibility_reports (facility_id);

CREATE INDEX idx_reports_user
ON public.accessibility_reports (user_id);

CREATE INDEX idx_reports_status
ON public.accessibility_reports (status);

CREATE INDEX idx_report_images_report
ON public.report_images (report_id);

CREATE INDEX idx_audit_logs_actor
ON public.audit_logs (actor_id);


-- =====================================================
-- ENABLE ROW LEVEL SECURITY
-- =====================================================

ALTER TABLE public.profiles
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.facilities
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.accessibility_features
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.accessibility_reports
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.report_images
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.ai_verifications
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.accessibility_ratings
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.audit_logs
ENABLE ROW LEVEL SECURITY;

COMMIT;
