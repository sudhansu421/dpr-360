import { useQuery } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import { useMe } from "@/lib/session";

export const ORG_ASSETS_BUCKET = "org-assets";

/** A short-lived link to the company logo, or null when there is none. */
export function useOrgLogoUrl() {
  const me = useMe();
  const path = me.settings.logo_path;
  return useQuery({
    queryKey: ["org-logo", path],
    enabled: Boolean(path),
    staleTime: 50 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.storage
        .from(ORG_ASSETS_BUCKET)
        .createSignedUrl(path!, 3600);
      if (error) return null;
      return data.signedUrl;
    },
  });
}
