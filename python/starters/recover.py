def recover(oracle) -> bytes:
    info = oracle.info()
    print(info)

    # times[i] holds the 16 decoding times
    # measured with a flip at position i.
    times = []
    for position in range(16):
        times.append([oracle.measure(position) for _ in range(16)])
    print("flip at 0:", times[0])

    # TODO: use the times to choose the
    # four secret positions.
    positions = [0, 1, 2, 3]  # a guess

    # Set bit i of the answer for position i.
    bitset = sum(1 << position for position in positions)
    return bitset.to_bytes(2, "little")
