"use client";

/** Kept so existing imports keep working: toasts and dialogs now come from the premium popup system. */
export { PopupProvider as ToastProvider, useToast, usePopup, type ToastFn } from "./popup-provider";
