"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

import { SCENARIO_TEMPLATE, type TransactionalScenario } from "@/features/email-studio/lib/welcome-binding-policy";
type Version = { id: string; templateId: string; version: number; name: string; subject: string; eligible: boolean };
type Binding = { active: Version | null; versions: Version[] };
type Preview = { subject: string; html: string; versionId: string };

async function readJson<T>(response: Response): Promise<T> {
  const data = await response.json();
  if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : "Не удалось выполнить действие.");
  return data as T;
}

export function WelcomeBindingPanel({ scenario = "WELCOME_EMAIL" }: { scenario?: TransactionalScenario }) {
  const definition = SCENARIO_TEMPLATE[scenario];
  const endpoint = "/api/admin/email-templates/welcome-binding?scenario=" + scenario;
  const [binding, setBinding] = useState<Binding | null>(null);
  const [selected, setSelected] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [mobile, setMobile] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [previewError, setPreviewError] = useState("");

  const load = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      const data = await readJson<Binding>(await fetch(endpoint, { cache: "no-store" }));
      setBinding(data);
      setSelected(data.active?.eligible ? data.active.id : "");
    } catch (e) {
      setBinding(null);
      setError(e instanceof Error ? e.message : "Не удалось загрузить версии.");
    } finally { setBusy(false); }
  }, [endpoint]);
  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    setPreview(null);
    setPreviewError("");
    if (!selected) return;
    const controller = new AbortController();
    void fetch(`${endpoint}&previewVersionId=${encodeURIComponent(selected)}`, { cache: "no-store", signal: controller.signal })
      .then(readJson<Preview>)
      .then((data) => { if (!controller.signal.aborted) setPreview(data); })
      .catch((e: unknown) => { if (!controller.signal.aborted) setPreviewError(e instanceof Error ? e.message : "Нет предпросмотра."); });
    return () => controller.abort();
  }, [endpoint, selected]);

  async function change(versionId: string | null) {
    if (!binding || busy) return;
    if (!window.confirm(versionId
      ? "Активировать эту версию для новых писем этого сценария? Уже отправленные письма не изменятся."
      : "Отключить привязку и вернуть существующий резервный шаблон?")) return;
    setBusy(true);
    setError("");
    try {
      await readJson(await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ versionId, expectedVersionId: binding.active?.id ?? null }) }));
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось изменить привязку.");
    } finally { setBusy(false); }
  }

  const versions = binding?.active?.eligible && !binding.versions.some((v) => v.id === binding.active?.id)
    ? [binding.active, ...binding.versions] : binding?.versions ?? [];

  return (
    <section className="mx-auto mb-6 w-full max-w-7xl px-4" aria-labelledby={`${scenario}-binding-heading`}>
      <div className="space-y-4 rounded-lg border p-4">
        <h2 id={`${scenario}-binding-heading`} className="text-xl font-semibold">{definition.title}</h2>
        <p className="text-sm text-muted-foreground">Публикация создаёт неизменяемую версию. Только явная активация переключает отправку.</p>
        {binding && <p className="text-sm font-medium">Источник: {binding.active?.eligible
          ? `${binding.active.name} · версия ${binding.active.version}`
          : binding.active ? "Резервный шаблон (привязанная версия больше не совместима)" : "Существующий резервный шаблон"}</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex flex-wrap items-end gap-2">
          <label className="min-w-0 flex-1 text-sm">
            Опубликованная версия
            <select className="mt-1 block w-full rounded-md border bg-background p-2" value={selected}
              onChange={(e) => setSelected(e.target.value)} disabled={busy || !binding}>
              <option value="">Выберите версию</option>
              {versions.map((v) => <option key={v.id} value={v.id}>{v.name} · v{v.version}</option>)}
            </select>
          </label>
          <Button disabled={busy || !selected || preview?.versionId !== selected || binding?.active?.id === selected}
            onClick={() => void change(selected)}>Активировать</Button>
          <Button variant="outline" disabled={busy || !binding?.active} onClick={() => void change(null)}>Вернуть резервный</Button>
          <Button variant="outline" disabled={busy} onClick={() => void load()}>Обновить</Button>
        </div>
        {binding && versions.length === 0 && <p className="text-sm text-muted-foreground">Нет совместимых версий. Опубликуйте шаблон {definition.type} с кнопкой на переменную {definition.cta}. Старые версии нужно опубликовать заново.</p>}
        {previewError && <p role="alert" className="text-sm text-destructive">{previewError}</p>}
        {selected && !preview && !previewError && <p role="status" className="text-sm">Загрузка предпросмотра…</p>}
        {preview && preview.versionId === selected && <div className="space-y-2">
          <div className="flex gap-2">
            <Button size="sm" variant={!mobile ? "default" : "outline"} onClick={() => setMobile(false)}>Компьютер</Button>
            <Button size="sm" variant={mobile ? "default" : "outline"} onClick={() => setMobile(true)}>Телефон</Button>
          </div>
          <p className="text-sm">Тема: {preview.subject}</p>
          <iframe title="Предпросмотр опубликованной версии с тестовыми данными" sandbox=""
            srcDoc={preview.html} className={`mx-auto block h-[520px] max-w-full rounded-md border bg-white ${mobile ? "w-[360px]" : "w-full"}`} />
        </div>}
      </div>
    </section>
  );
}
