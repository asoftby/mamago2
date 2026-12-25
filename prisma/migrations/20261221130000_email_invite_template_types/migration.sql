-- Additive: no template or binding activation.
ALTER TYPE "EmailTemplateType" ADD VALUE IF NOT EXISTS 'BUSINESS_INVITE';
ALTER TYPE "EmailTemplateType" ADD VALUE IF NOT EXISTS 'FAMILY_INVITE';
