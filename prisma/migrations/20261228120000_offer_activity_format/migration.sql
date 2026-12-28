-- Формат занятия (офлайн/онлайн) для фильтра «Занятий».
ALTER TABLE "Offer" ADD COLUMN "activityFormat" "ActivityFormat" NOT NULL DEFAULT 'OFFLINE';
