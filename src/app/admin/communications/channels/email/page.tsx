import { EMAIL_SCENARIO_REGISTRY } from "@/features/email-studio/lib/email-scenario-registry";
import { EmailTemplatesPageClient } from "@/components/admin/email-studio/EmailTemplatesPageClient";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const audienceLabels = {
  USER: "Семья / аккаунт",
  BUSINESS: "Бизнес",
  ADMIN: "Администрация",
  GUEST: "Гость",
  MIXED: "По аудитории рассылки",
  UNKNOWN: "Не определено",
};

export default function AdminChannelsEmailPage() {
  return (
    <>
      <EmailTemplatesPageClient />
      <section className="mx-auto w-full max-w-7xl px-4 pb-8" aria-labelledby="email-scenarios-heading">
        <h2 id="email-scenarios-heading" className="text-xl font-semibold">Реестр email-сценариев</h2>
        <p className="mb-4 mt-2 text-sm text-muted-foreground">
          Источник — код отправки и реестр уведомлений. Каналы по умолчанию не доказывают фактическую доставку.
          Типы Email Studio служат для редактирования и тестовой отправки; их публикация пока не заменяет рабочий шаблон.
        </p>
        {([
          ["DIRECT", "Прямые письма"],
          ["PLAN", "План — отдельные сценарии"],
          ["NOTIFICATION", "Зарегистрированные типы уведомлений"],
          ["UNREGISTERED", "Типы без определения в реестре"],
        ] as const).map(([kind, label]) => {
          const rows = EMAIL_SCENARIO_REGISTRY.filter((item) => item.kind === kind);
          return (
            <details key={kind} className="mb-3 rounded-lg border p-3" open={kind === "DIRECT"}>
              <summary className="cursor-pointer font-medium">{label} ({rows.length})</summary>
              <div className="mt-3 divide-y">
                {rows.map((item) => (
                  <div key={item.id} className="py-3 text-sm">
                    <p className="font-medium">{item.title} · {audienceLabels[item.audience]}</p>
                    <p>{item.trigger}</p>
                    <p className="text-muted-foreground">{item.policy}</p>
                    <p>{item.template}{item.scenarioKey ? ` · ${item.scenarioKey}` : ""}</p>
                    <p className="text-muted-foreground">
                      {item.studioType ? `Тип в редакторе: ${item.studioType} (не связан с отправкой)` : "Прямая связь с редактором не подтверждена"}
                    </p>
                    <p className="break-all font-mono text-xs text-muted-foreground">{item.source}</p>
                  </div>
                ))}
              </div>
            </details>
          );
        })}
      </section>
    </>
  );
}
