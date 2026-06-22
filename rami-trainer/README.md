# Rami 51 — mini-trainer d'ouverture

Petit script Python (zéro dépendance) pour s'entraîner à l'**ouverture à 51** au Rami.

## Lancer

```bash
python3 rami51_trainer.py --help
```

## Modes

### `quiz` — devine la valeur d'ouverture
Tire des mains aléatoires et te demande la meilleure valeur posable, puis révèle
la réponse calculée et le détail des combinaisons.

```bash
python3 rami51_trainer.py quiz -n 5
```

### `mc` — Monte-Carlo « probabilité d'ouvrir en N tours »
Part d'une main (imposée ou aléatoire), simule pioche/défausse et estime la
probabilité d'atteindre 51 en ≤ N tours, avec la courbe cumulée par tour.

```bash
python3 rami51_trainer.py mc --turns 8 --trials 2000
python3 rami51_trainer.py mc --hand 'AS,2S,3S,7H,7D,7C,KH,KD,KC,5D,9H,JK,4C,QS'
```

### `solve` — analyse d'une main
Affiche directement la meilleure ouverture posable d'une main donnée.

```bash
python3 rami51_trainer.py solve --hand '7H,7D,7C,8H,9H,10H'
```

## Notation des cartes

`<rang><couleur>` — rang : `A 2 3 4 5 6 7 8 9 10`(ou `T`)`J Q K`, couleur : `S H D C`
(♠ ♥ ♦ ♣). Joker : `JK`. Mains séparées par des virgules ou des espaces.

## Règles retenues (standard FR)

- 2 jeux de 54 = 108 cartes (4 jokers), 14 cartes en main.
- Valeurs : 2-10 nominal, V/D/R = 10, As = 11 (ou **1** dans une suite basse `A-2-3`).
- Combinaisons : brelan/carré (3-4 même rang, couleurs distinctes) ou suite
  (≥3 consécutives même couleur, As haut ou bas).
- Joker = valeur de la carte remplacée ; au plus 1 joker par combinaison (réglable
  via `MAX_JOKERS_PER_MELD`).
- Ouverture : combinaisons disjointes totalisant ≥ 51 points.

> Modèle de pioche simplifié : le talon = jeu complet moins ta main, pioche
> uniforme (pas de modélisation des adversaires ni de la défausse visible).
