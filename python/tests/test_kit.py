import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from oracle import Oracle, QUERY_BUDGET
from solutions.mean_sort import recover


class KitTests(unittest.TestCase):
    def test_recovery_and_control(self):
        wins = [0, 0]
        for seed in range(200):
            for mode in (False, True):
                oracle = Oracle(seed=seed, constant_time=mode)
                result = oracle.judge(recover(oracle))
                self.assertEqual(result.queries, QUERY_BUDGET)
                wins[int(mode)] += result.won
        self.assertGreaterEqual(wins[0], 195)
        # Predeclared finite-sample tolerance: at most 3/200 for a 1/1,820 null.
        self.assertLessEqual(wins[1], 3)

    def test_bad_calls_fail(self):
        oracle = Oracle(seed=1)
        with self.assertRaises(TypeError):
            oracle.measure(True)
        with self.assertRaises(ValueError):
            oracle.judge(b"\x00\x00")
        with self.assertRaises(TypeError):
            oracle.judge([1, 2])


if __name__ == "__main__":
    unittest.main()
