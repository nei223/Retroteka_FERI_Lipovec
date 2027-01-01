# AI issue-to-PR zanka

Repozitorij vsebuje pravila za agenta v [AGENTS.md](../AGENTS.md) in CI, ki se zažene ob pull requestu, posodobitvi `main` ter zahtevku merge queue. Nastavitev zunanjih storitev in pravil veje je vezana na GitHubov repozitorij in je ni mogoče shraniti v Git.

## Povezava agenta

V Pullfrog poveži pravi GitHubov repozitorij in nastavi sprožilec na omembo `@pullfrog` v issueju. V polje *Custom instructions* prilepi vsebino `AGENTS.md` oziroma nastavi, da Pullfrog prebere ta dokument. Agent naj odpre PR, povezan z issuejem. Za pregled konfiguriraj ločenega reviewer agenta/model; implementacijski agent ne sme pregledovati ali odobriti lastnega PR-ja.

Pred uporabo označi vsak issue z ustreznim GitHub *Issue Type* (`Bug`, `Feature` ali `Task`) ter natanko eno oznako `size:small` ali `size:large`. Oznaki velikosti dodaj v repozitorij, če še ne obstajata. Pregled in vodenje obsega sta opisana v `AGENTS.md`.

## GitHub nastavitve

V **Settings → Rules → Rulesets** (ali zaščiti veje `main`) nastavi:

- zahtevaj pull request za `main` in uspešne zahtevane CI preglede;
- omogoči *Merge queue* in izberi način združevanja;
- kot zahtevane statuse izberi `Lint`, `Build`, `Test`, `MegaLinter` in `Agent configuration security scan`;
- zahtevaj svež pregled za zadnji commit in blokiraj združevanje ob nerešenih preglednih pripomb.

V merge queue nastavi dovoljeno metodo združevanja, ki jo dopušča repozitorij. Workflow `.github/workflows/ci-cd.yml` vključuje `merge_group: checks_requested`, zato se preverjanja izvajajo tudi za začasno skupino merge queue. Uporabi **Merge when ready**, da PR vstopi v vrsto; GitHub ga združi po zahtevanih pregledih in uspešnih CI preverjanjih za merge group. Običajna nastavitev *Allow auto-merge* ne upravlja vej, ki uporabljajo merge queue.

Pravila GitHuba sama ne poznajo projektnih pravil `Issue Type` in `size:*`. Konfiguracija Pullfrog/reviewerja mora zato preveriti te podatke in zahtevati človeški pregled pri `Feature`, `size:large` in `needs-human`. Uporabi reviewerjevo dejansko GitHubovo odobritev kot zahtevani review status. Če integracija ne more zanesljivo preveriti pogojev, pusti auto-merge izklopljen in zahtevaj človeško odločitev.

## Ročni poseg

Vzdrževalec lahko kadarkoli zahteva spremembe, zapre PR, odstrani auto-merge ali ga združi ročno, če so pravila veje izpolnjena. Agent mora po največ treh neuspešnih krogih popravkov dodati `needs-human` in predati PR vzdrževalcu.
