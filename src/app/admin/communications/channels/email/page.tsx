import { EMAIL_SCENARIO_REGISTRY } from "@/features/email-studio/lib/email-scenario-registry";
import { EmailTemplatesPageClient } from "@/components/admin/email-studio/EmailTemplatesPageClient";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default function AdminChannelsEmailPage() {
  return (
    <>
      <EmailTemplatesPageClient />
      <section className="mx-auto w-full max-w-7xl px-4 pb-8" aria-labelledby="email-scenarios-heading">
        <h2 id="email-scenarios-heading" className="text-xl font-semibold">Реестр email-сценариев (аудит)</h2>
        <p className="mt-2 mb-4 text-sm text-muted-foreground">
          Это инвентаризация возможных сценариев из кода, а не список фактически отправляемых писем.
          Для уведомлений доступность канала EMAIL, адресаты и история отправки ещё не подтверждены.
          Реестр не меняет работу отправки и не публикует шаблоны.
        </p>
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted"><tr><th className="p-3">Сценарий</th><th className="p-3">Источник</th><th className="p-3">Статус проверки</th></tr></thead>
            <tbody>{EMAIL_SCENARIO_REGISTRY.map((item) => (
              <tr key={item.id} className="border-t">
                <td className="p-3">{item.title}</td>
                <td className="p-3 font-mono text-xs">{item.source}</td>
                <td className="p-3">{item.verification === "CODE_PATH" ? "Найден код отправки" : "Канал EMAIL не подтверждён"}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </section>
    </>
  );
}
