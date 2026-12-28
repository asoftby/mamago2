"use client";

import { useEffect, useState } from "react";
import { normalizeOtherPayerType } from "@/lib/business/registrationIdentity";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { FIELD, LABEL, SELECT, SUBMIT } from "@/components/business/shared/modalFields";
import { cn } from "@/lib/utils";

type PayerType = "LEGAL_ENTITY" | "SOLE_PROPRIETOR" | "SELF_EMPLOYED";
type Form = {
  payerType: PayerType; legalName: string; unp: string; legalAddress: string;
  bankName: string; bankCode: string; bankAccount: string;
  contactName: string; contactEmail: string; contactPhone: string;
  signatoryName: string; signatoryPosition: string; signatoryBasis: string;
};
const SOFT_FIELD = cn(FIELD, "bg-[#F6F1E9]");
const SOFT_SELECT = cn(SELECT, "bg-[#F6F1E9]");
const empty: Form = {
  payerType: "LEGAL_ENTITY", legalName: "", unp: "", legalAddress: "",
  bankName: "", bankCode: "", bankAccount: "", contactName: "", contactEmail: "",
  contactPhone: "", signatoryName: "", signatoryPosition: "", signatoryBasis: "",
};
type FieldName = keyof Omit<Form, "payerType">;
const LABELS: Record<FieldName, string> = {
  legalName: "Юридическое название / ФИО", unp: "УНП", legalAddress: "Юридический адрес",
  bankAccount: "Расчётный счёт (IBAN)", bankCode: "БИК", bankName: "Банк",
  contactEmail: "Email для документов", contactName: "Контактное лицо", contactPhone: "Телефон",
  signatoryName: "ФИО подписанта", signatoryPosition: "Должность", signatoryBasis: "Действует на основании",
};
/** Без этого счёт не выставить. */
const MAIN: FieldName[] = ["legalName", "unp", "legalAddress", "bankAccount", "bankCode", "bankName", "contactEmail"];
/** Юрлицу в актах нужен подписант; ИП и самозанятый подписывают сами. */
const SIGNATORY: FieldName[] = ["signatoryName", "signatoryPosition", "signatoryBasis"];
const EXTRA: FieldName[] = ["contactName", "contactPhone"];

export function CompanyRequisitesForm() {
  const [identityMode, setIdentityMode] = useState("BUSINESS");
  const [businessIdentity, setBusinessIdentity] = useState({ payerType: "UNSPECIFIED", legalName: "", unp: "" });
  const [form, setForm] = useState<Form>(empty);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    fetch("/api/business/billing/payer-profile", { cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw new Error("Не удалось загрузить реквизиты");
        return response.json();
      })
      .then(({ profile, businessIdentity, identityMode }) => {
        if (active) { setIdentityMode(identityMode); setBusinessIdentity(businessIdentity); }
        if (active && profile) setForm({ ...empty, ...Object.fromEntries(Object.keys(empty).map(key => [key, profile[key] ?? ""])), payerType: normalizeOtherPayerType(profile.payerType) } as Form);
      })
      .catch(() => { if (active) { setLoadFailed(true); setError("Не удалось загрузить реквизиты. Обновите страницу."); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  const own = identityMode === "BUSINESS";
  const legalEntity = (own ? businessIdentity.payerType : form.payerType) === "LEGAL_ENTITY";
  const visible = (names: FieldName[]) => names.filter(name => !own || !["legalName", "unp"].includes(name));
  const field = (name: FieldName) => {
    const required = !own && (name === "legalName" || (name === "unp" && form.payerType !== "SELF_EMPLOYED") || (name === "legalAddress" && form.payerType === "LEGAL_ENTITY"));
    return <label key={name} className={LABEL}>{LABELS[name]}{required ? " *" : ""}
      <Input className={SOFT_FIELD} value={form[name]} onChange={e => setForm(prev => ({ ...prev, [name]: e.target.value }))} required={required} maxLength={name === "legalAddress" ? 500 : name === "bankAccount" ? 64 : name === "bankCode" ? 30 : 200} type={name === "contactEmail" ? "email" : name === "contactPhone" ? "tel" : "text"} />
    </label>;
  };
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || identityMode === "LEGACY_REVIEW") return;
    setSaving(true); setError(null);
    try {
      const response = await fetch("/api/business/billing/payer-profile", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, identityMode, unp: form.unp || undefined, legalAddress: form.legalAddress || undefined }),
      });
      if (!response.ok) throw new Error("Проверьте реквизиты и повторите сохранение");
      toast.success("Реквизиты сохранены");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка сохранения");
    } finally { setSaving(false); }
  }
  return (
    <section className="space-y-4">
      <div className="space-y-1">
        <h2 className="t-section !m-0 text-[#141210]">Для счетов и актов</h2>
        {loading || loadFailed ? null : (
          <p className="text-[14px] text-[#8a8179]">
            {own ? `${businessIdentity.legalName || "Тип деятельности не уточнён"} · УНП ${businessIdentity.unp || "не указан"}` : "Оплачивает другое лицо"}
          </p>
        )}
      </div>
      {loading ? <p role="status">Загрузка реквизитов…</p> : (
        <form onSubmit={save} className="space-y-3">
          {identityMode === "LEGACY_REVIEW" && <p role="status" className="text-[14px] text-[#9B1C31]">Прежние реквизиты сохранены без изменений. Выберите ниже, кто оплачивает: «Моя компания» заменит название и УНП данными вашего бизнеса.</p>}
          {!own && <label className={LABEL}>Тип плательщика
            <select value={form.payerType} onChange={e => setForm(prev => ({ ...prev, payerType: e.target.value as PayerType }))} className={SOFT_SELECT}>
              <option value="LEGAL_ENTITY">Юридическое лицо</option><option value="SOLE_PROPRIETOR">ИП</option><option value="SELF_EMPLOYED">Самозанятый</option>
            </select>
          </label>}
          {visible(MAIN).map(field)}
          {legalEntity && SIGNATORY.map(field)}
          <details className="border-t border-[#EFE9DF]" open={identityMode === "LEGACY_REVIEW" || undefined}>
            <summary className="flex min-h-14 cursor-pointer items-center text-[16px] font-semibold text-[#0369A1]">Дополнительно</summary>
            <div className="space-y-3 pb-2">
              <label className={LABEL}>Кто оплачивает услуги mamaGo?
                <select value={identityMode} onChange={e => setIdentityMode(e.target.value)} className={SOFT_SELECT}>
                  {identityMode === "LEGACY_REVIEW" && <option value="LEGACY_REVIEW">Уточните плательщика</option>}
                  <option value="BUSINESS">Моя компания / я сам</option><option value="OTHER">Другое юридическое или физическое лицо</option>
                </select>
              </label>
              {EXTRA.map(field)}
              {!legalEntity && SIGNATORY.map(field)}
            </div>
          </details>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <button type="submit" disabled={saving || loadFailed || identityMode === "LEGACY_REVIEW"} className={SUBMIT}>{saving ? "Сохранение…" : "Сохранить реквизиты"}</button>
        </form>
      )}
    </section>
  );
}
