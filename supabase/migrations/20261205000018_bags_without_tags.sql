-- Bags no longer carry Halt tags (5 Dec 2026): the host scans the traveller's booking QR on their phone,
-- then photographs each bag. A bag is "Bag 1", "Bag 2"… of its booking; the photo in and out is the
-- record. tag_code stays for bags checked in with a tag before this change.
alter table public.bags alter column tag_code drop not null;
