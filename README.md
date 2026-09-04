# WerewolfArena — Loup-Garou on-chain avec narration vérifiée par consensus

## Le problème

Un jeu social type Loup-Garou/Mafia entièrement automatisé a besoin d'un
« narrateur » qui annonce les morts et fait vivre la partie. Si ce
narrateur est une IA classique, rien n'empêche un nœud malhonnête de :

- inventer une mort qui n'a pas eu lieu,
- révéler le rôle secret d'un joueur encore en vie (ce qui ruine la
  partie pour tout le monde),
- contredire ce qui a été raconté au tour précédent.

## La solution

WerewolfArena sépare strictement deux choses :

1. **Toute la logique de jeu est déterministe.** Qui vote pour qui, qui
   est éliminé (majorité des votes), qui gagne (tous les loups éliminés =
   village gagne ; loups ≥ villageois vivants = loups gagnent) : rien de
   tout cela ne passe par un LLM. Ce n'est **pas** une démo « l'IA décide
   de X ».
2. **L'IA n'écrit que la narration**, et son texte est vérifié par
   consensus via `gl.eq_principle.prompt_non_comparative` avant d'être
   accepté. Les validateurs ne checkent pas juste que le JSON a la bonne
   forme : ils vérifient que le chapitre généré est **fidèle aux faits
   réels** (le bon joueur, la bonne cause) et surtout **qu'il ne fuite le
   rôle secret d'aucun joueur encore vivant**. Un chapitre bien formé mais
   qui trahit un loup-garou vivant est rejeté, exactement comme un
   chapitre inventé le serait.

Les droits d'entrée sont escrowés à l'inscription (`join_game` est
`payable`) et redistribués par de vrais transferts (`emit_transfer`) au
camp gagnant en fin de partie.

## Comment ça marche

1. `create_game(entry_fee)` — n'importe qui peut créer une partie.
2. `join_game(game_id)` — chaque joueur paie le droit d'entrée (escrow
   réel dans le solde du contrat).
3. `start_game(game_id, werewolf_count)` — l'hôte lance la partie une fois
   assez de joueurs inscrits ; les rôles sont attribués de façon
   déterministe (voir limitation ci-dessous).
4. Boucle nuit/jour :
   - `submit_night_action` : les loups-garous désignent une cible.
   - `resolve_night` : élimination + narration vérifiée par consensus.
   - `submit_day_vote` : tous les vivants votent pour lyncher quelqu'un.
   - `resolve_day` : élimination + narration vérifiée par consensus.
5. Dès qu'un camp gagne, le contrat verse la cagnotte aux survivants du
   camp gagnant.

## Limitation connue (documentée volontairement)

L'attribution des rôles est déterministe (tri des adresses des joueurs),
pas issue d'une source d'aléa vérifiable. C'est un choix assumé pour
rester simple et 100% auditable sur ce testnet ; une vraie randomness
vérifiable (VRF ou équivalent) serait une amélioration naturelle mais
sort du périmètre de cette démonstration de la primitive de narration
vérifiée par consensus, qui est le cœur du contrat.

## Tests

`contracts/tests/test_werewolf_arena.py` (framework `gltest`, réponses LLM
mockées) couvre : l'escrow qui refuse un montant incorrect, une partie
complète à 4 joueurs où le village gagne, et le rejet d'une narration qui
fuiterait le rôle d'un joueur vivant.

```bash
pip install genlayer-test --break-system-packages
gltest run contracts/tests/test_werewolf_arena.py
```
