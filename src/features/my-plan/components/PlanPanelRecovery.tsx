"use client";

import React, { type ReactNode } from "react";

type CloseProps = { onClose: () => void };
const actionClass = "min-h-11 rounded-full border border-neutral-300 px-5 text-sm font-medium text-neutral-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2";

export function PlanPanelLoading({ onClose }: CloseProps) {
  return (
    <div className="flex min-h-[320px] flex-1 items-center justify-center">
      <div className="px-6 text-center">
        <div role="status">
          <div aria-hidden className="mx-auto mb-4 h-8 w-8 animate-spin rounded-full border-2 border-gray-300 border-t-primary motion-reduce:animate-none" />
          <p className="text-gray-600">Загружаем ваш план...</p>
        </div>
        <button type="button" className={actionClass} onClick={onClose}>Закрыть</button>
      </div>
    </div>
  );
}

export function PlanPanelLoadFailure({ onClose }: CloseProps) {
  return (
    <div className="flex min-h-[320px] flex-1 items-center justify-center px-6 text-center">
      <div className="max-w-sm">
        <div role="alert">
          <p className="text-lg font-semibold">Не удалось загрузить «Мой план»</p>
          <p className="mt-2 text-sm text-neutral-600">Закройте панель или обновите страницу и попробуйте снова.</p>
        </div>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <button type="button" className={actionClass} onClick={onClose}>Закрыть</button>
          <button type="button" className={actionClass} onClick={() => window.location.reload()}>Обновить страницу</button>
        </div>
      </div>
    </div>
  );
}

// Suspense only handles pending imports. A rejected React.lazy import is cached;
// keep the Radix shell alive and offer an explicit reload (never a reload loop).
export class PlanPanelErrorBoundary extends React.Component<CloseProps & { children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error("[MyPlanPanel] render/load failed", error);
  }

  render() {
    return this.state.failed
      ? <PlanPanelLoadFailure onClose={this.props.onClose} />
      : this.props.children;
  }
}
