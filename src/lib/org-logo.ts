import { useQuery } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import { getOrgLogoUrl } from "@/lib/api/images.functions";
import { isCloudinaryRef } from "@/lib/domain/cloudinary";
import { useMe } from "@/lib/session";

/** Older logos live in this Supabase Storage bucket; new ones go to Cloudinary. */
export const ORG_ASSETS_BUCKET = "org-assets";

/** A link to the company logo, or null when there is none. */
export function useOrgLogoUrl() {
  const me = useMe();
  const path = me.settings.logo_path;
  return useQuery({
    queryKey: ["org-logo", path],
    enabled: Boolean(path),
    staleTime: 50 * 60 * 1000,
    queryFn: async () => {
      if (isCloudinaryRef(path)) return (await getOrgLogoUrl()) ?? null;
      const { data, error } = await supabase.storage
        .from(ORG_ASSETS_BUCKET)
        .createSignedUrl(path!, 3600);
      if (error) return null;
      return data.signedUrl;
    },
  });
}
