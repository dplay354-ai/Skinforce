"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// =====================================================================
//  Небольшие помощники для таймеров и всплывающих сообщений.
//  Вынесены в отдельный файл, чтобы главный файл page.tsx был проще.
// =====================================================================

/** Запускает функцию через N миллисекунд. Все таймеры сами отменяются, если страницу закрыли. */
export function useLater() {
  const ids = useRef<number[]>([]);

  useEffect(() => {
    const list = ids.current;
    return () => list.forEach((id) => window.clearTimeout(id));
  }, []);

  return useCallback((fn: () => void, ms: number) => {
    ids.current.push(window.setTimeout(fn, ms));
  }, []);
}

/** Короткое всплывающее сообщение внизу экрана. */
export function useToast(): readonly [string | null, (text: string) => void] {
  const [toast, setToast] = useState<string | null>(null);
  const timer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current);
    },
    []
  );

  const show = useCallback((text: string) => {
    if (timer.current) window.clearTimeout(timer.current);
    setToast(text);
    timer.current = window.setTimeout(() => setToast(null), 2300);
  }, []);

  return [toast, show] as const;
}
