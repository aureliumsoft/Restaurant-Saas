-- Add Essential to the plan enum (must be its own migration before data uses it on older Postgres).
ALTER TYPE "SubscriptionPlan" ADD VALUE IF NOT EXISTS 'ESSENTIAL';
