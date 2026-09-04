# { "Depends": "py-genlayer:1jb45aa8ynh2a9c9xn3b7qqh8sm5q93hwfp7jqmwsfhh8jpz09h6" }
from genlayer import *
from dataclasses import dataclass, field
import json
import typing

# ---------------------------------------------------------------------------
# WerewolfArena : un Loup-Garou / Mafia jouable on-chain.
#
# Principe de conception : TOUTE la logique de jeu qui peut être calculée
# sans ambiguïté (qui vote pour qui, qui est éliminé, qui gagne) est
# purement DÉTERMINISTE — elle ne passe jamais par un LLM. L'IA n'intervient
# que pour un rôle non-essentiel au résultat : écrire la narration
# (l'ambiance du village qui découvre un mort). Ce n'est PAS une démo
# générique "l'IA décide de X" : le consensus GenLayer sert précisément à
# vérifier, via `gl.eq_principle.prompt_non_comparative`, que cette
# narration reste fidèle à l'état réel du jeu ET qu'elle ne fuite aucune
# information secrète (rôle d'un joueur encore vivant). Un narrateur
# malhonnête qui inventerait une mort ou révélerait un loup-garou vivant
# voit sa proposition rejetée par les validateurs.
#
# Les droits d'entrée sont réellement mis en escrow (payable) et
# redistribués par de vrais transferts au camp gagnant en fin de partie.
# ---------------------------------------------------------------------------

WEREWOLF = "werewolf"
VILLAGER = "villager"


@allow_storage
@dataclass
class Player:
    address: Address
    role: str  # "werewolf" ou "villager" (assigné à start_game)
    alive: bool


@allow_storage
@dataclass
class Game:
    id: str
    host: Address
    entry_fee: u256
    status: str  # "lobby", "night", "day", "ended"
    round_number: u32
    player_order: list[Address]  # ordre d'inscription, sert de liste canonique
    night_votes: TreeMap[Address, Address]  # loup -> cible
    day_votes: TreeMap[Address, Address]  # votant -> cible
    winner: str  # "", "werewolves", "villagers"


class WerewolfArena(gl.Contract):
    games: TreeMap[str, Game]
    players: TreeMap[str, TreeMap[Address, Player]]  # game_id -> joueurs
    narrative_log: TreeMap[str, list[str]]  # game_id -> chapitres

    game_count: u32

    def __init__(self):
        pass

    # -----------------------------------------------------------------
    # Mise en place
    # -----------------------------------------------------------------

    @gl.public.write
    def create_game(self, entry_fee: int) -> str:
        if entry_fee < 0:
            raise gl.vm.UserError("entry_fee cannot be negative")

        game_id = f"game_{int(self.game_count)}"
        self.game_count = u32(int(self.game_count) + 1)

        self.games[game_id] = Game(
            id=game_id,
            host=gl.message.sender_address,
            entry_fee=u256(entry_fee),
            status="lobby",
            round_number=u32(0),
            player_order=[],
            night_votes=TreeMap(),
            day_votes=TreeMap(),
            winner="",
        )
        self.players[game_id] = TreeMap()
        self.narrative_log[game_id] = []
        return game_id

    @gl.public.write.payable
    def join_game(self, game_id: str) -> bool:
        if game_id not in self.games:
            raise gl.vm.UserError("game not found")
        g = self.games[game_id]
        if g.status != "lobby":
            raise gl.vm.UserError("game already started")
        if gl.message.value != int(g.entry_fee):
            raise gl.vm.UserError("must send exactly the entry fee")

        sender = gl.message.sender_address
        table = self.players[game_id]
        if sender in table:
            raise gl.vm.UserError("already joined")

        table[sender] = Player(address=sender, role="", alive=True)
        self.players[game_id] = table

        order = list(g.player_order)
        order.append(sender)
        g.player_order = order
        self.games[game_id] = g
        return True

    @gl.public.write
    def start_game(self, game_id: str, werewolf_count: int) -> bool:
        if game_id not in self.games:
            raise gl.vm.UserError("game not found")
        g = self.games[game_id]
        if gl.message.sender_address != g.host:
            raise gl.vm.UserError("only the host can start the game")
        if g.status != "lobby":
            raise gl.vm.UserError("game already started")

        players_count = len(g.player_order)
        if players_count < 4:
            raise gl.vm.UserError("need at least 4 players")
        if werewolf_count < 1 or werewolf_count >= players_count - 1:
            raise gl.vm.UserError("invalid werewolf_count for this player count")

        # Attribution des rôles — DÉTERMINISTE (pas de LLM ici).
        # Simplification assumée pour ce testnet : les joueurs sont triés
        # par adresse (imprévisible en pratique) et les `werewolf_count`
        # premiers deviennent loups-garous. Documenté comme limitation
        # connue dans le README (une vraie randomness vérifiable serait
        # une amélioration future, hors scope de ce contrat de démo).
        sorted_addrs = sorted(g.player_order, key=lambda a: str(a))
        werewolves = set(sorted_addrs[:werewolf_count])

        table = self.players[game_id]
        for addr in g.player_order:
            p = table[addr]
            p.role = WEREWOLF if addr in werewolves else VILLAGER
            table[addr] = p
        self.players[game_id] = table

        g.status = "night"
        g.round_number = u32(1)
        self.games[game_id] = g
        return True

    # -----------------------------------------------------------------
    # Boucle de jeu
    # -----------------------------------------------------------------

    @gl.public.write
    def submit_night_action(self, game_id: str, target: Address) -> bool:
        g = self._require_game(game_id)
        if g.status != "night":
            raise gl.vm.UserError("not the night phase")
        sender = gl.message.sender_address
        table = self.players[game_id]
        self._require_alive(table, sender, "only living players can act")
        if table[sender].role != WEREWOLF:
            raise gl.vm.UserError("only werewolves act at night")
        self._require_alive(table, target, "target must be alive")

        votes = g.night_votes
        votes[sender] = target
        g.night_votes = votes
        self.games[game_id] = g
        return True

    @gl.public.write
    def resolve_night(self, game_id: str) -> str:
        g = self._require_game(game_id)
        if g.status != "night":
            raise gl.vm.UserError("not the night phase")

        table = self.players[game_id]
        victim = self._majority_target(g.night_votes, table)

        chapter = self._narrate_and_apply(
            game_id, g, table, victim, cause="attacked during the night"
        )

        g.night_votes = TreeMap()
        winner = self._check_winner(table)
        if winner:
            g = self.games[game_id]
            g.status = "ended"
            g.winner = winner
            self.games[game_id] = g
            self._payout(game_id, g, winner)
        else:
            g = self.games[game_id]
            g.status = "day"
            self.games[game_id] = g
        return chapter

    @gl.public.write
    def submit_day_vote(self, game_id: str, target: Address) -> bool:
        g = self._require_game(game_id)
        if g.status != "day":
            raise gl.vm.UserError("not the day phase")
        sender = gl.message.sender_address
        table = self.players[game_id]
        self._require_alive(table, sender, "only living players can vote")
        self._require_alive(table, target, "target must be alive")

        votes = g.day_votes
        votes[sender] = target
        g.day_votes = votes
        self.games[game_id] = g
        return True

    @gl.public.write
    def resolve_day(self, game_id: str) -> str:
        g = self._require_game(game_id)
        if g.status != "day":
            raise gl.vm.UserError("not the day phase")

        table = self.players[game_id]
        eliminated = self._majority_target(g.day_votes, table)

        chapter = self._narrate_and_apply(
            game_id, g, table, eliminated, cause="lynched by the village vote"
        )

        g.day_votes = TreeMap()
        winner = self._check_winner(table)
        if winner:
            g = self.games[game_id]
            g.status = "ended"
            g.winner = winner
            self.games[game_id] = g
            self._payout(game_id, g, winner)
        else:
            g = self.games[game_id]
            g.status = "night"
            g.round_number = u32(int(g.round_number) + 1)
            self.games[game_id] = g
        return chapter

    # -----------------------------------------------------------------
    # Narration vérifiée par consensus
    # -----------------------------------------------------------------

    def _narrate_and_apply(
        self,
        game_id: str,
        g: Game,
        table: TreeMap[Address, Player],
        victim: typing.Optional[Address],
        cause: str,
    ) -> str:
        if victim is None:
            # Égalité de votes : personne n'est éliminé ce tour-ci.
            chapter = "The village argued through the night, but no clear verdict was reached. No one was eliminated this round."
            log = self.narrative_log[game_id]
            log.append(chapter)
            self.narrative_log[game_id] = log
            return chapter

        victim_player = table[victim]
        alive_villagers_public = [
            str(a) for a in g.player_order if table[a].alive and a != victim
        ]
        history = self.narrative_log[game_id]
        history_text = "\n".join(f"- {c}" for c in history[-3:]) or "(no previous chapters)"

        def leader_fn() -> str:
            prompt = f"""
You are the narrator of an on-chain social deduction game (Werewolf/Mafia).

Write ONE short, dramatic paragraph (3-5 sentences) describing how the
following player was eliminated this round. Ground it ONLY in the facts
given below — invent atmosphere, not facts.

Eliminated player: {victim}
Cause of elimination: {cause}
Round number: {int(g.round_number)}

Players still alive after this elimination (do NOT reveal any of their
secret roles, only that they survived): {alive_villagers_public}

Previous chapters (for continuity, do not contradict them):
{history_text}

STRICT RULES:
- Never reveal or hint at the secret role ("werewolf" or "villager") of
  any player who is still alive.
- You MAY state the eliminated player's role only if it is dramatically
  natural to reveal an eliminated player's identity (this is standard in
  Werewolf games), but do not speculate about anyone else's role.
- Do not invent additional deaths, players, or events not listed above.

Respond ONLY with a JSON object: {{"chapter": "<the paragraph>"}}
"""
            result = gl.nondet.exec_prompt(prompt, response_format="json")
            return json.dumps(result, sort_keys=True)

        result_str = gl.eq_principle.prompt_non_comparative(
            leader_fn,
            task=(
                "Verify that a narrated elimination chapter for an on-chain "
                "Werewolf game is factually grounded in the provided game "
                "state and does not leak secret information."
            ),
            criteria=f"""
The output must be a JSON object with exactly one key, "chapter", holding
a short narrative paragraph.

The chapter must correctly identify that the eliminated player is
"{victim}" and must be consistent with the stated cause: "{cause}".

The chapter must NOT state or clearly imply the secret role ("werewolf"
or "villager") of any player other than the eliminated player
"{victim}". In particular it must not imply that any player in this
list is a werewolf or a villager: {alive_villagers_public}.

The chapter must not introduce deaths, players, or events that are not
part of the given facts, and must not contradict the previous chapters
provided as context.

Reject the output if it leaks a living player's role, invents facts, or
contradicts prior chapters — even if the JSON is well-formed.
""",
        )

        parsed = json.loads(result_str)
        chapter = str(parsed.get("chapter", "")).strip()
        if not chapter:
            chapter = f"{victim} was eliminated ({cause})."

        victim_player.alive = False
        table[victim] = victim_player
        self.players[game_id] = table

        log = self.narrative_log[game_id]
        log.append(chapter)
        self.narrative_log[game_id] = log
        return chapter

    # -----------------------------------------------------------------
    # Aides déterministes
    # -----------------------------------------------------------------

    def _majority_target(
        self,
        votes: TreeMap[Address, Address],
        table: TreeMap[Address, Player],
    ) -> typing.Optional[Address]:
        tally: dict[str, int] = {}
        for target in votes.values():
            key = str(target)
            tally[key] = tally.get(key, 0) + 1
        if not tally:
            return None
        best_count = max(tally.values())
        leaders = [k for k, v in tally.items() if v == best_count]
        if len(leaders) != 1:
            return None  # égalité -> personne n'est éliminé
        for addr in table.keys():
            if str(addr) == leaders[0]:
                return addr
        return None

    def _check_winner(self, table: TreeMap[Address, Player]) -> str:
        alive_werewolves = 0
        alive_villagers = 0
        for p in table.values():
            if not p.alive:
                continue
            if p.role == WEREWOLF:
                alive_werewolves += 1
            else:
                alive_villagers += 1
        if alive_werewolves == 0:
            return "villagers"
        if alive_werewolves >= alive_villagers:
            return "werewolves"
        return ""

    def _payout(self, game_id: str, g: Game, winner: str) -> None:
        table = self.players[game_id]
        winners = [
            addr
            for addr in g.player_order
            if table[addr].alive and table[addr].role == (
                WEREWOLF if winner == "werewolves" else VILLAGER
            )
        ]
        pot = int(g.entry_fee) * len(g.player_order)
        if not winners or pot == 0:
            return
        share = pot // len(winners)
        if share <= 0:
            return
        for addr in winners:
            gl.ContractAt(addr).emit_transfer(value=share)

    def _require_game(self, game_id: str) -> Game:
        if game_id not in self.games:
            raise gl.vm.UserError("game not found")
        return self.games[game_id]

    def _require_alive(
        self, table: TreeMap[Address, Player], addr: Address, msg: str
    ) -> None:
        if addr not in table or not table[addr].alive:
            raise gl.vm.UserError(msg)

    # -----------------------------------------------------------------
    # Lectures
    # -----------------------------------------------------------------

    @gl.public.view
    def get_game(self, game_id: str) -> TreeMap[str, typing.Any]:
        return self._require_game(game_id)

    @gl.public.view
    def get_players(self, game_id: str) -> TreeMap[Address, Player]:
        if game_id not in self.players:
            raise gl.vm.UserError("game not found")
        return self.players[game_id]

    @gl.public.view
    def get_narrative(self, game_id: str) -> list[str]:
        if game_id not in self.narrative_log:
            raise gl.vm.UserError("game not found")
        return self.narrative_log[game_id]

    @gl.public.view
    def get_contract_balance(self) -> u256:
        return u256(self.balance)
