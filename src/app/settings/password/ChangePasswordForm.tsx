"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff } from "@/components/icons/solar";
import { toast } from "@/lib/toast";
import { SETTINGS_ERROR, SETTINGS_HINT, SETTINGS_INPUT, SETTINGS_LABEL, SETTINGS_PRIMARY } from "@/components/settings/settingsUi";
import { cn } from "@/lib/utils";

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Введите текущий пароль"),
    newPassword: z
      .string()
      .min(8, "Пароль должен содержать минимум 8 символов")
      .regex(/\d/u, "Пароль должен содержать хотя бы одну цифру"),
    confirmPassword: z.string().min(1, "Повторите новый пароль"),
  })
  .refine((values) => values.newPassword === values.confirmPassword, {
    message: "Пароли не совпадают",
    path: ["confirmPassword"],
  });

type ChangePasswordValues = z.infer<typeof changePasswordSchema>;

function PasswordField(props: {
  id: keyof ChangePasswordValues;
  label: string;
  error?: string;
  register: ReturnType<typeof useForm<ChangePasswordValues>>["register"];
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="space-y-2">
      <label htmlFor={props.id} className={SETTINGS_LABEL}>
        {props.label}
      </label>
      <div className="relative">
        <input
          id={props.id}
          type={visible ? "text" : "password"}
          autoComplete={
            props.id === "currentPassword" ? "current-password" : "new-password"
          }
          className={cn(SETTINGS_INPUT, "pr-14")}
          {...props.register(props.id)}
        />
        <button
          type="button"
          onClick={() => setVisible((value) => !value)}
          className="absolute inset-y-0 right-0 inline-flex w-14 cursor-pointer items-center justify-center rounded-2xl text-[#6F675F] outline-none focus-visible:ring-2 focus-visible:ring-[#EF8759]"
          aria-label={visible ? "Скрыть пароль" : "Показать пароль"}
        >
          {visible ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
        </button>
      </div>
      {props.error ? (
        <p className={SETTINGS_ERROR}>{props.error}</p>
      ) : null}
    </div>
  );
}

export function ChangePasswordForm() {
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ChangePasswordValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: {
      currentPassword: "",
      newPassword: "",
      confirmPassword: "",
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    const response = await fetch("/api/settings/password", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
      credentials: "include",
      body: JSON.stringify({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      }),
    });

    if (response.ok) {
      toast.success("Пароль изменён. Войдите снова.");
      reset();
      window.location.assign("/login?passwordChanged=1");
      return;
    }

    if (response.status === 401) {
      setError("currentPassword", {
        type: "server",
        message: "Неверный текущий пароль",
      });
      return;
    }

    toast.error("Не удалось изменить пароль");
  });

  return (
    <form
      onSubmit={onSubmit}
      className="space-y-6"
    >
      <div className="space-y-5">
        <PasswordField
          id="currentPassword"
          label="Текущий пароль"
          error={errors.currentPassword?.message}
          register={register}
        />

        <PasswordField
          id="newPassword"
          label="Новый пароль"
          error={errors.newPassword?.message}
          register={register}
        />

        <PasswordField
          id="confirmPassword"
          label="Повторите новый пароль"
          error={errors.confirmPassword?.message}
          register={register}
        />
      </div>

      <p className={SETTINGS_HINT}>
        После смены пароля все активные сеансы завершатся. Потребуется войти снова.
      </p>
      <button type="submit" disabled={isSubmitting} className={SETTINGS_PRIMARY}>
        {isSubmitting ? "Сохраняем…" : "Сохранить"}
      </button>
    </form>
  );
}
