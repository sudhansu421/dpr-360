-- =====================================================================
-- Nirvanta (DPR 360) · Phase 8 · Images in Cloudinary
-- New DPR photos and company logos are uploaded to Cloudinary. Their
-- reference is stored as 'cloudinary:<public_id>' in the same columns
-- that hold Supabase Storage paths for older images, which keep working.
-- The app signs every upload on the server into the org's own folder
-- (nirvanta/<org_id>/...). These checks make sure a row can only point
-- to an image in its own org (and, for photos, its own DPR) folder.
-- No data changes; existing rows already pass.
-- Run after phases 1-7 (see database/README.md).
-- =====================================================================
begin;

alter table public.dpr_photos drop constraint photo_path_matches;
alter table public.dpr_photos add constraint photo_path_matches
  check (storage_path like org_id::text || '/' || project_id::text || '/' || dpr_id::text || '/%'
         or storage_path like 'cloudinary:nirvanta/' || org_id::text || '/dpr/'
                              || project_id::text || '/' || dpr_id::text || '/%');

alter table public.org_settings drop constraint logo_path_in_org_folder;
alter table public.org_settings add constraint logo_path_in_org_folder
  check (logo_path is null
         or logo_path like org_id::text || '/%'
         or logo_path like 'cloudinary:nirvanta/' || org_id::text || '/logo/%');

commit;
