import { HomeHeading } from "@/features/city-home/components/HomeHeading";
import { StoryRings } from "./StoryRings";
import { resolvePublicStoryPresentation } from "../lib/resolvePublicStoryPresentation";
import type { StoryCollection } from "../types/story";
import { loadPublicStoryCollections } from "@/server/stories/loadPublicStoryCollections";
import { getPublicStoryIntentConfigs } from "@/server/stories/storyIntentConfig";

/** Canonical rail data in the public order. A failure only hides the rail. */
export async function loadStories(city: { cityId: string; citySlug: string }): Promise<StoryCollection[]> {
  try {
    const [canonicalStories, configs] = await Promise.all([
      loadPublicStoryCollections(city),
      getPublicStoryIntentConfigs(),
    ]);
    const todayConfig = configs.find((config) => config.intent === "today");
    return resolvePublicStoryPresentation(canonicalStories, {
      todayEnabled: todayConfig?.enabled !== false,
      orderByIntent: Object.fromEntries(configs.map((config) => [config.intent, config.order])),
    });
  } catch (error) {
    console.error("[stories] rail is unavailable", error);
    return [];
  }
}

/** Public stories on the home page. No stories, no block. Weather is in the header. */
export async function StoriesSection({
  storiesPromise,
  hideNews = false,
}: {
  /** Started by the page, so the rail streams in without delaying the first paint. */
  storiesPromise: Promise<StoryCollection[]>;
  /** The news row is already on the page: do not repeat the same articles as a story. */
  hideNews?: boolean;
}) {
  const stories = (await storiesPromise).filter((story) => !hideNews || story.intent !== "breaking_news");
  if (stories.length === 0) return null;
  return (
    <section aria-label="Истории" className="mt-11 lg:mt-16">
      <HomeHeading>Истории</HomeHeading>
      <div className="no-scrollbar -mx-6 mt-3.5 flex gap-4 overflow-x-auto px-6 py-[7px] [scrollbar-width:none] lg:-mx-[7px] lg:gap-6 lg:px-[7px]">
        <StoryRings stories={stories} />
      </div>
    </section>
  );
}
