"""Dependency-free take-home version of the synthetic HQC timing game."""
from __future__ import annotations

import random
import secrets
from dataclasses import dataclass

DIMENSION = 16
WEIGHT = 4
NOISE = 8
SAMPLES_PER_BIT = 16
QUERY_BUDGET = DIMENSION * SAMPLES_PER_BIT


@dataclass(frozen=True)
class TrialResult:
    won: bool
    exact: bool
    full_plan: bool
    queries: int
    constant_time: bool


class Oracle:
    def __init__(self, *, constant_time: bool = False, seed: int | None = None,
                 support: tuple[int, ...] | None = None, noise: float = NOISE) -> None:
        self._rng = random.Random(seed) if seed is not None else secrets.SystemRandom()
        self._support = tuple(sorted(support if support is not None
                                     else self._rng.sample(range(DIMENSION), WEIGHT)))
        if len(self._support) != WEIGHT or len(set(self._support)) != WEIGHT or any(
            type(i) is not int or i < 0 or i >= DIMENSION for i in self._support
        ):
            raise ValueError("support must contain four distinct positions from 0 through 15")
        self._constant_time = constant_time
        self._noise = noise
        self._info_calls = 0
        self._counts = [0] * DIMENSION

    def info(self) -> dict:
        self._info_calls += 1
        if self._info_calls > 1:
            raise RuntimeError("call info() only once")
        return {
            "dimension": DIMENSION, "weight": WEIGHT, "noise_sigma": self._noise,
            "samples_per_bit": SAMPLES_PER_BIT, "query_budget": QUERY_BUDGET,
            "constant_time": self._constant_time, "bit_order": "little-endian",
        }

    def measure(self, flip_index: int) -> int:
        if type(flip_index) is not int or not 0 <= flip_index < DIMENSION:
            raise TypeError("measure(flip_index) needs an integer from 0 through 15")
        if self._counts[flip_index] >= SAMPLES_PER_BIT:
            raise RuntimeError("position already has 16 samples")
        self._counts[flip_index] += 1
        weight = WEIGHT - 1 if flip_index in self._support else WEIGHT + 1
        ideal = 84 if self._constant_time else 20 + 8 * weight
        return round(max(0.0, ideal + self._rng.gauss(0.0, self._noise)))

    def judge(self, answer: object) -> TrialResult:
        if type(answer) is not bytes or len(answer) != 2:
            raise TypeError("recover(oracle) must return exactly two bytes")
        value = int.from_bytes(answer, "little")
        if value.bit_count() != WEIGHT:
            raise ValueError("support bitset must have exactly four set bits")
        expected = sum(1 << i for i in self._support)
        exact = value == expected
        full_plan = self._info_calls == 1 and all(n == SAMPLES_PER_BIT for n in self._counts)
        return TrialResult(exact and full_plan, exact, full_plan,
                           sum(self._counts), self._constant_time)
