#!/usr/bin/env python3
from __future__ import annotations

import argparse
import importlib.util
from pathlib import Path

from oracle import Oracle


def main() -> int:
    parser = argparse.ArgumentParser(description="Run the synthetic HQC Timing support-recovery game")
    parser.add_argument("solution", nargs="?", type=Path,
                        default=Path(__file__).parent / "solutions" / "mean_sort.py")
    parser.add_argument("--trials", type=int, default=10)
    parser.add_argument("--constant-time", action="store_true")
    args = parser.parse_args()
    if not 1 <= args.trials <= 1000:
        parser.error("--trials must be from 1 through 1000")
    spec = importlib.util.spec_from_file_location("student_solution", args.solution.resolve())
    if spec is None or spec.loader is None:
        raise RuntimeError("Could not load solution")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    recover = getattr(module, "recover", None)
    if not callable(recover):
        raise TypeError("solution must define recover(oracle)")
    wins = 0
    for trial in range(args.trials):
        oracle = Oracle(constant_time=args.constant_time)
        result = oracle.judge(recover(oracle))
        wins += result.won
        print(f"trial {trial + 1}: {'RECOVERED' if result.won else 'REJECTED'} "
              f"(queries={result.queries}, exact={result.exact})")
    print(f"successes: {wins}/{args.trials}; blind baseline: 1/1,820")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
