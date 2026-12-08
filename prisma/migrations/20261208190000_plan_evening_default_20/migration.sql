-- New schedules only; preserve existing user preferences and next-run timestamps.
ALTER TABLE "UserNotificationSchedule" ALTER COLUMN "planEveningTime" SET DEFAULT '20:00';
