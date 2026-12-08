-- Normalisoi tallennetut EntraOid-arvot pieniksi kirjaimiksi. `entra_oid` on
-- kirjainkokoherkkä text-sarake, joten `resolveAimoUser`-upsertin
-- `ON CONFLICT ("entra_oid")` ei osuisi olemassa olevaan riviin, jos sama OID
-- saapuisi eri kirjainkoossa — tuloksena olisi käyttäjälle uusi tyhjä tili.
--
-- Rivi jätetään ennalleen, jos jokin toinen rivi normalisoituu samaksi arvoksi.
-- Duplikaatti on siinä tapauksessa syntynyt jo aiemmin, ja rivien yhdistäminen
-- vaatii omistajuustietojen (istunnon_tila, raportit) manuaalisen tarkistuksen.
-- Vertailu tehdään `lower()`-arvojen välillä molemmin puolin: pelkkä osuma
-- valmiiksi pienikirjaimiseen riviin ei riitä, koska myös kaksi eri tavalla
-- sekakirjaimista kopiota samasta GUIDista päivittyisivät samaksi arvoksi ja
-- rikkoisivat `aimo_users_entra_oid_unique`-rajoitteen kesken lauseen.
UPDATE "aimo_users" AS a
SET "entra_oid" = lower(a."entra_oid")
WHERE a."entra_oid" <> lower(a."entra_oid")
  AND NOT EXISTS (
    SELECT 1 FROM "aimo_users" AS b
    WHERE b."aimo_user_id" <> a."aimo_user_id"
      AND lower(b."entra_oid") = lower(a."entra_oid")
  );
