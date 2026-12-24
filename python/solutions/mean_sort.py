def recover(oracle) -> bytes:
    info = oracle.info()
    means = []
    for position in range(info["dimension"]):
        samples = [oracle.measure(position) for _ in range(info["samples_per_bit"])]
        # The average keeps the ideal time
        # and makes the noise 4 times smaller.
        means.append(sum(samples) / len(samples))

    # A flip at a secret position removes an
    # error, so the decoder is faster there:
    # take the four lowest averages.
    ranked = sorted(range(info["dimension"]), key=lambda i: means[i])
    positions = ranked[:info["weight"]]

    # Set bit i of the answer for position i.
    bitset = sum(1 << position for position in positions)
    return bitset.to_bytes(2, "little")
