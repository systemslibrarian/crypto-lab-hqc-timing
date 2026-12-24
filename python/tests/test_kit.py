"""Tests of the take-home kit: the same game, rules, refusals and results as the page.

Run them from the python folder with:  python3 -m unittest discover -s tests
"""

import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import run_game  # noqa: E402
from oracle import BLIND_BASELINE, NOISE, QUERY_BUDGET, Game, GameError  # noqa: E402
from solutions.mean_sort import recover  # noqa: E402

WORDS = json.loads((ROOT / "fixtures" / "messages.json").read_text(encoding="utf-8"))
DECISIONS = json.loads((ROOT / "fixtures" / "decisions.json").read_text(encoding="utf-8"))
SUPPORT = tuple(DECISIONS["support"])
SOLUTION = (ROOT / "solutions" / "mean_sort.py").read_text(encoding="utf-8")
STARTER = (ROOT / "starters" / "recover.py").read_text(encoding="utf-8")
ERRORS = WORDS["errors"]
RIGHT = bytes.fromhex("1222")
FULL_PLAN = "oracle.info()\nfor i in range(16):\n    for _ in range(16): oracle.measure(i)\n"


def program(body):
    return "def recover(oracle) -> bytes:\n" + "".join(f"    {line}\n" for line in body.splitlines())


def play(source, game, time_limit=run_game.TIME_LIMIT):
    with run_game.Runner(source, time_limit) as runner:
        return runner.play(game)


def stopped(source, game, time_limit=run_game.TIME_LIMIT):
    try:
        play(source, game, time_limit)
    except run_game.GameStopped as stop:
        return str(stop)
    raise AssertionError("the game should have stopped")


def run_command(*arguments):
    return subprocess.run([sys.executable, str(ROOT / "run_game.py"), *arguments],
                          cwd=ROOT, capture_output=True, text=True, timeout=120)


class ModelTests(unittest.TestCase):
    def test_shared_noiseless_fixture(self):
        fixture = json.loads((ROOT / "fixtures" / "support.json").read_text(encoding="utf-8"))
        self.assertEqual(sum(1 << i for i in fixture["support"]).to_bytes(2, "little").hex(),
                         fixture["bitset_hex"])
        for mode in (False, True):
            game = Game(mode, seed=1, support=tuple(fixture["support"]), noise=0)
            for row in fixture["measurements"]:
                expected = row["constant_time_ideal_time" if mode else "vulnerable_ideal_time"]
                self.assertEqual(game.measure(row["flip_index"]), expected)

    def test_recovery_and_control(self):
        wins = [0, 0]
        for seed in range(200):
            for mode in (False, True):
                game = Game(mode, seed=seed)
                outcome = game.finish(recover(game))
                self.assertEqual(sum(game._counts), QUERY_BUDGET)
                self.assertTrue(outcome.record["complete_measurement_plan"])
                wins[int(mode)] += outcome.won
        self.assertGreaterEqual(wins[0], 195)
        # Predeclared finite-sample tolerance: at most 3/200 for a 1/1,820 null.
        self.assertLessEqual(wins[1], 3)

    def test_samples_have_the_stated_noise(self):
        for mode, position, ideal in ((False, 1, 44), (False, 0, 60), (True, 1, 84), (True, 0, 84)):
            samples = []
            for seed in range(250):
                game = Game(mode, seed=seed, support=SUPPORT)
                samples += [game.measure(position) for _ in range(16)]
            self.assertTrue(all(type(sample) is int for sample in samples))
            mean = sum(samples) / len(samples)
            deviation = (sum((sample - mean) ** 2 for sample in samples) / len(samples)) ** 0.5
            self.assertLess(abs(mean - ideal), 0.7)
            self.assertLess(abs(deviation - NOISE), 0.5)

    def test_every_game_is_drawn_fresh_from_the_secure_generator(self):
        with mock.patch("oracle.secrets.SystemRandom", side_effect=RuntimeError("secure generator used")):
            with self.assertRaisesRegex(RuntimeError, "secure generator used"):
                Game()
        supports = {Game()._support for _ in range(40)}
        self.assertGreaterEqual(len(supports), 33)


class DecisionTests(unittest.TestCase):
    """Every case of fixtures/decisions.json, which the page's tests play too."""

    def run_case(self, case):
        game = Game(seed=1, support=SUPPORT)
        for method, *rest in case["calls"]:
            argument = run_game.decode(rest[0]) if rest else []
            for _ in range(rest[1] if len(rest) > 1 else 1):
                getattr(game, method)(argument)
        return game.finish(run_game.decode(case["answer"]))

    def test_shared_cases(self):
        for case in DECISIONS["cases"]:
            expected = case["expect"]
            with self.subTest(case["name"]):
                if "refused" in expected:
                    text = (ERRORS[expected["refused"]].replace("{count}", str(expected.get("count")))
                            .replace("{position}", str(expected.get("position"))))
                    with self.assertRaises(GameError) as caught:
                        self.run_case(case)
                    self.assertEqual(str(caught.exception), text)
                else:
                    outcome = self.run_case(case)
                    won = expected["result"] == "won"
                    self.assertEqual((outcome.won, outcome.title, outcome.detail),
                                     (won, WORDS["titles"]["won" if won else "lost"], WORDS["details"][expected["result"]]))

    def test_info_and_record(self):
        for mode in (False, True):
            game = Game(mode, support=SUPPORT)
            self.assertEqual(game.info(), {**DECISIONS["info"], "constant_time": mode})
            for i in range(16):
                for _ in range(16):
                    game.measure(i)
            self.assertEqual(game.finish(RIGHT).record, {
                "exact_support": True, "complete_measurement_plan": True, "constant_time": mode,
                "query_budget": 256, "blind_baseline": BLIND_BASELINE,
            })

    def test_a_refusal_or_an_answer_ends_the_game(self):
        broken = Game(support=SUPPORT)
        with self.assertRaisesRegex(GameError, "integer"):
            broken.measure(True)
        closed = Game(support=SUPPORT)
        closed.finish(RIGHT)
        for game in (broken, closed):
            for call in (game.info, lambda g=game: g.measure(0), lambda g=game: g.finish(RIGHT)):
                with self.assertRaises(GameError) as caught:
                    call()
                self.assertEqual(str(caught.exception), ERRORS["shared_ended"])


class RunnerTests(unittest.TestCase):
    """The separate-process runner: the page's isolation, conversions and limits."""

    def test_solution_wins_and_starter_only_guesses(self):
        self.assertTrue(play(SOLUTION, Game(support=SUPPORT)).won)
        lost = play(STARTER, Game(support=SUPPORT))
        self.assertEqual((lost.won, lost.detail), (False, WORDS["details"]["support"]))
        self.assertTrue(play(STARTER, Game(support=(0, 1, 2, 3))).won)

    def test_program_sees_only_info_and_measure(self):
        read = program(FULL_PLAN + "return sum(1 << i for i in oracle._support).to_bytes(2, 'little')")
        self.assertIn("The oracle has no method '_support'. This game offers: info, measure.", stopped(read, Game()))
        write = program("oracle.measure = lambda i: 0\nreturn bytes([15, 0])")
        self.assertIn("The oracle is read-only.", stopped(write, Game()))
        bound = program("return bytes([len(dir(oracle)), hasattr(oracle.measure, '__self__')])")
        self.assertEqual(stopped(bound, Game()), ERRORS["answer_weight"].replace("{count}", "1"))  # 2 names, no __self__

    def test_game_is_not_in_the_program_process(self):
        # Newer Pythons also list their own table of names here ({'_x': '_x', ...}); that is not a game.
        body = (
            "import gc, sys\n" + FULL_PLAN +
            "names = ('_support', '_counts')\n"
            "found = [o for o in gc.get_objects() if type(o).__name__ == 'Game'\n"
            "         or (type(o) is dict and any(o.get(name, name) != name for name in names))]\n"
            "frame = sys._getframe()\n"
            "while frame:\n"
            "    found += [v for v in frame.f_locals.values() if type(v).__name__ == 'Game']\n"
            "    frame = frame.f_back\n"
            "return bytes([15 if found else 240, 0])"
        )
        # Positions 4 to 7: the program answers with them only when its search finds no game.
        self.assertTrue(play(program(body), Game(support=(4, 5, 6, 7))).won)
        # The same search finds a game that is in its own process.
        scope = {}
        exec(program(body), scope)
        self.assertEqual(scope["recover"](Game()), bytes([15, 0]))

    def test_patching_the_random_module_changes_nothing(self):
        source = ("import os, random, secrets\nos.urandom = random._urandom = lambda n: bytes(n)\n"
                  "random.SystemRandom.random = lambda self: 0.0\n" + program(FULL_PLAN + "return bytes([15, 0])"))
        with run_game.Runner(source) as runner:
            wins = sum(runner.play(Game()).won for _ in range(20))
        # 20 blind guesses: 3 or more wins have a probability below one in a million.
        self.assertLess(wins, 3)

    def test_first_broken_rule_ends_the_batch_even_when_caught(self):
        source = program("try:\n    oracle.measure(16)\nexcept Exception:\n    pass\n" + FULL_PLAN + "return bytes([0x12, 0x22])")
        self.assertEqual(stopped(source, Game(support=SUPPORT)), ERRORS["measure_input"])
        source = program("try:\n    oracle.measure(2**60)\nexcept Exception:\n    pass\n" + FULL_PLAN + "return bytes([0x12, 0x22])")
        self.assertIn("too large to send", stopped(source, Game(support=SUPPORT)))

    def test_conversions_match_the_page(self):
        for answer in ("bytearray([0x12, 0x22])", "memoryview(bytes([0x12, 0x22]))", "[0x12, 0x22]", "(18.0, 34)"):
            self.assertTrue(play(program(FULL_PLAN + f"return {answer}"), Game(support=SUPPORT)).won, answer)
        sneaky = ("class Any:\n    def __eq__(self, other): return True\n    def __hash__(self): return 0\n"
                  "class Sneaky(bytes):\n    def __getitem__(self, i): return Any()\n    def __eq__(self, other): return True\n"
                  "    def __hash__(self): return 0\n" + program(FULL_PLAN + "return Sneaky(bytes([15, 0]))"))
        self.assertFalse(play(sneaky, Game(support=SUPPORT)).won)
        self.assertEqual(stopped(program("return 18"), Game()), ERRORS["answer_type"])
        self.assertEqual(stopped(program("return bytes(3)"), Game()), ERRORS["answer_length"].replace("{count}", "3"))
        self.assertEqual(stopped(program("oracle.measure(True)\nreturn bytes(2)"), Game()), ERRORS["measure_input"])
        self.assertEqual(stopped(program("oracle.measure()\nreturn bytes(2)"), Game()), ERRORS["measure_input"])
        self.assertIn("without returning anything", stopped(program("oracle.info()"), Game()))
        self.assertIn("Define the exercise's entry point", stopped("x = 1\n", Game()))
        self.assertIn("Line 2: ValueError: student marker", stopped(program("raise ValueError('student marker')"), Game()))

    def test_async_program_must_await(self):
        source = ("async def recover(oracle) -> bytes:\n    await oracle.info()\n    for i in range(16):\n"
                  "        for _ in range(16): await oracle.measure(i)\n    return bytes([0x12, 0x22])\n")
        self.assertTrue(play(source, Game(support=SUPPORT)).won)
        lazy = "async def recover(oracle) -> bytes:\n    oracle.info()\n    return bytes([15, 0])\n"
        self.assertIn("Await every oracle call", stopped(lazy, Game()))

    def test_time_limit(self):
        self.assertEqual(run_game.TIME_LIMIT, 4.0)
        slow = program("import time\ntime.sleep(3)\nreturn bytes([15, 0])")
        self.assertIn("took longer than 0.5 seconds", stopped(slow, Game(), 0.5))

    def test_run_game_as_a_command(self):
        done = run_command("solutions/mean_sort.py", "--trials", "20")
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertIn("hqc-timing-support-recovery: 20/20 wins", done.stdout)
        control = run_command("solutions/mean_sort.py", "--trials", "20", "--constant-time")
        self.assertEqual(control.returncode, 0, control.stderr)
        self.assertRegex(control.stdout, r"hqc-timing-constant-time-control: [0-2]/20 wins")
        with tempfile.TemporaryDirectory() as folder:
            cheat = Path(folder) / "cheat.py"
            cheat.write_text(program("oracle.info()\noracle.info()\nreturn bytes([15, 0])"), encoding="utf-8")
            failed = run_command(str(cheat), "--trials", "5")
        self.assertEqual(failed.returncode, 1)
        self.assertIn(ERRORS["shared_info_limit"], failed.stdout)
        self.assertIn("0 games were completed", failed.stdout)
        self.assertEqual(run_command("--trials", "0").returncode, 2)


if __name__ == "__main__":
    unittest.main()
