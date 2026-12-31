"use client";

import { AuthForm } from "./AuthForm";
import { AuthWindow } from "./AuthWindow";
import { useCurrentPath } from "@/hooks/useCurrentPath";

interface AuthRequiredModalProps {
  isOpen: boolean;
  onClose: () => void;
  reason?: "review" | "comment" | "business_request" | "chat" | "save" | "plan";
  entityName?: string;
}

export function AuthRequiredModal({
  isOpen,
  onClose,
  reason = "review",
  entityName,
}: AuthRequiredModalProps) {
  const currentPath = useCurrentPath();
  const getTitle = () => {
    switch (reason) {
      case "review":
        return "Войдите, чтобы оставить отзыв";
      case "comment":
        return "Войдите, чтобы оставить комментарий";
      case "business_request":
        return "Войдите, чтобы отправить заявку";
      case "chat":
        return "Войдите, чтобы начать чат";
      case "save":
        return "Войдите, чтобы сохранить";
      case "plan":
        return "Войдите, чтобы добавить в план";
      default:
        return "Войдите в аккаунт";
    }
  };

  const action = "Мы сохраним ваше действие и вернём вас к нему после входа.";
  const about = entityName ? `${reason === "review" ? "Отзыв о" : "Комментарий к"} «${entityName}». ` : "";

  return (
    <AuthWindow open={isOpen} onOpenChange={(open) => !open && onClose()} title={getTitle()}>
      <AuthForm
        embedded
        bleedCover
        hideCloseButton
        open={isOpen}
        onRequestClose={onClose}
        nextHref={currentPath}
        title={getTitle()}
        subtitle={about + action}
        postAuthSource="profile"
      />
    </AuthWindow>
  );
}
