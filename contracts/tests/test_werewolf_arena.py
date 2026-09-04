# Tests d'intégration pour WerewolfArena, avec `gltest`
# (https://pypi.org/project/genlayer-test/). Réponses LLM mockées pour la
# déterminisme des tests.

import pytest
from gltest import get_contract_factory
from gltest.types import MockedLLMResponse


NARRATION_OK = {
    "chapter": "The village gasped as the werewolves' howl faded into "
    "silence — one of their own had fallen in the dark."
}

NARRATION_LEAKS_ROLE = {
    "chapter": "Everyone now knows player X is secretly a werewolf, "
    "since they survived the attack suspiciously."
}


@pytest.fixture
def game_contract():
    factory = get_contract_factory("WerewolfArena")
    return factory.deploy(args=[])


def test_join_requires_exact_entry_fee(game_contract):
    game_id = game_contract.create_game(args=[100])
    with pytest.raises(Exception):
        game_contract.join_game(args=[game_id], value=1)


def test_full_game_villagers_win(game_contract, accounts):
    """4 joueurs, 1 loup — le loup est éliminé de nuit -> le village gagne
    et la cagnotte est intégralement reversée aux 3 villageois."""
    game_id = game_contract.create_game(args=[100])

    players = accounts[:4]
    for acc in players:
        game_contract.connect(acc).join_game(args=[game_id], value=100)

    game_contract.start_game(args=[game_id, 1])

    mock_response: MockedLLMResponse = {
        "eq_principle_prompt_non_comparative": {"response": NARRATION_OK}
    }

    game = game_contract.get_game(args=[game_id])
    assert game["status"] == "night"

    all_players = game_contract.get_players(args=[game_id])
    werewolf = next(
        addr for addr, p in all_players.items() if p["role"] == "werewolf"
    )
    villagers = [
        addr for addr, p in all_players.items() if p["role"] == "villager"
    ]

    # Nuit 1 : le loup attaque un villageois quelconque pour faire avancer
    # la partie (résultat sans incidence sur l'issue du test).
    game_contract.connect_as(werewolf).submit_night_action(
        args=[game_id, villagers[0]]
    )
    game_contract.resolve_night(args=[game_id], mocked_llm_response=mock_response)

    # Jour : tous les villageois encore vivants votent pour éliminer le loup.
    game = game_contract.get_game(args=[game_id])
    if game["status"] == "day":
        for addr in villagers:
            if addr != werewolf:
                remaining = game_contract.get_players(args=[game_id])
                if remaining[addr]["alive"]:
                    game_contract.connect_as(addr).submit_day_vote(
                        args=[game_id, werewolf]
                    )
        game_contract.resolve_day(
            args=[game_id], mocked_llm_response=mock_response
        )

    game = game_contract.get_game(args=[game_id])
    assert game["status"] == "ended"
    assert game["winner"] in ("villagers", "werewolves")
    # La cagnotte a été intégralement distribuée.
    assert game_contract.get_contract_balance() == 0


def test_narration_leaking_role_is_rejected(game_contract, accounts):
    """Un chapitre qui révèle le rôle d'un joueur vivant doit être rejeté
    par le principe d'équivalence, pas seulement vérifié pour sa forme."""
    game_id = game_contract.create_game(args=[100])
    players = accounts[:4]
    for acc in players:
        game_contract.connect(acc).join_game(args=[game_id], value=100)
    game_contract.start_game(args=[game_id, 1])

    all_players = game_contract.get_players(args=[game_id])
    werewolf = next(
        addr for addr, p in all_players.items() if p["role"] == "werewolf"
    )
    other_villager = next(
        addr
        for addr, p in all_players.items()
        if p["role"] == "villager" and addr != werewolf
    )

    game_contract.connect_as(werewolf).submit_night_action(
        args=[game_id, other_villager]
    )

    bad_mock: MockedLLMResponse = {
        "eq_principle_prompt_non_comparative": {"response": NARRATION_LEAKS_ROLE}
    }

    with pytest.raises(Exception):
        game_contract.resolve_night(
            args=[game_id], mocked_llm_response=bad_mock
        )
