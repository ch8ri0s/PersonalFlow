#!/usr/bin/env python3
"""Rami 51 — mini-trainer d'ouverture.

Deux modes principaux :

  * quiz   : tire une main aléatoire et te demande sa valeur d'ouverture
             (le meilleur total posable), puis révèle la réponse calculée.
  * mc     : simulation Monte-Carlo « avec cette main, quelle probabilité
             d'ouvrir (atteindre 51) en N tours ? ».

Bonus :

  * solve  : affiche directement la meilleure ouverture d'une main donnée.

Règles retenues (standard FR) :
  - 2 jeux de 54 = 108 cartes (4 jokers), 14 cartes en main.
  - Valeurs : 2-10 = nominal, V/D/R = 10, As = 11 (ou 1 dans une suite basse A-2-3).
  - Combinaisons valides : brelan/carré (3-4 cartes même rang, couleurs distinctes)
    ou suite (≥3 cartes consécutives même couleur). L'As est haut ou bas.
  - Joker = valeur de la carte qu'il remplace. Par défaut, au plus 1 joker
    par combinaison (règle de maison la plus courante).
  - Ouverture : poser des combinaisons disjointes totalisant ≥ 51 points.

Aucune dépendance externe — juste la lib standard. `python3 rami51_trainer.py --help`.
"""

from __future__ import annotations

import argparse
import random
import sys
from dataclasses import dataclass

# --------------------------------------------------------------------------- #
# Modèle de cartes
# --------------------------------------------------------------------------- #

SUITS = ["S", "H", "D", "C"]            # Pique, Cœur, Carreau, Trèfle
SUIT_SYMBOL = {"S": "♠", "H": "♥", "D": "♦", "C": "♣"}
RANK_LABEL = {1: "A", 11: "J", 12: "Q", 13: "K"}
for _r in range(2, 11):
    RANK_LABEL[_r] = str(_r)
LABEL_RANK = {v: k for k, v in RANK_LABEL.items()}
LABEL_RANK["T"] = 10  # alias "T" pour le dix

OPENING_THRESHOLD = 51
HAND_SIZE = 14
MAX_JOKERS_PER_MELD = 1


@dataclass(frozen=True)
class Card:
    """Une instance de carte. `id` rend chaque exemplaire unique (2 jeux)."""

    id: int
    rank: int           # 1..13 (0 pour un joker)
    suit: str           # "S"/"H"/"D"/"C" ("*" pour un joker)
    is_joker: bool = False

    def __str__(self) -> str:
        if self.is_joker:
            return "JK"
        return f"{RANK_LABEL[self.rank]}{SUIT_SYMBOL[self.suit]}"


def card_points(rank: int, *, ace_low: bool = False) -> int:
    """Valeur en points d'un rang. As = 11, sauf en suite basse (=1)."""
    if rank == 1:
        return 1 if ace_low else 11
    if rank >= 11:        # V, D, R
        return 10
    return rank


def build_deck(num_decks: int = 2, jokers_per_deck: int = 2) -> list[Card]:
    """Construit le talon complet (108 cartes par défaut)."""
    deck: list[Card] = []
    cid = 0
    for _ in range(num_decks):
        for suit in SUITS:
            for rank in range(1, 14):
                deck.append(Card(cid, rank, suit))
                cid += 1
        for _ in range(jokers_per_deck):
            deck.append(Card(cid, 0, "*", is_joker=True))
            cid += 1
    return deck


# --------------------------------------------------------------------------- #
# Combinaisons (melds)
# --------------------------------------------------------------------------- #


@dataclass(frozen=True)
class Meld:
    """Une combinaison candidate : cartes réelles consommées + jokers + points."""

    real_ids: frozenset[int]
    jokers: int
    points: int
    label: str

    @property
    def size(self) -> int:
        return len(self.real_ids) + self.jokers


def _enumerate_sets(hand: list[Card]) -> list[Meld]:
    """Brelans/carrés : même rang, couleurs distinctes, +1 joker optionnel."""
    melds: list[Meld] = []
    by_rank: dict[int, dict[str, list[Card]]] = {}
    for c in hand:
        if c.is_joker:
            continue
        by_rank.setdefault(c.rank, {}).setdefault(c.suit, []).append(c)

    for rank, by_suit in by_rank.items():
        pts = card_points(rank)
        # Choix d'au plus une instance par couleur (chaque couleur peut être
        # absente, ou représentée par l'un de ses exemplaires).
        suit_options: list[list[Card | None]] = []
        for suit in SUITS:
            options: list[Card | None] = [None]
            options.extend(by_suit.get(suit, []))
            suit_options.append(options)

        def _recurse(idx: int, chosen: list[Card]) -> None:
            if idx == len(suit_options):
                n = len(chosen)
                if n < 2:
                    return
                ids = frozenset(c.id for c in chosen)
                # Sans joker (3 ou 4 cartes).
                if n >= 3:
                    melds.append(
                        Meld(ids, 0, pts * n, _set_label(rank, n, 0))
                    )
                # Avec 1 joker (porte le total à 3 ou 4 cartes).
                if MAX_JOKERS_PER_MELD >= 1 and n in (2, 3):
                    melds.append(
                        Meld(ids, 1, pts * (n + 1), _set_label(rank, n, 1))
                    )
                return
            for opt in suit_options[idx]:
                if opt is None:
                    _recurse(idx + 1, chosen)
                else:
                    _recurse(idx + 1, chosen + [opt])

        _recurse(0, [])
    return melds


def _set_label(rank: int, reals: int, jokers: int) -> str:
    kind = "carré" if reals + jokers == 4 else "brelan"
    jk = f"+{jokers}JK" if jokers else ""
    return f"{kind} {RANK_LABEL[rank]}{jk}"


def _enumerate_runs(hand: list[Card]) -> list[Meld]:
    """Suites : ≥3 cartes consécutives même couleur, +1 joker optionnel.

    On déroule la séquence A(bas),2..10,V,D,R,A(haut) pour chaque couleur.
    Au plus un trou peut être comblé par un joker.
    """
    melds: list[Meld] = []
    for suit in SUITS:
        # Positions possibles : rang 1 (As bas) .. 13 (Roi), puis 14 (As haut).
        cards_at: dict[int, list[Card]] = {}
        for c in hand:
            if c.is_joker or c.suit != suit:
                continue
            cards_at.setdefault(c.rank, []).append(c)
            if c.rank == 1:                       # l'As peut aussi être haut
                cards_at.setdefault(14, []).append(c)

        # Pour chaque fenêtre [start, start+length), tester les remplissages.
        for start in range(1, 15):
            for length in range(3, 15 - start + 1):
                positions = list(range(start, start + length))
                _expand_run(suit, positions, cards_at, melds)
    return melds


def _expand_run(
    suit: str,
    positions: list[int],
    cards_at: dict[int, list[Card]],
    out: list[Meld],
) -> None:
    """Génère les suites valides couvrant exactement `positions`.

    Chaque position est soit une carte réelle, soit (au plus une fois) un joker.
    """
    # Indices des positions vides (sans carte réelle disponible).
    empties = [p for p in positions if not cards_at.get(p)]
    if len(empties) > MAX_JOKERS_PER_MELD:
        return

    filled = [p for p in positions if cards_at.get(p)]
    if len(filled) < 2:                # au moins 2 cartes réelles par combinaison
        return

    # Les points dépendent de la POSITION dans la suite (As haut = 11, bas = 1),
    # pas du rang nominal de la carte (un As a toujours rank == 1).
    base_pts = sum(_run_position_points(p) for p in positions)

    # Produit cartésien des instances réelles disponibles à chaque position.
    def _recurse(i: int, chosen: list[Card]) -> None:
        if i == len(filled):
            jokers = len(empties)
            ids = frozenset(c.id for c in chosen)
            out.append(
                Meld(ids, jokers, base_pts, _run_label(suit, positions, jokers))
            )
            return
        pos = filled[i]
        for c in cards_at[pos]:
            _recurse(i + 1, chosen + [c])

    _recurse(0, [])


def _run_position_points(position: int) -> int:
    """Points d'une position dans une suite (As bas = 1, As haut = 11)."""
    if position == 14:        # As haut
        return 11
    if position == 1:         # As bas
        return 1
    return card_points(position)


def _run_label(suit: str, positions: list[int], jokers: int) -> str:
    def lbl(p: int) -> str:
        if p == 14:
            return "A"
        return RANK_LABEL[p]

    seq = "-".join(lbl(p) for p in positions)
    jk = f" (+{jokers}JK)" if jokers else ""
    return f"suite {SUIT_SYMBOL[suit]} {seq}{jk}"


def enumerate_melds(hand: list[Card]) -> list[Meld]:
    return _enumerate_sets(hand) + _enumerate_runs(hand)


# --------------------------------------------------------------------------- #
# Optimiseur : meilleure ouverture (set-packing pondéré)
# --------------------------------------------------------------------------- #


def best_opening(hand: list[Card]) -> tuple[int, list[Meld]]:
    """Retourne (points max posables, liste des combinaisons retenues).

    On choisit un sous-ensemble de combinaisons disjointes (cartes et jokers
    sans recouvrement) maximisant le total de points. Toutes les cartes ne sont
    pas forcément utilisées.
    """
    melds = enumerate_melds(hand)
    real_ids = [c.id for c in hand if not c.is_joker]
    total_jokers = sum(1 for c in hand if c.is_joker)

    # Pour chaque carte réelle, la liste des combinaisons qui l'utilisent.
    melds_by_card: dict[int, list[int]] = {cid: [] for cid in real_ids}
    for mi, m in enumerate(melds):
        for cid in m.real_ids:
            melds_by_card[cid].append(mi)

    best: dict = {"points": 0, "melds": []}

    # DFS : on couvre (ou abandonne) la plus petite carte non traitée. Cela
    # borne le branchement et reste rapide pour 14-15 cartes.
    def dfs(used: frozenset[int], jokers_left: int, acc_pts: int,
            acc: list[Meld], remaining: list[int]) -> None:
        if acc_pts > best["points"]:
            best["points"] = acc_pts
            best["melds"] = list(acc)
        if not remaining:
            return
        # Borne supérieure grossière : on ne peut qu'ajouter des points.
        cid = remaining[0]
        rest = remaining[1:]
        if cid in used:
            dfs(used, jokers_left, acc_pts, acc, rest)
            return
        # Option 1 : ne pas utiliser cette carte.
        dfs(used, jokers_left, acc_pts, acc, rest)
        # Option 2 : l'utiliser dans une combinaison compatible.
        for mi in melds_by_card[cid]:
            m = melds[mi]
            if m.jokers > jokers_left:
                continue
            if m.real_ids & used:
                continue
            dfs(used | m.real_ids, jokers_left - m.jokers,
                acc_pts + m.points, acc + [m], rest)

    dfs(frozenset(), total_jokers, 0, [], real_ids)
    return best["points"], best["melds"]


# --------------------------------------------------------------------------- #
# Parsing / affichage des mains
# --------------------------------------------------------------------------- #


def parse_hand(spec: str) -> list[Card]:
    """Parse "AS,2S,3S,7H,7D,7C,JK,..." en liste de Card."""
    tokens = [t.strip().upper() for t in spec.replace(" ", ",").split(",") if t.strip()]
    cards: list[Card] = []
    for i, tok in enumerate(tokens):
        if tok in ("JK", "JOKER", "*"):
            cards.append(Card(i, 0, "*", is_joker=True))
            continue
        suit = tok[-1]
        rank_part = tok[:-1]
        if suit not in SUITS:
            raise ValueError(f"Couleur inconnue dans « {tok} » (attendu S/H/D/C).")
        if rank_part not in LABEL_RANK:
            raise ValueError(f"Rang inconnu dans « {tok} ».")
        cards.append(Card(i, LABEL_RANK[rank_part], suit))
    return cards


def deal_hand(rng: random.Random, size: int = HAND_SIZE) -> tuple[list[Card], list[Card]]:
    """Distribue une main et retourne (main, talon restant)."""
    deck = build_deck()
    rng.shuffle(deck)
    return deck[:size], deck[size:]


def format_hand(hand: list[Card]) -> str:
    def key(c: Card) -> tuple:
        return (c.is_joker, c.suit, c.rank)

    return "  ".join(str(c) for c in sorted(hand, key=key))


def describe_melds(melds: list[Meld], hand: list[Card]) -> str:
    by_id = {c.id: c for c in hand}
    lines = []
    for m in melds:
        cards = "  ".join(str(by_id[i]) for i in sorted(m.real_ids))
        jk = f" + {m.jokers}×JK" if m.jokers else ""
        lines.append(f"    • {m.label:<22} [{cards}{jk}]  = {m.points} pts")
    return "\n".join(lines)


# --------------------------------------------------------------------------- #
# Mode QUIZ
# --------------------------------------------------------------------------- #


def run_quiz(rng: random.Random, rounds: int) -> None:
    print("=== Rami 51 — Quiz d'ouverture ===")
    print("Devine la MEILLEURE valeur d'ouverture posable (Entrée pour passer).\n")
    score = 0
    for n in range(1, rounds + 1):
        hand, _ = deal_hand(rng)
        points, melds = best_opening(hand)
        print(f"Main {n}/{rounds} :")
        print(f"   {format_hand(hand)}")
        try:
            raw = input("   Ta réponse (points) > ").strip()
        except EOFError:
            raw = ""
        guess = None
        if raw:
            try:
                guess = int(raw)
            except ValueError:
                print("   (réponse non numérique, ignorée)")
        verdict = "✅ OUVRE" if points >= OPENING_THRESHOLD else "❌ n'ouvre pas"
        print(f"   → Meilleure ouverture : {points} pts  ({verdict}, seuil {OPENING_THRESHOLD})")
        if melds:
            print(describe_melds(melds, hand))
        else:
            print("    • (aucune combinaison possible)")
        if guess is not None:
            if guess == points:
                score += 1
                print("   🎯 Exact !")
            else:
                print(f"   écart : {abs(guess - points)} pts")
        print()
    print(f"Score exact : {score}/{rounds}")


# --------------------------------------------------------------------------- #
# Mode MONTE-CARLO
# --------------------------------------------------------------------------- #


def _connectivity(card: Card, hand: list[Card]) -> int:
    """Heuristique : combien la carte est « connectée » au reste de la main."""
    if card.is_joker:
        return 99
    score = 0
    for o in hand:
        if o.id == card.id or o.is_joker:
            continue
        if o.rank == card.rank:                       # même rang -> brelan
            score += 2
        if o.suit == card.suit and abs(o.rank - card.rank) <= 2:  # voisin -> suite
            score += 2 - abs(o.rank - card.rank) + 1
    return score


def _choose_discard(hand: list[Card], kept_ids: set[int]) -> Card:
    """Défausse une carte « morte » (hors combinaisons) la moins connectée."""
    deadwood = [c for c in hand if c.id not in kept_ids and not c.is_joker]
    pool = deadwood or [c for c in hand if not c.is_joker] or hand
    return min(pool, key=lambda c: _connectivity(c, hand))


def simulate_opening(
    hand: list[Card],
    stock: list[Card],
    turns: int,
    rng: random.Random,
) -> int | None:
    """Une partie simulée : pioche/défausse en gardant 14 cartes.

    Retourne le numéro du tour où l'ouverture (≥51) devient possible, ou None.
    """
    hand = list(hand)
    stock = list(stock)
    rng.shuffle(stock)

    points, _ = best_opening(hand)
    if points >= OPENING_THRESHOLD:
        return 0

    for t in range(1, turns + 1):
        if not stock:
            break
        hand.append(stock.pop())                       # pioche
        points, melds = best_opening(hand)
        if points >= OPENING_THRESHOLD:
            return t
        kept = {cid for m in melds for cid in m.real_ids}
        discard = _choose_discard(hand, kept)          # défausse
        hand = [c for c in hand if c.id != discard.id]
    return None


def run_montecarlo(
    rng: random.Random,
    hand: list[Card] | None,
    turns: int,
    trials: int,
) -> None:
    if hand is None:
        hand, _ = deal_hand(rng)
    if len(hand) != HAND_SIZE:
        print(f"⚠️  Main de {len(hand)} cartes (attendu {HAND_SIZE}) — simulation quand même.\n")

    base_points, base_melds = best_opening(hand)
    print("=== Rami 51 — Simulation Monte-Carlo ===")
    print(f"Main : {format_hand(hand)}")
    print(f"Ouverture immédiate possible : {base_points} pts", end="")
    print(f"  ({'OUI' if base_points >= OPENING_THRESHOLD else 'non'})")
    if base_melds:
        print(describe_melds(base_melds, hand))
    print(f"\nParamètres : {trials} simulations, {turns} tours max.\n")

    deck_ids = {c.id for c in build_deck()}
    # Le talon = jeu complet moins la main (modèle simplifié : pioche uniforme).
    hand_signature: dict[tuple, int] = {}
    for c in hand:
        sig = ("JK",) if c.is_joker else (c.rank, c.suit)
        hand_signature[sig] = hand_signature.get(sig, 0) + 1

    full = build_deck()
    stock_template: list[Card] = []
    consumed: dict[tuple, int] = {}
    for c in full:
        sig = ("JK",) if c.is_joker else (c.rank, c.suit)
        if consumed.get(sig, 0) < hand_signature.get(sig, 0):
            consumed[sig] = consumed.get(sig, 0) + 1
            continue
        stock_template.append(c)
    _ = deck_ids  # (gardé pour lisibilité du modèle)

    successes = 0
    turn_hist: dict[int, int] = {}
    for _ in range(trials):
        result = simulate_opening(hand, stock_template, turns, rng)
        if result is not None:
            successes += 1
            turn_hist[result] = turn_hist.get(result, 0) + 1

    pct = 100.0 * successes / trials if trials else 0.0
    print(f"➡️  Probabilité d'ouvrir en ≤ {turns} tours : {pct:.1f} %  "
          f"({successes}/{trials})")

    if turn_hist:
        print("\nProba cumulée par tour :")
        cumulative = 0
        for t in range(0, turns + 1):
            cumulative += turn_hist.get(t, 0)
            if turn_hist.get(t, 0):
                cpct = 100.0 * cumulative / trials
                bar = "█" * int(cpct / 2)
                tag = "déjà ouverte" if t == 0 else f"tour {t:>2}"
                print(f"  {tag:<13} {cpct:5.1f} %  {bar}")


# --------------------------------------------------------------------------- #
# Mode SOLVE
# --------------------------------------------------------------------------- #


def run_solve(hand: list[Card]) -> None:
    points, melds = best_opening(hand)
    print("=== Rami 51 — Analyse d'une main ===")
    print(f"Main : {format_hand(hand)}")
    verdict = "✅ OUVRE" if points >= OPENING_THRESHOLD else "❌ n'ouvre pas"
    print(f"Meilleure ouverture : {points} pts  ({verdict}, seuil {OPENING_THRESHOLD})")
    if melds:
        print(describe_melds(melds, hand))
    else:
        print("    • (aucune combinaison possible)")


# --------------------------------------------------------------------------- #
# CLI
# --------------------------------------------------------------------------- #


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        description="Rami 51 — mini-trainer d'ouverture (quiz + Monte-Carlo).",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=(
            "Exemples :\n"
            "  python3 rami51_trainer.py quiz -n 5\n"
            "  python3 rami51_trainer.py mc --turns 8 --trials 2000\n"
            "  python3 rami51_trainer.py mc --hand 'AS,2S,3S,7H,7D,7C,KH,KD,KC,5D,9H,JK,4C,QS'\n"
            "  python3 rami51_trainer.py solve --hand '7H,7D,7C,8H,9H,10H'\n"
        ),
    )
    p.add_argument("--seed", type=int, default=None, help="graine aléatoire (reproductible)")
    sub = p.add_subparsers(dest="mode", required=True)

    q = sub.add_parser("quiz", help="tire des mains et demande leur valeur d'ouverture")
    q.add_argument("-n", "--rounds", type=int, default=5, help="nombre de mains (défaut 5)")

    m = sub.add_parser("mc", help="probabilité d'ouvrir en N tours (Monte-Carlo)")
    m.add_argument("--hand", type=str, default=None, help="main imposée (sinon aléatoire)")
    m.add_argument("--turns", type=int, default=8, help="tours max (défaut 8)")
    m.add_argument("--trials", type=int, default=2000, help="nombre de simulations (défaut 2000)")

    s = sub.add_parser("solve", help="analyse la meilleure ouverture d'une main")
    s.add_argument("--hand", type=str, required=True, help="main à analyser")

    return p


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    rng = random.Random(args.seed)

    if args.mode == "quiz":
        run_quiz(rng, args.rounds)
    elif args.mode == "mc":
        hand = parse_hand(args.hand) if args.hand else None
        run_montecarlo(rng, hand, args.turns, args.trials)
    elif args.mode == "solve":
        run_solve(parse_hand(args.hand))
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (ValueError, KeyboardInterrupt) as exc:
        print(f"\nErreur : {exc}", file=sys.stderr)
        sys.exit(1)
