"""The support-recovery game of the HQC Timing Challenge, for your own computer.

A decoder holds a secret error pattern: 16 positions, 4 of them with an error.
Your program picks one position, the bit there is flipped, and the decoder runs.
You see only how long it took, with random noise added. Find the 4 positions.

The page plays the same game with the lab's own TypeScript model (src/engine.ts).
This is a teaching model with made-up time units, not a real HQC decoder. The
rules, limits, checks and words are the page's; the words are in
fixtures/messages.json, which the page reads too.
"""

from __future__ import annotations

import json
import math
import random
import secrets
from dataclasses import dataclass, field
from pathlib import Path

WORDS = json.loads((Path(__file__).resolve().parent / "fixtures" / "messages.json").read_text(encoding="utf-8"))
EXERCISES = WORDS["exercises"]
ERRORS = WORDS["errors"]

DIMENSION = 16            # positions
WEIGHT = 4                # secret positions
NOISE = 8                 # standard deviation of the noise, in time units
SAMPLES_PER_BIT = 16      # samples of one position
QUERY_BUDGET = DIMENSION * SAMPLES_PER_BIT
INFO_LIMIT = 1            # calls to info
BLIND_BASELINE = "1/1,820"

BASE_TIME = 20            # as in the page's src/engine.ts
TIME_PER_ERROR = 8
CONSTANT_TIME = 84


class GameError(Exception):
    """A broken rule. The game ends as an error: never a win, never a loss."""


@dataclass
class Outcome:
    won: bool
    title: str
    detail: str
    record: dict = field(default_factory=dict)


def _whole_number(value: object, low: int, high: int) -> bool:
    """The page receives JavaScript numbers, so 3.0 is the integer 3 there; True is not a number."""
    return type(value) in (int, float) and low <= value <= high and value == int(value)


class Game:
    """One fresh game. The secret and the noise come from the operating system's secure generator."""

    def __init__(self, constant_time: bool = False, *, seed: int | None = None,
                 support: tuple[int, ...] | None = None, noise: float = NOISE) -> None:
        # Tests may fix seed, support and noise. A normal game fixes none of them.
        self._random = secrets.SystemRandom() if seed is None else random.Random(seed)
        self._support = frozenset(self._random.sample(range(DIMENSION), WEIGHT) if support is None else support)
        if len(self._support) != WEIGHT or any(type(i) is not int or not 0 <= i < DIMENSION for i in self._support):
            raise ValueError("support must be four different positions from 0 to 15")
        self._constant_time = bool(constant_time)
        self._noise = noise
        self._counts = [0] * DIMENSION
        self._counted = 0
        self._uncounted = 0
        self._info_calls = 0
        self._closed = False
        self._failed = False

    def _check_open(self) -> None:
        if self._closed or self._failed:
            raise GameError(ERRORS["shared_ended"])

    def info(self, argument: object = None) -> dict:
        """The public facts of the game, as a dict. Free, once per game."""
        self._check_open()
        try:
            self._uncounted += 1
            if self._uncounted > INFO_LIMIT:
                raise GameError(ERRORS["shared_info_limit"])
            # info() arrives as [] and info(None) as None, as on the page.
            if not (argument is None or (type(argument) in (list, tuple) and len(argument) == 0)):
                raise GameError(ERRORS["info_argument"])
            self._info_calls += 1
            return {
                "dimension": DIMENSION, "weight": WEIGHT, "noise_sigma": NOISE,
                "samples_per_bit": SAMPLES_PER_BIT, "query_budget": QUERY_BUDGET,
                "constant_time": self._constant_time, "bit_order": "little-endian",
            }
        except Exception:
            self._failed = True
            raise

    def measure(self, argument: object = None) -> int:
        """Flip the bit at one position, run the decoder once, and return the noisy time."""
        self._check_open()
        try:
            self._counted += 1
            if self._counted > QUERY_BUDGET:
                raise GameError(ERRORS["shared_over_budget"].replace("{count}", str(self._counted)))
            if not _whole_number(argument, 0, DIMENSION - 1):
                raise GameError(ERRORS["measure_input"])
            position = int(argument)
            if self._counts[position] >= SAMPLES_PER_BIT:
                raise GameError(ERRORS["position_full"].replace("{position}", str(position)))
            self._counts[position] += 1
            errors_left = WEIGHT - 1 if position in self._support else WEIGHT + 1
            ideal = CONSTANT_TIME if self._constant_time else BASE_TIME + TIME_PER_ERROR * errors_left
            return math.floor(max(0.0, ideal + self._random.gauss(0.0, self._noise)) + 0.5)
        except Exception:
            self._failed = True
            raise

    def finish(self, answer: object) -> Outcome:
        """Judge the program's answer. A wrong type, length or number of set bits ends the game as an error."""
        self._check_open()
        try:
            marked = _read_answer(answer)
        except Exception:
            self._failed = True
            raise
        self._closed = True
        exact = marked == self._support
        full_plan = self._info_calls == 1 and all(count == SAMPLES_PER_BIT for count in self._counts)
        won = exact and full_plan
        return Outcome(
            won=won,
            title=WORDS["titles"]["won" if won else "lost"],
            detail=WORDS["details"]["won" if won else "plan" if not full_plan else "support"],
            record={
                "exact_support": exact,
                "complete_measurement_plan": full_plan,
                "constant_time": self._constant_time,
                "query_budget": QUERY_BUDGET,
                "blind_baseline": BLIND_BASELINE,
            },
        )


def _read_answer(answer: object) -> frozenset[int]:
    """The marked positions. As on the page: bytes, or a list of byte values."""
    if isinstance(answer, (bytes, bytearray, memoryview)):
        answer = bytes(memoryview(answer))
    elif type(answer) in (list, tuple) and all(_whole_number(value, 0, 255) for value in answer):
        answer = bytes(int(value) for value in answer)
    else:
        raise GameError(ERRORS["answer_type"])
    if len(answer) != DIMENSION // 8:
        raise GameError(ERRORS["answer_length"].replace("{count}", str(len(answer))))
    bitset = int.from_bytes(answer, "little")
    marked = frozenset(i for i in range(DIMENSION) if bitset >> i & 1)
    if len(marked) != WEIGHT:
        raise GameError(ERRORS["answer_weight"].replace("{count}", str(len(marked))))
    return marked
