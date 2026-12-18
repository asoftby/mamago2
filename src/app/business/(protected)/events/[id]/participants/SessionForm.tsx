"use client";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { changeSession } from "./sessionActions";

export function SessionForm(props: { canCancel: boolean; canTransfer: boolean; activityId: string; sessionId: string; expected: string; requestKey: string }) {
  const [message, submit, pending] = useActionState(changeSession, "");
  const [requestedCancel, setCancel] = useState(false);
  const cancel = !props.canTransfer || requestedCancel;
  return <details className="mt-4 text-sm">
    <summary className="cursor-pointer font-medium">{props.canTransfer ? (props.canCancel ? "Перенести или отменить сеанс" : "Перенести сеанс") : "Отменить сеанс"}</summary>
    <form action={submit} className="mt-3 grid max-w-md gap-3">
      <input type="hidden" name="activityId" value={props.activityId} />
      <input type="hidden" name="sessionId" value={props.sessionId} />
      <input type="hidden" name="expected" value={props.expected} />
      <input type="hidden" name="key" value={props.requestKey} />
      <label>Действие
        <select name="kind" className="block h-11 w-full rounded-md border px-3" onChange={e => setCancel(e.target.value === "CANCEL")}>
          {props.canTransfer && <option value="TRANSFER">Предложить новое время</option>}
          {props.canCancel && <option value="CANCEL">Отменить этот сеанс</option>}
        </select>
      </label>
      {!cancel && <label>Новое время по Минску<Input type="datetime-local" name="next" required /></label>}
      <p>Старое время исчезнет из расписания. Семьи получат уведомление с учётом их настроек. С гостями нужно связаться отдельно. Возвраты не оформляются автоматически.</p>
      {!cancel && <p>Семья сама принимает предложение. Места проверяются при согласии.</p>}
      <label key={String(cancel)}><input type="checkbox" name="confirm" required /> Подтверждаю {cancel ? "отмену" : "перенос"}</label>
      {message && <p role="alert">{message}</p>}
      <Button type="submit" disabled={pending}>{cancel ? "Отменить сеанс" : "Предложить перенос"}</Button>
    </form>
  </details>;
}
