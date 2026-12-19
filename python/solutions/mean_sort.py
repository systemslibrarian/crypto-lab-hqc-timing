def recover(oracle) -> bytes:
    info = oracle.info()
    means = []
    for position in range(info["dimension"]):
        samples = [oracle.measure(position) for _ in range(info["samples_per_bit"])]
        means.append(sum(samples) / len(samples))
    # A chosen flip removes a secret error at a true support position, so those
    # positions have the lowest sample means in the weight-dependent model.
    positions = sorted(range(info["dimension"]), key=lambda i: means[i])[:info["weight"]]
    bitset = sum(1 << position for position in positions)
    return bitset.to_bytes(2, "little")
