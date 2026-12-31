"use client";

import { ReputationLine } from "@/components/reputation/ReputationLine";
import { useAuthState } from "@/lib/auth/AuthProvider";
import { DISCUSSIONS_COUNT } from "./count";
import { DiscussionsSection } from "./DiscussionsSection";
import { DISCUSSIONS_ENABLED } from "./enabled";

/** На странице несколько материалов подряд: у каждого свой якорь, первый — обычный #talk. */
const anchorId = (articleId: string, primary: boolean) => (primary ? "talk" : `talk-${articleId}`);

/** «6 обсуждений» в шапке публикации, та же строка, что у событий. */
export function PublicationDiscussionsLink({ articleId, primary = true, className }: {
  articleId: string;
  primary?: boolean;
  className?: string;
}) {
  return (
    <ReputationLine
      discussionsCount={DISCUSSIONS_COUNT}
      discussionsHref={`#${anchorId(articleId, primary)}`}
      className={className}
    />
  );
}

/** «Обсуждения» под статьёй и Breaking News. */
export function PublicationDiscussions({ articleId, title, caption = null, primary = true }: {
  articleId: string;
  title: string;
  caption?: string | null;
  primary?: boolean;
}) {
  const { status } = useAuthState();
  if (!DISCUSSIONS_ENABLED) return null;
  return (
    <DiscussionsSection
      embedded
      subject="publication"
      primary={primary}
      id={anchorId(articleId, primary)}
      guest={status !== "authenticated"}
      place={{ name: title, caption, rating: null }}
    />
  );
}
