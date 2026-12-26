# HQC Timing Challenge: the Python kit

The same game as the Challenge on the HQC Timing page, on your own computer.
You need Python 3.10 or newer and nothing else.

Run only your own or trusted Python files. The kit runs them with your local
account’s permissions, including access to files and the network available to that account.

## Start here

```sh
python3 run_game.py starters/recover.py                        # the starter: it guesses
python3 run_game.py solutions/mean_sort.py --trials 20         # the worked attack
python3 run_game.py solutions/mean_sort.py --trials 20 --constant-time  # the control
python3 -m unittest discover -s tests                          # the kit's own tests
```

Run these commands in this folder. Write your program in a new file, for example
`my_attack.py`, and run `python3 run_game.py my_attack.py`.

## The game

A decoder holds a secret error pattern: 16 positions, 4 of them with an error.
Your program picks a position, the bit there is flipped, and the decoder runs
once. If the position holds a secret error, the flip removes it. If not, the
flip adds a new error. You see only how long the decoder took, with random
noise added (Gaussian, standard deviation 8 time units). The ideal time grows by
8 units for every error the decoder has to correct.

This is a teaching model with made-up time units, not a real HQC decoder.

- Write `def recover(oracle) -> bytes:`.
- `oracle.info()` returns the numbers of the game as a dict. Call it once.
- `oracle.measure(i)` flips the bit at position `i` (0 to 15) and returns one time,
  an `int`. Call it exactly 16 times for every position, 256 calls in all.
- Return two bytes that mark your four positions: bit `i` is 1 for position `i`.
  `sum(1 << i for i in positions).to_bytes(2, "little")` makes them.

With `--constant-time` the decoder takes the same ideal time for every flip, so
the times say nothing about the secret.

## How a game is won

You win when your program took all 256 samples, called `info()` once, and its two
bytes mark exactly the four secret positions. Three out of four is a loss. Every
game has new positions and new noise from Python's `secrets` module. A blind guess
wins with probability 1/1,820, because there are 1,820 ways to choose 4 positions
out of 16. In the constant-time control, every program that follows the rules wins
with that probability.

These end the game and the whole batch as an error, never as a win or a loss,
even when your program catches the error:

- `measure` with anything other than a whole number from 0 to 15 (`True` is refused);
- a 17th sample of one position, or more than 256 calls to `measure`;
- `info` with an argument, or a second call to `info`;
- an answer that is not two bytes with exactly four bits set (a bytearray or a
  list of two byte values is fine);
- a game that takes longer than 4 seconds, or a program that raises an error.

The page and this kit use the same words for every result and refusal. They are
in `fixtures/messages.json`, which the page reads too.

Before you run, predict: how many errors are left after a flip at a secret
position, and how many after a flip at any other position?

## What is in the kit

- `starters/recover.py`: the page's starter. It takes all the samples, prints a
  few of them and guesses. Start from it.
- `solutions/mean_sort.py`: the page's worked attack. Try the Challenge yourself
  before you open it.
- `run_game.py`: plays fresh games and counts the wins. The runner holds the game
  state and exposes its classroom oracle methods to a separate Python process.
  The selected file keeps your local account’s access to files and the network.
  Run only your own or trusted Python files.
- `oracle.py`: the game itself. It has the same numbers as the page's model. It
  draws the noise with Python's Gaussian generator, the page with the Box–Muller
  method; both give the same distribution.
- `labkit/helpers.py`: the helpers that the page gives every program
  (`hex`, `xor`, `blocks`, `concat`, `equal`, `complement`, `fill`).
- `fixtures/decisions.json`: 55 games with the result or refusal that each one must
  get, and `fixtures/support.json`: ideal times for one secret. The page's tests and
  the kit's tests read both.
- `tests/test_kit.py`: the kit's tests.
