# Navodila za delo z issueji in pull requesti

Ta navodila veljajo za AI agenta, ki implementira issue, in za ločenega agenta, ki pregleda pull request. Pred začetkom preberi opis issueja, pripadajoče komentarje, Issue Type in oznake. Če manjka ključna zahteva, jo zapiši v PR in predpostavko označi; ne izmišljaj si produkcijskega vedenja.

## Obseg dela glede na tip in velikost

- Issue Type `Bug` ali `Task` z oznako `size:small`: izvedi najmanjšo spremembo, ki reši zahtevo, in zaženi ustrezne ciljne preglede/teste. Ne razširjaj obsega.
- `Bug` ali `Task` z oznako `size:large`: pred spremembami objavi kratek načrt in seznam preverjanj v komentarju issueja ali PR-ja. Nato implementiraj po korakih in izvedi navedena preverjanja.
- `Feature`: pred implementacijo pripravi `spec`, `plan` in `tasks` ter jih objavi v PR-ju. Pri `size:small` naj bodo kratki; pri `size:large` razčleni delo na manjše preverljive korake. Človeška potrditev je obvezna ne glede na velikost.
- Če oznaka velikosti manjka ali sta prisotni obe (`size:small` in `size:large`), vprašaj vzdrževalca oziroma označi nejasnost v PR-ju. Ne ugibaj velikosti.
- Upoštevaj obstoječo arhitekturo, dokumentacijo in vzorce v projektu. Dodaj ali posodobi teste, kadar sprememba to zahteva. Ne uvajaj novih odvisnosti brez utemeljitve.

## Pull request in pregled

- Odpri en PR za en issue in ga poveži z `Closes #<številka>`.
- Pregled naj izvede ločena vloga/agent, ki ni pripravil sprememb. Preglej pravilnost, varnost, regresije, pokritost zahtev in rezultate CI. Pusti konkretne pripombe; ne odobri PR-ja z nerešenimi težavami.
- Implementacijski agent lahko popravi pregledne pripombe največ trikrat. Po tretjem neuspešnem poskusu ustavi samodejne spremembe, na PR dodaj `needs-human` in zapiši, kaj ostaja.
- Vsaka sprememba, ki sledi pregledu, mora znova prestati CI in jo mora pregledati ločen reviewer. Odobritev mora veljati za zadnjo različico.

## Združevanje

Samodejno združevanje je dovoljeno samo, kadar so hkrati izpolnjeni vsi pogoji:

1. Issue Type je `Bug` ali `Task` in issue ima `size:small`.
2. Ločen reviewer je potrdil zadnjo različico brez nerešenih pripomb ali zahtevanih sprememb.
3. Vsi zahtevani CI pregledi in merge queue preverjanja so uspešni.
4. PR nima oznake `needs-human` in ne spreminja občutljivih datotek.

Človeška odobritev je obvezna za vsak `Feature`, vsak `size:large` in vsak PR z `needs-human`. Samodejno združevanje je prav tako prepovedano, če PR spreminja agentova navodila/nastavitve (`AGENTS.md`, `SKILL.md`, `.mcp.json`, `.github/mcp.json`), GitHub Actions oziroma konfiguracijo cevovoda (`.github/workflows/**`) ali druge varnostne nastavitve. V teh primerih zahtevaj človeško odobritev zadnje različice.

Agent ne sme sam odstraniti `needs-human`, odobriti lastnega PR-ja ali obiti zaščit veje, zahtevanega pregleda, CI oziroma merge queue.
