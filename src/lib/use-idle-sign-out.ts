import { useEffect } from "react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";

const EVENTS = ["pointerdown", "keydown", "touchstart", "visibilitychange"] as const;

/** Signs the user out after `minutes` without activity (0 turns it off), as set in Settings. */
export function useIdleSignOut(minutes: number, enabled: boolean) {
  useEffect(() => {
    if (!enabled || !minutes || minutes <= 0) return;
    let last = Date.now();
    const touch = () => {
      last = Date.now();
    };
    EVENTS.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    const timer = window.setInterval(() => {
      if (Date.now() - last > minutes * 60_000) {
        window.clearInterval(timer);
        void supabase.auth
          .signOut()
          .then(() => toast.info("You were signed out after a period of inactivity."));
      }
    }, 30_000);
    return () => {
      window.clearInterval(timer);
      EVENTS.forEach((e) => window.removeEventListener(e, touch));
    };
  }, [minutes, enabled]);
}
