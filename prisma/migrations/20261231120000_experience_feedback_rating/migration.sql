-- Звёзды оценки визита: реакция «понравилось/нормально/нет» не хранит их число.
ALTER TABLE "Experience" ADD COLUMN "feedbackRating" INTEGER;
