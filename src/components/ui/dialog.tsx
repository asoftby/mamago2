"use client"

import * as React from "react"
import * as DialogPrimitive from "@radix-ui/react-dialog"

import { mobileBottomDialog, mobileBottomDialogOverlay } from "@/components/ui/overlay-layout"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { ModalCloseButton } from "@/components/ui/modal-close-button"

function Dialog({
  modal = true,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return (
    <DialogPrimitive.Root data-slot="dialog" modal={modal} {...props} />
  )
}

function DialogTrigger({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

/**
 * Только enter-анимация (data-[state=open]:animate-in) — сознательно без
 * exit-анимации на закрытии. @radix-ui/react-presence снимает компонент с
 * DOM только после события `animationend`, совпадающего с текущим
 * `animationName`; в этом стеке (Tailwind v4 + tw-animate-css) это событие
 * на закрытии ненадёжно доставляется, и Presence зависает в
 * `unmountSuspended` навсегда — а с ним не отрабатывает cleanup
 * DismissableLayer, который восстанавливает `body.style.pointerEvents`
 * (стек полностью блокируется). Без exit-класса `animationName` на
 * data-state=closed сразу становится "none", и Presence снимает компонент
 * синхронно, без ожидания — это штатный, документированный Radix-путь для
 * компонентов без exit-анимации, а не патч вокруг симптома.
 */
function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      data-slot="dialog-overlay"
      className={cn(
        "data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:pointer-events-none fixed inset-0 z-[60] bg-black/50 pointer-events-auto",
        mobileBottomDialogOverlay,
        className
      )}
      {...props}
    />
  )
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  dismissible = true,
  mobileSheet = true,
  onPointerDownOutside,
  onInteractOutside,
  onEscapeKeyDown,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  showCloseButton?: boolean
  /** false: закрытие только программно / кнопкой (не по оверлею и не по Escape). */
  dismissible?: boolean
  /** false: на телефоне тоже по центру (визарды, просмотр фото). */
  mobileSheet?: boolean
}) {
  const ariaDescribedBy = props["aria-describedby"]

  return (
    <DialogPortal data-slot="dialog-portal">
      <DialogOverlay />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        onPointerDownOutside={(e) => {
          if (!dismissible) e.preventDefault()
          onPointerDownOutside?.(e)
        }}
        onInteractOutside={(e) => {
          if (!dismissible) e.preventDefault()
          onInteractOutside?.(e)
        }}
        onEscapeKeyDown={(e) => {
          if (!dismissible) e.preventDefault()
          onEscapeKeyDown?.(e)
        }}
        className={cn(
          "bg-background data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:pointer-events-none data-[state=open]:zoom-in-95 fixed top-[50%] left-[50%] z-[70] grid w-full max-w-[calc(100%-2rem)] translate-x-[-50%] translate-y-[-50%] gap-4 rounded-lg border p-6 shadow-lg duration-200 outline-none pointer-events-auto sm:max-w-lg",
          className,
          mobileSheet && mobileBottomDialog
        )}
        {...props}
        aria-describedby={ariaDescribedBy ?? undefined}
      >
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close data-slot="dialog-close" asChild>
            <ModalCloseButton className="absolute top-4 right-4" />
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPortal>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-2 text-center sm:text-left", className)}
      {...props}
    />
  )
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean
}) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "flex flex-col-reverse gap-2 sm:flex-row sm:justify-end",
        className
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close asChild>
          <Button variant="outline">Close</Button>
        </DialogPrimitive.Close>
      )}
    </div>
  )
}

function DialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("text-lg leading-none font-semibold not-italic", className)}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn("text-muted-foreground text-sm", className)}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
}
